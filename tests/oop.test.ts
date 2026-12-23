import crypto from "crypto";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BasePaymentGateway,
  MidtransGateway,
  XenditGateway,
  SimulationGateway,
  createPaymentGateway,
} from "../src/lib/payment/gateway.ts";
import {
  BaseUser,
  SchoolStaffUser,
  SuperAdminUser,
  AdminUser,
  StaffUser,
  StudentUser,
  createUserEntity,
  AuthorizationError,
} from "../src/lib/auth/rbac.ts";
import {
  BaseDomainEntity,
  BaseAdminRepository,
  type AdminAccountRecord,
} from "../src/lib/domain/base-repository.ts";
import {
  SubjectGradeEntity,
  StudentReportEntity,
} from "../src/lib/domain/student-report.ts";
import type { PaymentTransaction } from "../src/lib/services/payments.ts";

const sampleTransaction: PaymentTransaction = {
  id: "tx-oop-1",
  invoiceNumber: "INV-2026-SPP-OOP01",
  studentRegistrationNumber: "PPDB-2025-A1001",
  studentName: "Ananda Uji OOP",
  studentClass: "Kelas 1-A",
  parentName: "Orang Tua Uji",
  parentPhone: "081234567890",
  paymentType: "SPP",
  paymentTitle: "SPP Oktober 2026",
  period: "Oktober 2026",
  academicYear: "2026/2027",
  amount: 350000,
  adminFee: 0,
  totalAmount: 350000,
  paymentMethod: "QRIS",
  paymentGateway: "MIDTRANS",
  gatewayTransactionId: "gw-oop-1",
  status: "PENDING",
  expiryDate: "2026-12-31T00:00:00.000Z",
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

describe("4 Pilar OOP: Payment Gateway Hierarchy", () => {
  it("Inheritance & Polymorphism: seluruh gateway mewarisi BasePaymentGateway dan berperilaku berbeda", () => {
    const gateways: BasePaymentGateway[] = [
      new MidtransGateway({ serverKey: "srv-key", clientKey: "cli-key", isProduction: false }),
      new XenditGateway({ callbackToken: "cb-token", isProduction: false }),
      new SimulationGateway(),
    ];

    const providers = gateways.map((gw) => {
      assert.ok(gw instanceof BasePaymentGateway);
      return gw.createCheckout(sampleTransaction).provider;
    });

    assert.deepEqual(providers, ["MIDTRANS", "XENDIT", "SIMULATION"]);
    assert.equal(gateways[0].mapWebhookStatus("settlement"), "SUCCESS");
    assert.equal(gateways[0].mapWebhookStatus("expire"), "EXPIRED");
    assert.equal(gateways[1].mapWebhookStatus("PAID"), "SUCCESS");
    assert.equal(gateways[1].mapWebhookStatus("FAILED"), "FAILED");
    assert.equal(gateways[2].mapWebhookStatus("SUCCESS"), "SUCCESS");
    assert.equal(gateways[2].mapWebhookStatus("OTHER"), "PENDING");
  });

  it("Encapsulation: secret key tidak terekspos ke luar instance gateway", () => {
    const midtrans = new MidtransGateway({
      serverKey: "TOP-SECRET-KEY",
      clientKey: "PUBLIC-CLI",
      isProduction: true,
    });
    const xendit = new XenditGateway({
      callbackToken: "XENDIT-SECRET-TOKEN",
      isProduction: true,
    });

    assert.ok(!JSON.stringify(midtrans).includes("TOP-SECRET-KEY"));
    assert.ok(!JSON.stringify(xendit).includes("XENDIT-SECRET-TOKEN"));
    assert.equal(Object.keys(midtrans).includes("serverKey"), false);
    assert.equal(Object.keys(xendit).includes("callbackToken"), false);

    const validSig = crypto
      .createHash("sha512")
      .update("INV-12001000.00TOP-SECRET-KEY")
      .digest("hex");
    assert.equal(
      midtrans.verifyWebhook({
        orderId: "INV-1",
        statusCode: "200",
        grossAmount: "1000.00",
        signatureKey: validSig,
      }),
      true
    );
    assert.equal(xendit.verifyWebhook({ callbackToken: "XENDIT-SECRET-TOKEN" }), true);
    assert.equal(xendit.verifyWebhook({ callbackToken: "WRONG" }), false);
    assert.ok(createPaymentGateway("MIDTRANS") instanceof MidtransGateway);
  });
});

describe("4 Pilar OOP: User & RBAC Hierarchy", () => {
  it("Inheritance, Abstraction & Polymorphism: setiap role menurunkan BaseUser dengan perilaku akses berbeda", () => {
    const superAdmin = createUserEntity({
      userId: "u1",
      name: "Super Admin",
      email: "super@school.test",
      role: "SUPER_ADMIN",
    });
    const admin = createUserEntity({
      userId: "u2",
      name: "Admin",
      email: "admin@school.test",
      role: "ADMIN",
    });
    const staff = createUserEntity({
      userId: "u3",
      name: "Staff",
      email: "staff@school.test",
      role: "STAFF",
    });
    const student = createUserEntity({
      registrationNumber: "ppdb-2025-a1001",
      fullName: "Siswa A",
      status: "ACCEPTED",
      role: "STUDENT",
    });

    assert.ok(superAdmin instanceof SuperAdminUser);
    assert.ok(superAdmin instanceof SchoolStaffUser);
    assert.ok(superAdmin instanceof BaseUser);
    assert.ok(admin instanceof AdminUser);
    assert.ok(staff instanceof StaffUser);
    assert.ok(student instanceof StudentUser);
    assert.ok(student instanceof BaseUser);
    assert.equal(student instanceof SchoolStaffUser, false);

    assert.equal(superAdmin.getDashboardPath(), "/admin");
    assert.equal(student.getDashboardPath(), "/siswa/dashboard");
    assert.equal(superAdmin.canAccessStudentData("PPDB-2025-Z9999"), true);
    assert.equal(student.canAccessStudentData("PPDB-2025-A1001"), true);
    assert.equal(student.canAccessStudentData("PPDB-2025-OTHER"), false);

    assert.equal(superAdmin.hasPermission("admin:manage_users"), true);
    assert.equal(admin.hasPermission("admin:manage_users"), false);
    assert.equal(staff.hasPermission("grades:write"), false);
    assert.throws(() => staff.assertPermission("grades:write"), AuthorizationError);
  });
});

describe("4 Pilar OOP: Domain Entities & BaseAdminRepository", () => {
  it("SubjectGradeEntity & StudentReportEntity mengenkapsulasi skor 0..100 dan menghitung GPA", () => {
    const math = new SubjectGradeEntity({ code: "mtk", name: "Matematika", kkm: 75, score: 150 });
    const ind = new SubjectGradeEntity({ code: "bind", name: "Bahasa Indonesia", kkm: 75, score: -10 });

    assert.ok(math instanceof BaseDomainEntity);
    assert.equal(math.getScore(), 100);
    assert.equal(math.getPredicate(), "A");
    assert.equal(math.isPassed(), true);

    assert.equal(ind.getScore(), 0);
    assert.equal(ind.getPredicate(), "D");
    assert.equal(ind.isPassed(), false);

    ind.updateScore(84);
    assert.equal(ind.getScore(), 84);
    assert.equal(ind.getPredicate(), "B");
    assert.equal(ind.isPassed(), true);

    const report = new StudentReportEntity("ppdb-2025-a1001", [math, ind]);
    assert.ok(report instanceof BaseDomainEntity);
    assert.equal(report.calculateGpa(), 92);
    assert.equal(report.getTotalSubjects(), 2);
  });

  it("Subclass BaseAdminRepository memenuhi kontrak abstrak repository secara polimorfik", async () => {
    class InMemoryAdminRepository extends BaseAdminRepository {
      public readonly sourceName = "MEMORY";
      #items: Map<string, AdminAccountRecord>;

      constructor(items: AdminAccountRecord[]) {
        super();
        this.#items = new Map(items.map((item) => [item.email, item]));
      }

      public async findByEmail(email: string): Promise<AdminAccountRecord | null> {
        return this.#items.get(email) ?? null;
      }

      public async findById(userId: string): Promise<AdminAccountRecord | null> {
        for (const item of this.#items.values()) {
          if (item.id === userId) return item;
        }
        return null;
      }

      public async recordLastLogin(userId: string): Promise<void> {
        const user = await this.findById(userId);
        if (user) user.lastLoginAt = new Date().toISOString();
      }

      public async updatePasswordHash(userId: string, passwordHash: string): Promise<void> {
        const user = await this.findById(userId);
        if (user) user.passwordHash = passwordHash;
      }
    }

    const repo: BaseAdminRepository = new InMemoryAdminRepository([
      {
        id: "adm-1",
        name: "Admin Uji",
        email: "adm@school.test",
        passwordHash: "hash-awal",
        role: "SUPER_ADMIN",
        isActive: true,
        lastLoginAt: null,
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ]);

    assert.ok(repo instanceof BaseAdminRepository);
    const found = await repo.findByEmail("adm@school.test");
    assert.equal(found?.id, "adm-1");
    await repo.updatePasswordHash("adm-1", "hash-baru");
    await repo.recordLastLogin("adm-1");
    const updated = await repo.findById("adm-1");
    assert.equal(updated?.passwordHash, "hash-baru");
    assert.ok(updated?.lastLoginAt);
  });
});
