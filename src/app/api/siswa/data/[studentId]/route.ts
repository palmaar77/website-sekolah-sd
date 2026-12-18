import { NextRequest } from "next/server";
import { getCurrentSession } from "@/lib/auth/session";
import { assertStudentOwnership } from "@/lib/auth/rbac";
import {
  getPPDBRegistrationByNumber,
  type PPDBRegistrationData,
} from "@/lib/storage/db";
import { maskNIK } from "@/lib/security/sanitize";
import prisma from "@/lib/prisma";
import {
  apiForbidden,
  apiNotFound,
  apiSuccess,
  apiUnauthorized,
  handleApiError,
} from "@/lib/api-response";

/**
 * GET /api/siswa/data/[studentId]
 * Mengambil profil data siswa berdasarkan nomor registrasi dengan proteksi IDOR (OWASP A01).
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ studentId: string }> }
) {
  try {
    const { studentId } = await params;
    const current = await getCurrentSession();

    if (!current) {
      return apiUnauthorized("Akses ditolak. Silakan login ke portal terlebih dahulu.");
    }

    // Validasi kepemilikan di server (IDOR Check)
    try {
      const authResult = assertStudentOwnership(current.session, studentId);
      const cleanId = studentId.trim().toUpperCase();

      let studentData:
        | Awaited<ReturnType<typeof prisma.pPDBRegistration.findUnique>>
        | PPDBRegistrationData
        | null = null;
      try {
        studentData = await prisma.pPDBRegistration.findUnique({
          where: { registrationNumber: cleanId },
          include: { documents: true },
        });
      } catch {
        // Fallback ke file storage
      }

      if (!studentData) {
        studentData = getPPDBRegistrationByNumber(cleanId);
      }

      if (!studentData) {
        return apiNotFound("Data siswa tidak ditemukan.");
      }

      const responseData = authResult.isAdmin
        ? studentData
        : {
          ...studentData,
          nik: maskNIK(typeof studentData.nik === "string" ? studentData.nik : ""),
        };

      return apiSuccess(responseData, {
        viewerRole: current.session.role,
        isOwner: authResult.isOwner,
        isAdmin: authResult.isAdmin,
      });
    } catch (authError: unknown) {
      const err = authError as Error & { code?: string };
      if (err.name === "AuthorizationError") {
        return apiForbidden(err.message, err.code);
      }
      throw authError;
    }
  } catch (error: unknown) {
    return handleApiError(error, "Gagal mengambil data siswa.");
  }
}
