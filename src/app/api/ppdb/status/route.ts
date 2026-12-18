import { NextRequest } from "next/server";
import { checkPPDBStatusSchema } from "@/lib/validations/ppdb";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getPPDBRegistrationByNumber } from "@/lib/storage/db";
import prisma from "@/lib/prisma";
import {
  apiBadRequest,
  apiNotFound,
  apiSuccess,
  apiTooManyRequests,
  handleApiError,
} from "@/lib/api-response";

function normalizeIndonesianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("62") && digits.length >= 10) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rateCheck = checkRateLimit(`ppdb-status:${ip}`, {
      limit: 15,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateCheck.success) {
      return apiTooManyRequests("Terlalu banyak permintaan. Silakan tunggu beberapa menit.");
    }

    const body = await request.json();
    const parsed = checkPPDBStatusSchema.safeParse(body);

    if (!parsed.success) {
      return apiBadRequest("Data pencarian tidak valid", parsed.error.flatten().fieldErrors);
    }

    const { registrationNumber, parentPhone } = parsed.data;
    const cleanReg = registrationNumber.trim().toUpperCase();

    // 1. Cari di Prisma terlebih dahulu, lalu fallback ke persistent storage
    let registration: {
      registrationNumber: string;
      fullName: string;
      gender: string;
      path: string;
      status: string;
      parentPhone: string;
      verificationNotes?: string | null;
      createdAt: Date | string;
    } | null = null;

    try {
      registration = await prisma.pPDBRegistration.findUnique({
        where: { registrationNumber: cleanReg },
        select: {
          registrationNumber: true,
          fullName: true,
          gender: true,
          path: true,
          status: true,
          parentPhone: true,
          verificationNotes: true,
          createdAt: true,
        },
      });
    } catch {
      // Prisma offline
    }

    if (!registration) {
      registration = getPPDBRegistrationByNumber(cleanReg);
    }

    if (!registration) {
      return apiNotFound("Nomor registrasi tidak ditemukan dalam basis data pendaftaran.");
    }

    // 2. Verifikasi ketat kecocokan nomor telepon
    const normalizedInput = normalizeIndonesianPhone(parentPhone);
    const normalizedDb = normalizeIndonesianPhone(registration.parentPhone || "");

    if (
      normalizedInput.length < 8 ||
      normalizedDb.length < 8 ||
      normalizedInput !== normalizedDb
    ) {
      return apiBadRequest("Nomor registrasi atau kontak verifikasi tidak sesuai.");
    }

    return apiSuccess({
      registrationNumber: registration.registrationNumber,
      fullName: registration.fullName,
      gender: registration.gender,
      path: registration.path,
      status: registration.status,
      verificationNotes: registration.verificationNotes,
      createdAt: registration.createdAt,
    });
  } catch (error) {
    return handleApiError(error, "Terjadi kesalahan saat memeriksa status pendaftaran.");
  }
}
