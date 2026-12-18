import { cookies } from "next/headers";
import {
  AUTH_COOKIE_NAME,
  STUDENT_COOKIE_NAME,
  verifySessionToken,
  verifyStudentSessionToken,
  type SessionPayload,
  type StudentPayload,
} from "./jwt";
import prisma from "../prisma";
import { assertRole, type AdminRole } from "./rbac";

/**
 * Mengambil sesi admin saat ini dari cookies (Server Component / Route Handler)
 */
export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

/**
 * Mengambil sesi siswa saat ini dari cookies (Server Component / Route Handler)
 */
export async function getStudentSession(): Promise<StudentPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STUDENT_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyStudentSessionToken(token);
}

/**
 * Mengambil sesi aktif apa pun (Admin atau Siswa)
 */
export async function getCurrentSession(): Promise<
  | { type: "admin"; session: SessionPayload }
  | { type: "student"; session: StudentPayload }
  | null
> {
  const admin = await getSession();
  if (admin) return { type: "admin", session: admin };

  const student = await getStudentSession();
  if (student) return { type: "student", session: student };

  return null;
}

/**
 * Memastikan request dilakukan oleh admin yang valid dan aktif di database.
 * Mendukung verifikasi Role-Based Access Control (RBAC).
 */
export async function requireAuth(allowedRoles?: AdminRole[]): Promise<SessionPayload> {
  const session = await getSession();
  if (!session || !session.userId) {
    throw new Error("UNAUTHORIZED");
  }

  let effectiveSession: SessionPayload = session;

  // Verifikasi status & peran user terbaru di database
  try {
    const user = await prisma.adminUser.findUnique({
      where: { id: session.userId },
      select: { id: true, name: true, email: true, role: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new Error("UNAUTHORIZED");
    }

    effectiveSession = {
      ...session,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  } catch (err: unknown) {
    const e = err as Error;
    if (e.message === "UNAUTHORIZED" || e.name === "AuthorizationError") {
      throw e;
    }
    // Jika mode produksi dan database tidak tersedia saat memverifikasi akun istimewa, fail-closed
    if (process.env.NODE_ENV === "production") {
      throw new Error("UNAUTHORIZED");
    }
  }

  // Validasi pembatasan peran menggunakan role terbaru dari database
  if (allowedRoles && allowedRoles.length > 0) {
    assertRole(effectiveSession.role, allowedRoles);
  }

  return effectiveSession;
}

/**
 * Memastikan request dilakukan oleh siswa yang valid.
 */
export async function requireStudentAuth(): Promise<StudentPayload> {
  const session = await getStudentSession();
  if (!session || session.role !== "STUDENT" || !session.registrationNumber) {
    throw new Error("UNAUTHORIZED");
  }
  return session;
}
