import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/session";
import { logActivity } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";
import { sanitizeInput } from "@/lib/security/sanitize";
import {
  getPaymentById,
  updatePaymentStatus,
  deletePayment,
} from "@/lib/services/payments";
import {
  apiSuccess,
  apiNotFound,
  apiBadRequest,
  handleApiError,
} from "@/lib/api-response";

export const dynamic = "force-dynamic";

const updateAdminPaymentSchema = z.object({
  status: z.enum(["PENDING", "SUCCESS", "FAILED", "EXPIRED"]),
  notes: z.string().max(500).nullable().optional(),
  paymentMethod: z
    .enum([
      "QRIS",
      "BCA_VA",
      "MANDIRI_VA",
      "BRI_VA",
      "BNI_VA",
      "GOPAY",
      "SHOPEEPAY",
      "OVO",
      "TUNAI",
    ])
    .optional(),
});

/**
 * PATCH /api/admin/payment/[id]
 * Konfirmasi manual status pembayaran oleh Bendahara / Admin Sekolah (Dilindungi RBAC)
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(["SUPER_ADMIN", "ADMIN", "STAFF"]);
    const { id } = await context.params;
    const payment = getPaymentById(id);

    if (!payment) {
      return apiNotFound(`Transaksi pembayaran dengan ID ${id} tidak ditemukan.`);
    }

    const body = await request.json();
    const parsed = updateAdminPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return apiBadRequest(
        "Status atau data pembayaran tidak valid.",
        parsed.error.flatten().fieldErrors
      );
    }

    const updated = updatePaymentStatus(payment.invoiceNumber, parsed.data.status, {
      notes:
        parsed.data.notes !== undefined
          ? parsed.data.notes
            ? sanitizeInput(parsed.data.notes)
            : null
          : payment.notes,
      paymentMethod: parsed.data.paymentMethod || payment.paymentMethod,
    });

    await logActivity({
      adminId: session.userId,
      adminName: session.name,
      action: "UPDATE_PAYMENT_STATUS",
      details: `Mengubah status invoice ${payment.invoiceNumber} menjadi ${parsed.data.status}`,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated, { message: "Status pembayaran berhasil diperbarui" });
  } catch (error) {
    return handleApiError(error, "Gagal memperbarui status pembayaran");
  }
}

/**
 * DELETE /api/admin/payment/[id]
 * Menghapus transaksi pembayaran oleh SUPER_ADMIN / ADMIN
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(["SUPER_ADMIN", "ADMIN"]);
    const { id } = await context.params;
    const existing = getPaymentById(id);

    if (!existing) {
      return apiNotFound(`Transaksi pembayaran dengan ID ${id} tidak ditemukan.`);
    }

    const success = deletePayment(id);

    await logActivity({
      adminId: session.userId,
      adminName: session.name,
      action: "DELETE_PAYMENT",
      details: `Menghapus invoice ${existing.invoiceNumber} (${existing.studentName})`,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(
      { deleted: success },
      { message: "Transaksi pembayaran berhasil dihapus" }
    );
  } catch (error) {
    return handleApiError(error, "Gagal menghapus transaksi pembayaran");
  }
}
