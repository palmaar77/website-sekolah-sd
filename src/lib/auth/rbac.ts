/**
 * Sistem Role-Based Access Control (RBAC) & Proteksi IDOR berbasis 4 Pilar OOP:
 * - Abstraction  : BaseUser & SchoolStaffUser mendefinisikan kontrak izin dan akses data.
 * - Encapsulation: Identitas & role disimpan di private/protected field dengan getter read-only.
 * - Inheritance  : SuperAdminUser, AdminUser, StaffUser mewarisi SchoolStaffUser -> BaseUser;
 *                  StudentUser mewarisi BaseUser.
 * - Polymorphism : createUserEntity() mengembalikan BaseUser; assertStudentOwnership()
 *                  dan pengecekan hak akses dipanggil secara seragam dengan perilaku berbeda per role.
 */

import type { SessionPayload, StudentPayload } from "./jwt.ts";

export type AdminRole = "SUPER_ADMIN" | "ADMIN" | "STAFF";
export type UserRole = AdminRole | "STUDENT";

export const ROLES: Record<string, UserRole> = {
  SUPER_ADMIN: "SUPER_ADMIN",
  ADMIN: "ADMIN",
  STAFF: "STAFF",
  STUDENT: "STUDENT",
};

export type Permission =
  | "admin:access"
  | "admin:manage_users"
  | "admin:settings"
  | "admin:news"
  | "admin:announcements"
  | "admin:teachers"
  | "admin:ppdb"
  | "admin:academic"
  | "admin:messages"
  | "student:view_own_grades"
  | "student:view_own_profile"
  | "grades:read_all"
  | "grades:write";

/**
 * Matriks Hak Akses (Permissions Matrix) berdasarkan Role
 */
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  SUPER_ADMIN: [
    "admin:access",
    "admin:manage_users",
    "admin:settings",
    "admin:news",
    "admin:announcements",
    "admin:teachers",
    "admin:ppdb",
    "admin:academic",
    "admin:messages",
    "student:view_own_grades",
    "student:view_own_profile",
    "grades:read_all",
    "grades:write",
  ],
  ADMIN: [
    "admin:access",
    "admin:news",
    "admin:announcements",
    "admin:teachers",
    "admin:ppdb",
    "admin:academic",
    "admin:messages",
    "student:view_own_grades",
    "student:view_own_profile",
    "grades:read_all",
    "grades:write",
  ],
  STAFF: [
    "admin:access",
    "admin:news",
    "admin:announcements",
    "admin:ppdb",
    "admin:academic",
    "grades:read_all",
    "student:view_own_grades",
    "student:view_own_profile",
  ],
  STUDENT: ["student:view_own_grades", "student:view_own_profile"],
};

/**
 * Error khusus otorisasi & pelanggaran IDOR (Inheritance dari Error)
 */
export class AuthorizationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number = 403, code: string = "FORBIDDEN") {
    super(message);
    this.name = "AuthorizationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Abstraction & Encapsulation: Kelas induk abstrak seluruh pengguna portal sekolah.
 */
export abstract class BaseUser {
  #id: string;
  #name: string;
  #role: UserRole;

  constructor(id: string, name: string, role: UserRole) {
    this.#id = id;
    this.#name = name;
    this.#role = role;
  }

  public getId(): string {
    return this.#id;
  }

  public getName(): string {
    return this.#name;
  }

  public getRole(): UserRole {
    return this.#role;
  }

