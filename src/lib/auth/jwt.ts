import { SignJWT, jwtVerify } from "jose";

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  role: string;
  [key: string]: unknown;
}

export const AUTH_COOKIE_NAME = "sd_admin_session";
export const STUDENT_COOKIE_NAME = "sd_student_session";

export interface StudentPayload {
  registrationNumber: string;
  fullName: string;
  status: string;
  role: "STUDENT";
  [key: string]: unknown;
}

// Kunci acak per-proses khusus lingkungan non-produksi bila .env belum dimuat
let devFallbackKey: Uint8Array | null = null;

/**
 * Mengambil secret key JWT secara aman (fail-closed di produksi jika JWT_SECRET kosong/lemah)
 */
export function getJwtSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();

  if (secret && secret.length >= 32) {
    return new TextEncoder().encode(secret);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "SECURITY_CONFIG_ERROR: JWT_SECRET wajib disetel minimal 32 karakter di environment produksi."
    );
  }

  if (!devFallbackKey) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    devFallbackKey = bytes;
  }

  return devFallbackKey;
}

/**
 * Menentukan flag cookie `secure` secara aman:
 * - Selalu `true` di production domain HTTPS.
 * - Mengizinkan `false` hanya saat diakses melalui loopback HTTP lokal (`localhost` / `127.0.0.1`) agar `npm start` lokal tidak gagal menyimpan sesi.
 */
export function shouldUseSecureCookie(request: {
  headers: Headers;
  nextUrl?: { protocol?: string; hostname?: string };
}): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0].trim().toLowerCase();
  if (forwardedProto === "https" || request.nextUrl?.protocol === "https:") {
    return true;
  }

  if (process.env.NODE_ENV !== "production") {
    return false;
  }

  const rawHost = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl?.hostname ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  const hostname = rawHost.replace(/:\d+$/, "");
  const isLoopback =
    hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";

  return !isLoopback;
}

/**
 * Buat JWT session token dengan masa berlaku 24 jam untuk admin
 */
export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getJwtSecretKey());
}

/**
 * Verifikasi dan decode JWT session token admin
 */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), {
      algorithms: ["HS256"],
    });
    return payload as SessionPayload;
  } catch {
    return null;
  }
}

/**
 * Buat JWT session token untuk portal siswa (7 hari)
 */
export async function createStudentSessionToken(payload: StudentPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecretKey());
}

/**
 * Verifikasi token portal siswa
 */
export async function verifyStudentSessionToken(token: string): Promise<StudentPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecretKey(), {
      algorithms: ["HS256"],
    });
    return payload as StudentPayload;
  } catch {
    return null;
  }
}
