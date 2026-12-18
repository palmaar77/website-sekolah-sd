import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { logActivity } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";
import { sanitizeInput, sanitizeSafeUrl } from "@/lib/security/sanitize";
import { verifyFileMagicBytes } from "@/lib/security/file-validation";
import {
  getSchoolQRISSetting,
  updateSchoolQRISSetting,
} from "@/lib/services/payments";
import { apiSuccess, apiBadRequest, handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

const ALLOWED_QRIS_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

/**
 * GET /api/admin/payment/qris
 * Mengambil konfigurasi QRIS Sekolah saat ini (Khusus Admin)
 */
export async function GET() {
  try {
    await requireAuth(["SUPER_ADMIN", "ADMIN", "STAFF"]);
    const setting = getSchoolQRISSetting();
    return apiSuccess(setting);
  } catch (error) {
    return handleApiError(error, "Gagal memuat konfigurasi QRIS");
  }
}

/**
 * POST /api/admin/payment/qris
 * Memperbarui pengaturan QRIS Sekolah (Khusus SUPER_ADMIN / ADMIN)
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth(["SUPER_ADMIN", "ADMIN"]);
    const contentType = request.headers.get("content-type") || "";

    // 1. Jika dikirim via FormData (upload file gambar raster terverifikasi)
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      const merchantName = formData.get("merchantName") as string | null;
      const nmid = formData.get("nmid") as string | null;
      const acquirer = formData.get("acquirer") as string | null;
      const customImageUrl = formData.get("customImageUrl") as string | null;
      const instructions = formData.get("instructions") as string | null;
      const enabled = formData.get("enabled");
      const resetToDefault = formData.get("resetToDefault");

      let finalImageUrl: string | null | undefined = undefined;

      if (resetToDefault === "true") {
        finalImageUrl = null;
      } else if (file && file.size > 0) {
        if (!ALLOWED_QRIS_IMAGE_MIMES.has(file.type)) {
          return apiBadRequest(
            "Format berkas harus berupa gambar PNG, JPG, WebP, atau GIF (SVG tidak diizinkan)."
          );
        }
        if (file.size > 5 * 1024 * 1024) {
          return apiBadRequest("Ukuran berkas gambar maksimal 5MB");
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        if (!verifyFileMagicBytes(buffer, file.type)) {
          return apiBadRequest("Isi file gambar QRIS tidak valid.");
        }

        finalImageUrl = `data:${file.type};base64,${buffer.toString("base64")}`;
      } else if (customImageUrl !== null) {
        if (customImageUrl.trim() === "") {
          finalImageUrl = null;
        } else {
          const safeUrl = sanitizeSafeUrl(customImageUrl);
          if (!safeUrl) {
            return apiBadRequest("URL gambar QRIS tidak valid atau tidak aman.");
          }
          finalImageUrl = safeUrl;
        }
      }

      const updated = updateSchoolQRISSetting({
        ...(merchantName ? { merchantName: sanitizeInput(merchantName) } : {}),
        ...(nmid ? { nmid: sanitizeInput(nmid) } : {}),
        ...(acquirer ? { acquirer: sanitizeInput(acquirer) } : {}),
        ...(instructions !== null ? { instructions: sanitizeInput(instructions) } : {}),
        ...(finalImageUrl !== undefined ? { customImageUrl: finalImageUrl } : {}),
        ...(enabled !== null ? { enabled: enabled === "true" } : {}),
      });

      await logActivity({
        adminId: session.userId,
        adminName: session.name,
        action: "UPDATE_QRIS",
        details: `Memperbarui konfigurasi QRIS (${updated.merchantName})`,
        ipAddress: getClientIp(request),
      });

      return apiSuccess(updated, { message: "Pengaturan QRIS berhasil diperbarui" });
    }

    // 2. Jika dikirim via JSON
    const body = await request.json();

    if (body.resetToDefault) {
      const updated = updateSchoolQRISSetting({
        customImageUrl: null,
      });
      await logActivity({
        adminId: session.userId,
        adminName: session.name,
        action: "RESET_QRIS",
        details: "Mereset QRIS sekolah ke mode otomatis",
        ipAddress: getClientIp(request),
      });
      return apiSuccess(updated, { message: "QRIS berhasil direset ke mode otomatis" });
    }

    let safeCustomUrl: string | null | undefined = undefined;
    if (body.customImageUrl !== undefined) {
      if (body.customImageUrl === null || String(body.customImageUrl).trim() === "") {
        safeCustomUrl = null;
      } else {
        const verifiedUrl = sanitizeSafeUrl(String(body.customImageUrl));
        if (!verifiedUrl) {
          return apiBadRequest("URL gambar QRIS tidak valid atau tidak aman.");
        }
        safeCustomUrl = verifiedUrl;
      }
    }

    const updated = updateSchoolQRISSetting({
      ...(body.merchantName ? { merchantName: sanitizeInput(String(body.merchantName)) } : {}),
      ...(body.nmid ? { nmid: sanitizeInput(String(body.nmid)) } : {}),
      ...(body.acquirer ? { acquirer: sanitizeInput(String(body.acquirer)) } : {}),
      ...(safeCustomUrl !== undefined ? { customImageUrl: safeCustomUrl } : {}),
      ...(body.instructions !== undefined
        ? { instructions: sanitizeInput(String(body.instructions)) }
        : {}),
      ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
    });

    await logActivity({
      adminId: session.userId,
      adminName: session.name,
      action: "UPDATE_QRIS",
      details: `Memperbarui konfigurasi QRIS (${updated.merchantName})`,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated, { message: "Pengaturan QRIS berhasil diperbarui" });
  } catch (error) {
    return handleApiError(error, "Gagal memperbarui pengaturan QRIS");
  }
}

/**
 * DELETE /api/admin/payment/qris
 * Menghapus gambar QRIS kustom dan mengembalikan ke QRIS dinamis sistem
 */
export async function DELETE(request: NextRequest) {
  try {
    const session = await requireAuth(["SUPER_ADMIN", "ADMIN"]);
    const updated = updateSchoolQRISSetting({
      customImageUrl: null,
    });

    await logActivity({
      adminId: session.userId,
      adminName: session.name,
      action: "DELETE_QRIS_IMAGE",
      details: "Menghapus gambar QRIS kustom",
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated, {
      message: "Gambar QRIS kustom berhasil dihapus. Menggunakan QRIS dinamis otomatis.",
    });
  } catch (error) {
    return handleApiError(error, "Gagal mereset QRIS");
  }
}
