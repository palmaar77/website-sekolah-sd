import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logActivity } from "@/lib/audit";
import { apiBadRequest, apiTooManyRequests, apiSuccess, handleApiError } from "@/lib/api-response";
import { verifyFileMagicBytes } from "@/lib/security/file-validation";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import crypto from "crypto";

/**
 * Pemetaan ketat MIME type yang diizinkan ke ekstensi berkas yang aman (OWASP A08)
 */
const ALLOWED_MIME_MAP: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
};

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export async function POST(request: NextRequest) {
  try {
    // 1. Pastikan hanya admin/staf terautentikasi yang dapat upload
    const session = await requireAuth(["SUPER_ADMIN", "ADMIN", "STAFF"]);

    // 2. Rate limiting upload
    const ip = getClientIp(request);
    const rateCheck = checkRateLimit(`upload:${session.userId || ip}`, {
      limit: 20,
      windowMs: 10 * 60 * 1000,
    });

    if (!rateCheck.success) {
      return apiTooManyRequests(
        "Batas frekuensi unggah berkas tercapai. Silakan coba kembali beberapa saat lagi."
      );
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return apiBadRequest("Berkas tidak ditemukan dalam formulir unggahan.");
    }

    // 3. Validasi ukuran berkas
    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return apiBadRequest("Ukuran berkas harus antara 1 byte hingga maksimal 5MB.");
    }

    // 4. Validasi tipe MIME terhadap whitelist ketat
    const safeExt = ALLOWED_MIME_MAP[file.type];
    if (!safeExt) {
      return apiBadRequest(
        "Tipe berkas tidak didukung. Format yang diizinkan: JPG, PNG, WebP, GIF, dan PDF."
      );
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // 5. Validasi signature magic bytes berkas (mencegah pemalsuan header Content-Type)
    if (!verifyFileMagicBytes(buffer, file.type)) {
      return apiBadRequest(
        "Isi berkas tidak cocok dengan format gambar/PDF yang sah."
      );
    }

    // 6. Generate nama berkas acak (UUIDv4)
    const safeFilename = `${crypto.randomUUID()}${safeExt}`;

    let publicUrl = "";
    try {
      const uploadDir = path.resolve(process.cwd(), "public", "uploads");
      await mkdir(uploadDir, { recursive: true });

      const filePath = path.resolve(uploadDir, safeFilename);
      if (!filePath.startsWith(uploadDir + path.sep)) {
        return apiBadRequest("Jalur unggahan berkas tidak valid.");
      }

      await writeFile(filePath, buffer);
      publicUrl = `/uploads/${safeFilename}`;
    } catch (writeErr) {
      console.warn("Disk upload unavailable, using Base64 Data URL fallback:", writeErr);
      publicUrl = `data:${file.type};base64,${buffer.toString("base64")}`;
    }

    // 7. Catat riwayat audit unggahan
    try {
      await logActivity({
        adminId: session.userId,
        adminName: session.name,
        action: "FILE_UPLOAD",
        details: `Mengunggah berkas: ${safeFilename} (${(file.size / 1024).toFixed(1)} KB, MIME: ${file.type})`,
        ipAddress: ip,
      });
    } catch {}

    return apiSuccess({
      url: publicUrl,
      fileName: safeFilename,
      fileSize: file.size,
      mimeType: file.type,
    });
  } catch (error: unknown) {
    return handleApiError(error, "Gagal mengunggah berkas ke server.");
  }
}