  public getPermissions(): Permission[] {
    return [...(ROLE_PERMISSIONS[this.#role] || [])];
  }

  public hasPermission(permission: Permission): boolean {
    return this.getPermissions().includes(permission);
  }

  public assertPermission(permission: Permission): void {
    if (!this.hasPermission(permission)) {
      throw new AuthorizationError(
        `Akses ditolak: peran ${this.#role} tidak memiliki izin ${permission}.`,
        403,
        "PERMISSION_DENIED"
      );
    }
  }

  public toPublicProfile(): { id: string; name: string; role: UserRole; dashboardPath: string } {
    return {
      id: this.#id,
      name: this.#name,
      role: this.#role,
      dashboardPath: this.getDashboardPath(),
    };
  }

  public abstract isStaff(): boolean;
  public abstract getDashboardPath(): string;
  public abstract canAccessStudentData(targetRegistrationNumber: string): boolean;
}

/**
 * Inheritance: Kelas induk staf/administrator sekolah (memiliki akses panel /admin dan seluruh data siswa).
 */
export abstract class SchoolStaffUser extends BaseUser {
  #email: string;

  constructor(id: string, name: string, email: string, role: AdminRole) {
    super(id, name, role);
    this.#email = email;
  }

  public getEmail(): string {
    return this.#email;
  }

  public isStaff(): boolean {
    return true;
  }

  public getDashboardPath(): string {
    return "/admin";
  }

  public canAccessStudentData(): boolean {
    return true;
  }
}

export class SuperAdminUser extends SchoolStaffUser {
  constructor(id: string, name: string, email: string) {
    super(id, name, email, "SUPER_ADMIN");
  }
}

export class AdminUser extends SchoolStaffUser {
  constructor(id: string, name: string, email: string) {
    super(id, name, email, "ADMIN");
  }
}

export class StaffUser extends SchoolStaffUser {
  constructor(id: string, name: string, email: string) {
    super(id, name, email, "STAFF");
  }
}

/**
 * Inheritance & Encapsulation: Pengguna Siswa yang terkunci ke nomor registrasinya sendiri (anti-IDOR).
 */
export class StudentUser extends BaseUser {
  #registrationNumber: string;

  constructor(registrationNumber: string, fullName: string) {
    const cleanReg = (registrationNumber || "").trim().toUpperCase();
    super(cleanReg, fullName, "STUDENT");
    this.#registrationNumber = cleanReg;
  }

  public getRegistrationNumber(): string {
    return this.#registrationNumber;
  }

  public isStaff(): boolean {
    return false;
  }

  public getDashboardPath(): string {
    return "/siswa/dashboard";
  }

  public canAccessStudentData(targetRegistrationNumber: string): boolean {
    const cleanTarget = (targetRegistrationNumber || "").trim().toUpperCase();
    return Boolean(cleanTarget && this.#registrationNumber && this.#registrationNumber === cleanTarget);
  }
}

/**
 * Polymorphism (Factory Pattern): mengubah payload sesi menjadi instance kelas BaseUser yang sesuai.
 */
export function createUserEntity(session: SessionPayload | StudentPayload): BaseUser {
  switch (session.role) {
    case "SUPER_ADMIN": {
      const s = session as SessionPayload;
      return new SuperAdminUser(s.userId, s.name, s.email);
    }
    case "ADMIN": {
      const s = session as SessionPayload;
      return new AdminUser(s.userId, s.name, s.email);
    }
    case "STAFF": {
      const s = session as SessionPayload;
      return new StaffUser(s.userId, s.name, s.email);
    }
    case "STUDENT": {
      const s = session as StudentPayload;
      return new StudentUser(s.registrationNumber, s.fullName);
    }
    default:
      throw new AuthorizationError("Peran pengguna tidak dikenali.", 403, "UNKNOWN_ROLE");
  }
}

/**
 * Memeriksa apakah role memiliki izin (permission) tertentu
 */
export function hasPermission(role: UserRole | string | undefined, permission: Permission): boolean {
  if (!role) return false;
  const permissions = ROLE_PERMISSIONS[role as UserRole];
  if (!permissions) return false;
  return permissions.includes(permission);
}

/**
 * Memeriksa apakah role user termasuk dalam daftar role yang diizinkan
 */
export function hasRole(userRole: string | undefined, allowedRoles: UserRole[]): boolean {
  if (!userRole) return false;
  return allowedRoles.includes(userRole as UserRole);
}

/**
 * Validasi role di server: melempar AuthorizationError jika tidak berhak
 */
export function assertRole(userRole: string | undefined, allowedRoles: UserRole[]): void {
  if (!userRole || !hasRole(userRole, allowedRoles)) {
    throw new AuthorizationError(
      `Akses ditolak. Anda memerlukan salah satu peran berikut: ${allowedRoles.join(", ")}`,
      403,
      "ROLE_UNAUTHORIZED"
    );
  }
}

/**
 * Validasi Kepemilikan Data Siswa (IDOR Protection) secara polimorfik melalui BaseUser.
 */
export function assertStudentOwnership(
  session: SessionPayload | StudentPayload | null | undefined,
  targetRegistrationNumber: string
): { isOwner: boolean; isAdmin: boolean } {
  if (!session) {
    throw new AuthorizationError("Sesi tidak valid atau belum masuk sistem.", 401, "UNAUTHORIZED");
  }

  const user = createUserEntity(session);
  if (user.isStaff()) {
    return { isOwner: false, isAdmin: true };
  }

  if (!user.canAccessStudentData(targetRegistrationNumber)) {
    throw new AuthorizationError(
      `Akses ditolak: Anda tidak memiliki wewenang untuk membaca nilai atau data siswa lain (${targetRegistrationNumber}).`,
      403,
      "IDOR_FORBIDDEN"
    );
  }

  return { isOwner: true, isAdmin: false };
}
