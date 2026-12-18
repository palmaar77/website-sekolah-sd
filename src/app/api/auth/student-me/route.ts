import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { STUDENT_COOKIE_NAME, verifyStudentSessionToken } from "@/lib/auth/jwt";
import {
  getPPDBRegistrationByNumber,
  type PPDBRegistrationData,
} from "@/lib/storage/db";
import { maskNIK } from "@/lib/security/sanitize";
import {
  apiNotFound,
  apiSuccess,
  apiUnauthorized,
  handleApiError,
} from "@/lib/api-response";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(STUDENT_COOKIE_NAME)?.value;
    if (!token) {
      return apiUnauthorized("Sesi portal siswa tidak ditemukan.");
    }

    const payload = await verifyStudentSessionToken(token);
    if (!payload || payload.role !== "STUDENT" || !payload.registrationNumber) {
      return apiUnauthorized("Sesi portal siswa tidak valid atau telah berakhir.");
    }

    let registration:
      | Awaited<ReturnType<typeof prisma.pPDBRegistration.findUnique>>
      | PPDBRegistrationData
      | null = null;
    try {
      registration = await prisma.pPDBRegistration.findUnique({
        where: { registrationNumber: payload.registrationNumber },
        include: {
          documents: true,
        },
      });
    } catch {
      // Fallback ke penyimpanan file
    }

    if (!registration) {
      registration = getPPDBRegistrationByNumber(payload.registrationNumber);
    }

    if (!registration) {
      return apiNotFound("Data pendaftaran siswa tidak ditemukan.");
    }

    return apiSuccess({
      ...registration,
      nik: maskNIK(typeof registration.nik === "string" ? registration.nik : ""),
    });
  } catch (error) {
    return handleApiError(error, "Terjadi kesalahan sistem saat mengambil data siswa.");
  }
}
