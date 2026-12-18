import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkPPDBStatusSchema } from "@/lib/validations/ppdb";
import {
  createStudentSessionToken,
  STUDENT_COOKIE_NAME,
  shouldUseSecureCookie,
} from "@/lib/auth/jwt";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getPPDBRegistrationByNumber } from "@/lib/storage/db";
import {
  apiBadRequest,
  apiNotFound,
  apiUnauthorized,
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
    const rateCheck = checkRateLimit(`student-login:${ip}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!rateCheck.success) {
      return apiTooManyRequests("Terlalu banyak percobaan masuk. Mohon tunggu 15 menit.");
    }

    const body = await request.json();
    const parsed = checkPPDBStatusSchema.safeParse(body);

    if (!parsed.success) {
      return apiBadRequest(
        "Data login tidak lengkap atau format salah.",
        parsed.error.flatten().fieldErrors
      );
    }

    const { registrationNumber, parentPhone } = parsed.data;
    const cleanReg = registrationNumber.trim().toUpperCase();

    // Rate limiting per-nomor registrasi
    const regRateCheck = checkRateLimit(`student-login-reg:${cleanReg}`, {
      limit: 5,
      windowMs: 15 * 60 * 1000,
    });
    if (!regRateCheck.success) {
      return apiTooManyRequests(
        "Terlalu banyak percobaan masuk untuk nomor registrasi ini. Mohon tunggu 15 menit."
      );
    }

    // 1. Cari pendaftaran di Prisma terlebih dahulu, lalu fallback ke persistent file storage
    let registration: {
      registrationNumber: string;
      fullName: string;
      parentPhone: string;
      path: string;
      status: string;
    } | null = null;

    try {
      registration = await prisma.pPDBRegistration.findUnique({
        where: { registrationNumber: cleanReg },
        select: {
          registrationNumber: true,
          fullName: true,
          parentPhone: true,
          path: true,
          status: true,
        },
      });
    } catch {
      // Lanjutkan ke penyimpanan file bila Prisma sementara offline
    }

    if (!registration) {
      registration = getPPDBRegistrationByNumber(cleanReg);
    }

    if (!registration) {
      return apiNotFound("Nomor registrasi siswa tidak terdaftar di sistem.");
    }

    // 2. Verifikasi ketat nomor HP wali (wajib minimal 8 digit dan cocok persis setelah normalisasi)
    const normalizedInput = normalizeIndonesianPhone(parentPhone);
    const normalizedDb = normalizeIndonesianPhone(registration.parentPhone || "");

    if (
      normalizedInput.length < 8 ||
      normalizedDb.length < 8 ||
      normalizedInput !== normalizedDb
    ) {
      return apiUnauthorized("Nomor WhatsApp / kontak tidak sesuai dengan data registrasi.");
    }

    // 3. Generate JWT student token
    const token = await createStudentSessionToken({
      registrationNumber: registration.registrationNumber,
      fullName: registration.fullName,
      status: registration.status,
      role: "STUDENT",
    });

    const response = NextResponse.json({
      success: true,
      message: "Login portal siswa berhasil",
      data: {
        registrationNumber: registration.registrationNumber,
        fullName: registration.fullName,
        status: registration.status,
        path: registration.path,
      },
    });

    // Pasang HTTP-Only Secure Cookie (OWASP A07)
    response.cookies.set({
      name: STUDENT_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: shouldUseSecureCookie(request),
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60, // 7 hari
      path: "/",
    });

    return response;
  } catch (error) {
    return handleApiError(error, "Terjadi kesalahan sistem saat memproses login siswa.");
  }
}
