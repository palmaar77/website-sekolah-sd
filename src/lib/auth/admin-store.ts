import prisma from "../prisma";
import {
  buildNeonHttpEndpoint,
  findAdminUserByEmailViaNeonHttp,
  findAdminUserByIdViaNeonHttp,
  updateAdminLastLoginViaNeonHttp,
  updateAdminPasswordHashViaNeonHttp,
} from "../neon-http";
import {
  BaseAdminRepository,
  type AdminAccountRecord,
} from "../domain/base-repository.ts";

export type { AdminAccountRecord };

/**
 * Inheritance + Encapsulation: Repository akun admin menggunakan Prisma ORM.
 */
export class PrismaAdminRepository extends BaseAdminRepository {
  public readonly sourceName = "PRISMA";

  public async findByEmail(email: string): Promise<AdminAccountRecord | null> {
    return prisma.adminUser.findUnique({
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
  }

  public async findById(userId: string): Promise<AdminAccountRecord | null> {
    return prisma.adminUser.findUnique({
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
  }

  public async recordLastLogin(userId: string): Promise<void> {
    await prisma.adminUser.update({
      where: { id: userId },
      data: { lastLoginAt: new Date() },
    });
  }

  public async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await prisma.adminUser.update({
      where: { id: userId },
      data: { passwordHash },
    });
  }
}

/**
 * Inheritance + Encapsulation: Repository akun admin menggunakan Neon SQL over HTTPS (Port 443, IPv4).
 */
export class NeonHttpAdminRepository extends BaseAdminRepository {
  public readonly sourceName = "NEON_HTTP";

  public async findByEmail(email: string): Promise<AdminAccountRecord | null> {
    return findAdminUserByEmailViaNeonHttp(email);
  }

  public async findById(userId: string): Promise<AdminAccountRecord | null> {
    return findAdminUserByIdViaNeonHttp(userId);
  }

  public async recordLastLogin(userId: string): Promise<void> {
    await updateAdminLastLoginViaNeonHttp(userId);
  }

  public async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    await updateAdminPasswordHashViaNeonHttp(userId, passwordHash);
  }
}

/**
 * Polymorphism (Composite/Fallback Pattern): Menjalankan primary repository lalu otomatis
 * beralih ke secondary repository ketika primary gagal dan fallback tersedia.
 */
export class FallbackAdminRepository extends BaseAdminRepository {
  public readonly sourceName = "FALLBACK_COMPOSITE";
  #primary: BaseAdminRepository;
  #secondary: BaseAdminRepository;
  #canUseSecondary: () => boolean;

  constructor(
    primary: BaseAdminRepository,
    secondary: BaseAdminRepository,
    canUseSecondary: () => boolean = () => true
  ) {
    super();
    this.#primary = primary;
    this.#secondary = secondary;
    this.#canUseSecondary = canUseSecondary;
  }

  public async findByEmail(email: string): Promise<AdminAccountRecord | null> {
    try {
      return await this.#primary.findByEmail(email);
    } catch (primaryError) {
      if (this.#canUseSecondary()) {
        return await this.#secondary.findByEmail(email);
      }
      throw primaryError;
    }
  }

  public async findById(userId: string): Promise<AdminAccountRecord | null> {
    try {
      return await this.#primary.findById(userId);
    } catch (primaryError) {
      if (this.#canUseSecondary()) {
        return await this.#secondary.findById(userId);
      }
      throw primaryError;
    }
  }

  public async recordLastLogin(userId: string): Promise<void> {
    try {
      await this.#primary.recordLastLogin(userId);
    } catch {
      if (this.#canUseSecondary()) {
        await this.#secondary.recordLastLogin(userId);
      }
    }
  }

  public async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
    try {
      await this.#primary.updatePasswordHash(userId, passwordHash);
    } catch (primaryError) {
      if (this.#canUseSecondary()) {
        await this.#secondary.updatePasswordHash(userId, passwordHash);
        return;
      }
      throw primaryError;
    }
  }
}

const adminRepository: BaseAdminRepository = new FallbackAdminRepository(
  new PrismaAdminRepository(),
  new NeonHttpAdminRepository(),
  () => Boolean(buildNeonHttpEndpoint(process.env.DATABASE_URL))
);

/**
 * Mengambil data akun admin berdasarkan email melalui abstraksi BaseAdminRepository.
 */
export async function getAdminUserByEmail(email: string): Promise<AdminAccountRecord | null> {
  return adminRepository.findByEmail(email);
}

/**
 * Mengambil data akun admin berdasarkan ID melalui abstraksi BaseAdminRepository.
 */
export async function getAdminUserById(userId: string): Promise<AdminAccountRecord | null> {
  return adminRepository.findById(userId);
}

/**
 * Memperbarui timestamp login terakhir admin.
 */
export async function recordAdminLastLogin(userId: string): Promise<void> {
  return adminRepository.recordLastLogin(userId);
}

/**
 * Memperbarui hash password admin di database.
 */
export async function saveAdminPasswordHash(userId: string, passwordHash: string): Promise<void> {
  return adminRepository.updatePasswordHash(userId, passwordHash);
}
