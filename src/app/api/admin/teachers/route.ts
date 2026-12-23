import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { teacherSchema } from "@/lib/validations/teacher";
import { logActivity } from "@/lib/audit";
import { sanitizeInput, sanitizeSafeUrl } from "@/lib/security/sanitize";
import { apiCreated, apiSuccess, handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireAuth(["SUPER_ADMIN", "ADMIN", "STAFF"]);
    try {
      const data = await prisma.teacher.findMany({
        orderBy: { order: "asc" },
      });
      return apiSuccess(data);
    } catch {
      return NextResponse.json(
        {
          success: false,
          code: "DATABASE_UNAVAILABLE",
          message: "Layanan database guru sedang tidak terjangkau. Silakan coba lagi beberapa saat.",
        },
        { status: 503 }
      );
    }
  } catch (error) {
    return handleApiError(error, "Gagal mengambil data guru");
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    const body = await request.json();
    const parsed = teacherSchema.safeParse(body);

    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const cleanData = {
      ...parsed.data,
      name: sanitizeInput(parsed.data.name),
      nip: parsed.data.nip ? parsed.data.nip.trim() : null,
      role: sanitizeInput(parsed.data.role),
      subject: parsed.data.subject ? sanitizeInput(parsed.data.subject) : null,
      education: parsed.data.education ? sanitizeInput(parsed.data.education) : null,
      photo: sanitizeSafeUrl(parsed.data.photo),
    };

    const item = await prisma.teacher.create({
      data: cleanData,
    });

    await logActivity({
      adminId: session.userId,
      adminName: session.name,
      action: "CREATE_TEACHER",
      details: `Menambahkan guru/staf: "${item.name}"`,
    });

    return apiCreated(item, "Data guru berhasil ditambahkan.");
  } catch (error: unknown) {
    return handleApiError(error, "Gagal menambahkan data guru");
  }
}
