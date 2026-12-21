import { NextRequest, NextResponse } from "next/server";
import { loginSchema } from "@/lib/validations/auth";
import { verifyPassword } from "@/lib/auth/password";
import {
  getAdminUserByEmail,
  recordAdminLastLogin,
} from "@/lib/auth/admin-store";
import {
  createSessionToken,
  AUTH_COOKIE_NAME,
  shouldUseSecureCookie,
} from "@/lib/auth/jwt";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logActivity } from "@/lib/audit";
import {
  apiBadRequest,
  apiUnauthorized,
  apiTooManyRequests,
  handleApiError,
} from "@/lib/api-response";

// Dummy bcrypt hash untuk menjaga waktu respon konstan saat email tidak ditemukan
const DUMMY_PASSWORD_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKcEeO6qF7sD.F1b0k7c2p1P0bP2wC1eG1y1K";

export async function POST(request: NextRequest) {
  try {
    // 1. Rate limiting per IP (Anti-Brute Force)
    const ip = getClientIp(request);
    const rateCheck = checkRateLimit(`login:${ip}`, {
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });

    if (!rateCheck.success) {
      return apiTooManyRequests(
        "Terlalu banyak percobaan login dari IP ini. Silakan tunggu beberapa menit lagi."
      );
    }

    // 2. Parse & validasi body
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return apiBadRequest("Validasi login gagal", parsed.error.flatten().fieldErrors);
    }

    const { email, password } = parsed.data;
    const cleanEmail = email.toLowerCase().trim();

    // 2b. Rate limiting berbasis akun email
    const emailRateCheck = checkRateLimit(`login-email:${cleanEmail}`, {
      limit: 5,
      windowMs: 15 * 60 * 1000,
    });
    if (!emailRateCheck.success) {
      return apiTooManyRequests(
        "Terlalu banyak percobaan gagal pada akun ini. Demi keamanan, silakan tunggu 15 menit."
      );
    }

    // 3. Cari admin di database (Prisma -> fallback Neon HTTPS port 443; fail-closed 503 bila DB tidak terjangkau)
    let user;
    try {
      user = await getAdminUserByEmail(cleanEmail);
    } catch (dbError: unknown) {
      console.error("Login database query failed:", dbError);
      const errObj = dbError as { name?: string; code?: string; message?: string; cause?: { code?: string } };
      const rawMsg = typeof errObj?.message === "string" ? errObj.message : "";
      const hasDbUrl = Boolean(process.env.DATABASE_URL?.trim());
      const isNeonHost = Boolean(
        process.env.DATABASE_URL && /\.neon\.tech/i.test(process.env.DATABASE_URL)
      );

      let reason = "DB_UNKNOWN_ERROR";
      if (!hasDbUrl) {
        reason = "MISSING_DATABASE_URL";
      } else if (/^NEON_(FETCH|HTTP_ERROR)_/.test(rawMsg)) {
        reason = rawMsg.slice(0, 48);
      } else if (rawMsg === "NON_NEON_DATABASE_URL") {
        reason = "NON_NEON_DATABASE_URL";
      } else if (errObj?.cause?.code || errObj?.code) {
        reason = String(errObj.cause?.code || errObj.code).slice(0, 32);
      } else if (errObj?.name) {
        reason = String(errObj.name).slice(0, 32);
      }

      return NextResponse.json(
        {
          success: false,
          code: "DATABASE_UNAVAILABLE",
          reason,
          diag: {
            hasDbUrl,
            isNeonHost,
            node: process.versions.node,
          },
          message: `Layanan database sedang bermasalah atau tidak terjangkau (${reason}). Hubungi administrator server.`,
        },
        { status: 503 }
      );
    }

    if (!user) {
      // Tetap jalankan bcrypt compare untuk mencegah timing side-channel email enumeration
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
      return apiUnauthorized(
        "Email atau kata sandi tidak sesuai. Pastikan akun Admin, Guru, atau Staf Anda telah aktif dan terdaftar."
      );
    }

    if (!user.isActive) {
      return apiUnauthorized("Akun admin telah dinonaktifkan oleh sekolah.");
    }

    // 4. Verifikasi password ketat terhadap Bcrypt hash di database
    const isPasswordValid = await verifyPassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return apiUnauthorized(
        "Email atau kata sandi tidak sesuai. Pastikan akun Admin, Guru, atau Staf Anda telah aktif dan terdaftar."
      );
    }

    try {
      await recordAdminLastLogin(user.id);
    } catch { }

    // 5. Buat JWT session token
    const token = await createSessionToken({
      userId: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    // 6. Catat audit log
    try {
      await logActivity({
        adminId: user.id,
        adminName: user.name,
        action: "LOGIN",
        details: "Admin berhasil masuk ke dashboard",
        ipAddress: ip,
      });
    } catch { }

    // 7. Buat response dengan HttpOnly Secure Cookie (OWASP A07)
    const response = NextResponse.json({
      success: true,
      message: "Login berhasil",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });

    response.cookies.set({
      name: AUTH_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: shouldUseSecureCookie(request),
      sameSite: "lax",
      path: "/",
      maxAge: 24 * 60 * 60, // 1 hari
    });

    return response;
  } catch (error) {
    return handleApiError(error, "Terjadi kesalahan server saat memproses login admin.");
  }
}
