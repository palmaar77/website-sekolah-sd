import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    await requireAuth(["SUPER_ADMIN", "ADMIN", "STAFF"]);
    try {
      const data = await prisma.contactMessage.findMany({
        orderBy: { createdAt: "desc" },
      });
      return apiSuccess(data);
    } catch {
      return NextResponse.json(
        {
          success: false,
          code: "DATABASE_UNAVAILABLE",
          message: "Layanan database pesan sedang tidak terjangkau. Silakan coba lagi beberapa saat.",
        },
        { status: 503 }
      );
    }
  } catch (error: unknown) {
    return handleApiError(error, "Gagal mengambil pesan");
  }
}
