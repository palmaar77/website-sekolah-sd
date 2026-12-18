import { NextRequest } from "next/server";
import { simulatePaymentSuccess } from "@/lib/payment/gateway";
import { getPaymentByInvoice } from "@/lib/services/payments";
import { requireAuth } from "@/lib/auth/session";
import { logActivity } from "@/lib/audit";
import { getClientIp } from "@/lib/rate-limit";
import {
  apiSuccess,
  apiForbidden,
  apiNotFound,
  handleApiError,
} from "@/lib/api-response";

export const dynamic = "force-dynamic";

/**
 * POST /api/payment/[invoiceNumber]/simulate
 * Simulasi pembayaran sandbox hanya diizinkan untuk Admin terautentikasi
 * dan hanya aktif di lingkungan development atau ketika ALLOW_PAYMENT_SIMULATION="true".
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ invoiceNumber: string }> }
) {
  try {
    const session = await requireAuth(["SUPER_ADMIN", "ADMIN", "STAFF"]);

    const isSimulationAllowed =
      process.env.NODE_ENV !== "production" ||
      process.env.ALLOW_PAYMENT_SIMULATION === "true";

    if (!isSimulationAllowed) {
      return apiForbidden(
        "Simulasi pembayaran dinonaktifkan pada server produksi demi keamanan transaksi.",
        "SIMULATION_DISABLED"
      );
    }

    const { invoiceNumber } = await context.params;
    const existing = getPaymentByInvoice(invoiceNumber);

    if (!existing) {
      return apiNotFound(`Transaksi dengan invoice ${invoiceNumber} tidak ditemukan.`);
    }

    const updated = simulatePaymentSuccess(invoiceNumber);

    await logActivity({
      adminId: session.userId,
      adminName: session.name,
      action: "SIMULATE_PAYMENT",
      details: `Mensimulasikan pelunasan invoice ${invoiceNumber}`,
      ipAddress: getClientIp(request),
    });

    return apiSuccess(updated, {
      message: "Simulasi pembayaran berhasil! Status transaksi kini LUNAS.",
      simulated: true,
    });
  } catch (error) {
    return handleApiError(error, "Gagal mensimulasikan pembayaran");
  }
}
