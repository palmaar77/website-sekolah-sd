import prisma from "../prisma";
import {
  buildNeonHttpEndpoint,
  findAdminUserByEmailViaNeonHttp,
  findAdminUserByIdViaNeonHttp,
  updateAdminLastLoginViaNeonHttp,
  updateAdminPasswordHashViaNeonHttp,
} from "../neon-http";

export interface AdminAccountRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: string;
  isActive: boolean;
  lastLoginAt: Date | string | null;
  createdAt: Date | string;
}

/**
 * Mengambil data akun admin berdasarkan email dari database (Prisma -> fallback Neon HTTPS port 443)
 */
export async function getAdminUserByEmail(
  email: string
): Promise<AdminAccountRecord | null> {
  try {
    return await prisma.adminUser.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  } catch (prismaError) {
    if (buildNeonHttpEndpoint(process.env.DATABASE_URL)) {
      return await findAdminUserByEmailViaNeonHttp(email);
    }
    throw prismaError;
  }
}

/**
 * Mengambil data akun admin berdasarkan ID dari database (Prisma -> fallback Neon HTTPS port 443)
 */
export async function getAdminUserById(
  userId: string
): Promise<AdminAccountRecord | null> {
  try {
    return await prisma.adminUser.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  } catch (prismaError) {
    if (buildNeonHttpEndpoint(process.env.DATABASE_URL)) {
      return await findAdminUserByIdViaNeonHttp(userId);
    }
    throw prismaError;
  }
}

/**
 * Memperbarui timestamp login terakhir admin secara aman (non-blocking pada caller)
 */
export async function recordAdminLastLogin(userId: string): Promise<void> {
  try {
    await prisma.adminUser.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  } catch {
    if (buildNeonHttpEndpoint(process.env.DATABASE_URL)) {
      await updateAdminLastLoginViaNeonHttp(userId);
    }
  }
}

/**
 * Memperbarui hash password admin di database (Prisma -> fallback Neon HTTPS port 443)
 */
export async function saveAdminPasswordHash(
  userId: string,
  passwordHash: string
): Promise<void> {
  try {
    await prisma.adminUser.update({
      where: { id: userId },
      data: { passwordHash },
    });
  } catch (prismaError) {
    if (buildNeonHttpEndpoint(process.env.DATABASE_URL)) {
      await updateAdminPasswordHashViaNeonHttp(userId, passwordHash);
      return;
    }
    throw prismaError;
  }
}
