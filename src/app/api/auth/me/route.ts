import { getSession } from "@/lib/auth/session";
import prisma from "@/lib/prisma";
import { apiSuccess, apiUnauthorized, handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return apiUnauthorized("Sesi admin tidak ditemukan. Silakan login.");
    }

    const user = await prisma.adminUser.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });

    if (!user || !user.isActive) {
      return apiUnauthorized("Akun admin tidak ditemukan atau telah dinonaktifkan.");
    }

    return apiSuccess({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    return handleApiError(error, "Kesalahan server saat memverifikasi sesi");
  }
}
