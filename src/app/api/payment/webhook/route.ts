import { NextRequest } from "next/server";
import { getPaymentByInvoice, updatePaymentStatus } from "@/lib/services/payments";
import {
  verifyMidtransSignature,
  verifyXenditCallbackToken,
} from "@/lib/payment/gateway";
import {
  apiSuccess,
  apiBadRequest,
  apiUnauthorized,
  apiNotFound,
  handleApiError,
} from "@/lib/api-response";

export const dynamic = "force-dynamic";

/**
 * POST /api/payment/webhook
 * Handler resmi callback webhook dari Midtrans atau Xendit dengan verifikasi signature kriptografis
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // 1. Format Notifikasi Midtrans (Wajib verifikasi SHA-512 signature_key)
    if (body.order_id && body.transaction_status) {
      const orderId = String(body.order_id);
      const statusCode = String(body.status_code || "");
      const grossAmount = String(body.gross_amount || "");
      const signatureKey = String(body.signature_key || "");

      if (
        !statusCode ||
        !grossAmount ||
        !signatureKey ||
        !verifyMidtransSignature({ orderId, statusCode, grossAmount, signatureKey })
      ) {
        return apiUnauthorized("Signature webhook Midtrans tidak valid atau ditolak.");
      }

      const existing = getPaymentByInvoice(orderId);
      if (!existing) {
        return apiNotFound(`Invoice ${orderId} tidak ditemukan.`);
      }

      const txStatus = String(body.transaction_status);
      let status: "SUCCESS" | "PENDING" | "FAILED" = "PENDING";
      if (txStatus === "settlement" || txStatus === "capture") {
        status = "SUCCESS";
      } else if (txStatus === "deny" || txStatus === "cancel" || txStatus === "expire") {
        status = "FAILED";
      }

      const updated = updatePaymentStatus(orderId, status, {
        gatewayTransactionId: body.transaction_id ? String(body.transaction_id) : undefined,
      });

      return apiSuccess({
        orderId,
        status,
        updated: Boolean(updated),
      });
    }

    // 2. Format Notifikasi Xendit (Wajib verifikasi header x-callback-token)
    if (body.external_id && body.status) {
      const callbackToken = request.headers.get("x-callback-token");
      if (!verifyXenditCallbackToken(callbackToken)) {
        return apiUnauthorized("Callback token webhook Xendit tidak valid atau ditolak.");
      }

      const externalId = String(body.external_id);
      const existing = getPaymentByInvoice(externalId);
      if (!existing) {
        return apiNotFound(`Invoice ${externalId} tidak ditemukan.`);
      }

      const xenditStatus = String(body.status);
      const status =
        xenditStatus === "PAID"
          ? "SUCCESS"
          : xenditStatus === "EXPIRED"
          ? "EXPIRED"
          : "FAILED";

      const updated = updatePaymentStatus(externalId, status, {
        gatewayTransactionId: body.id ? String(body.id) : undefined,
      });

      return apiSuccess({
        externalId,
        status,
        updated: Boolean(updated),
      });
    }

    return apiBadRequest("Format notifikasi webhook tidak dikenali");
  } catch (error) {
    return handleApiError(error, "Gagal memproses notifikasi webhook pembayaran");
  }
}
