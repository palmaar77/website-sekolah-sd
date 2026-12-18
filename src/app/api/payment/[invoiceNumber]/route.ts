import { NextRequest } from "next/server";
import { getPaymentByInvoice, maskPublicPayment } from "@/lib/services/payments";
import { createGatewayCheckout } from "@/lib/payment/gateway";
import { getSession } from "@/lib/auth/session";
import { apiSuccess, apiNotFound, handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ invoiceNumber: string }> }
) {
  try {
    const { invoiceNumber } = await context.params;
    const payment = getPaymentByInvoice(invoiceNumber);

    if (!payment) {
      return apiNotFound(
        `Faktur pembayaran dengan nomor ${invoiceNumber} tidak ditemukan.`
      );
    }

    const adminSession = await getSession();
    const isAdmin =
      Boolean(adminSession) &&
      ["SUPER_ADMIN", "ADMIN", "STAFF"].includes(adminSession!.role);

    const checkout = await createGatewayCheckout(payment);

    return apiSuccess({
      transaction: isAdmin ? payment : maskPublicPayment(payment),
      checkout,
    });
  } catch (error) {
    return handleApiError(error, "Gagal memuat detail tagihan pembayaran");
  }
}
