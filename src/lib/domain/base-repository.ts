/**
 * Abstraksi Dasar Pola Repository (OOP: Abstraction & Polymorphism)
 * Memisahkan kontrak akses data dari detail implementasi penyimpanan (Prisma, Neon HTTPS, dsb).
 */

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
 * Kelas abstrak untuk semua entity domain dengan identitas dan serialisasi JSON standar.
 */
export abstract class BaseDomainEntity<TJson> {
  protected readonly _id: string;
  protected _updatedAt: string;

  constructor(id: string, updatedAt?: string | Date) {
    this._id = id;
    this._updatedAt =
      updatedAt instanceof Date
        ? updatedAt.toISOString()
        : updatedAt || new Date().toISOString();
  }

  public getId(): string {
    return this._id;
  }

  public getUpdatedAt(): string {
    return this._updatedAt;
  }

  protected markUpdated(): void {
    this._updatedAt = new Date().toISOString();
  }

  public abstract toJSON(): TJson;
}

/**
 * Kontrak abstrak repository akun administrator (Abstraction).
 */
export abstract class BaseAdminRepository {
  public abstract readonly sourceName: string;

  public abstract findByEmail(email: string): Promise<AdminAccountRecord | null>;
  public abstract findById(userId: string): Promise<AdminAccountRecord | null>;
  public abstract recordLastLogin(userId: string): Promise<void>;
  public abstract updatePasswordHash(userId: string, passwordHash: string): Promise<void>;
}
