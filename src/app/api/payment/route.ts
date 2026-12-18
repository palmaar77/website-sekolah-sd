import { NextRequest } from "next/server";
import {
  getPayments,
  createPayment,
  maskPublicPayment,
  PaymentStatus,
  PaymentType,
} from "@/lib/services/payments";
import { createGatewayCheckout } from "@/lib/payment/gateway";
import { createPaymentSchema } from "@/lib/validations/payment";
import { getSession } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { sanitizeInput } from "@/lib/security/sanitize";
import {
  apiSuccess,
  apiCreated,
  apiBadRequest,
  apiTooManyRequests,
  handleApiError,
} from "@/lib/api-response";

export const dynamic = "force-dynamic";

const PUBLIC_STANDARD_TARIFFS: Record<string, number[]> = {
  SPP: [350000],
  UANG_GEDUNG: [1000000, 3000000],
};

/**
 * GET /api/payment
 * Admin terautentikasi dapat melihat seluruh daftar.
 * Pengunjung publik wajib menyertakan kata kunci / nomor registrasi spesifik dan PII disamarkan.
 */
export async function GET(request: NextRequest) {
  try {
    const adminSession = await getSession();
    const isAdmin =
      Boolean(adminSession) &&
      ["SUPER_ADMIN", "ADMIN", "STAFF"].includes(adminSession!.role);

    const { searchParams } = new URL(request.url);
    const query = searchParams.get("query")?.trim() || undefined;
    const status = (searchParams.get("status") as PaymentStatus) || undefined;
    const paymentType = (searchParams.get("paymentType") as PaymentType) || undefined;
    const studentReg = searchParams.get("studentReg")?.trim() || undefined;

    if (!isAdmin) {
      const hasSpecificSearch =
        (query && query.length >= 4) || (studentReg && studentReg.length >= 4);

      if (!hasSpecificSearch) {
        return apiSuccess([], {
          total: 0,
          filtered: false,
          requiresSearch: true,
        });
      }
    }

    const rawData = getPayments({
      query,
      status,
      paymentType,
      studentReg,
    });

    const data = isAdmin ? rawData : rawData.map(maskPublicPayment);

    return apiSuccess(data, {
      total: data.length,
      filtered: Boolean(query || status || paymentType || studentReg),
    });
  } catch (error) {
    return handleApiError(error, "Gagal memuat daftar pembayaran");
  }
}

/**
 * POST /api/payment
 * Membuat invoice pembayaran baru dengan validasi tarif & sanitasi XSS
 */
export async function POST(request: NextRequest) {
  try {
    const adminSession = await getSession();
    const isAdmin =
      Boolean(adminSession) &&
      ["SUPER_ADMIN", "ADMIN", "STAFF"].includes(adminSession!.role);

    const ip = getClientIp(request);
    if (!isAdmin) {
      const rateCheck = checkRateLimit(`payment-create:${ip}`, {
        limit: 10,
        windowMs: 15 * 60 * 1000,
      });
      if (!rateCheck.success) {
        return apiTooManyRequests(
          "Terlalu banyak pembuatan tagihan dari IP ini. Silakan tunggu beberapa saat."
        );
      }
    }

    const body = await request.json();
    const parsed = createPaymentSchema.safeParse(body);

    if (!parsed.success) {
      return apiBadRequest(
        "Validasi data pembayaran gagal",
        parsed.error.flatten().fieldErrors
      );
    }

    // Validasi integritas nominal untuk publik agar nominal SPP/Uang Gedung tidak dimanipulasi dari client
    if (!isAdmin) {
      const allowedTariffs = PUBLIC_STANDARD_TARIFFS[parsed.data.paymentType];
      if (!allowedTariffs || !allowedTariffs.includes(parsed.data.amount)) {
        return apiBadRequest(
          "Nominal tagihan tidak sesuai dengan tarif resmi sekolah."
        );
      }
    }

    const method = parsed.data.paymentMethod;
    const computedAdminFee =
      isAdmin && parsed.data.adminFee !== undefined
        ? parsed.data.adminFee
        : method === "QRIS" || method === "GOPAY" || method === "SHOPEEPAY"
        ? 2500
        : 0;

    const newPayment = createPayment({
      studentRegistrationNumber: sanitizeInput(parsed.data.studentRegistrationNumber),
      studentName: sanitizeInput(parsed.data.studentName),
      studentClass: sanitizeInput(parsed.data.studentClass),
      parentName: sanitizeInput(parsed.data.parentName),
      parentPhone: parsed.data.parentPhone.trim(),
      parentEmail: parsed.data.parentEmail ? parsed.data.parentEmail.trim().toLowerCase() : null,
      paymentType: parsed.data.paymentType,
      paymentTitle: parsed.data.paymentTitle ? sanitizeInput(parsed.data.paymentTitle) : undefined,
      period: sanitizeInput(parsed.data.period),
      academicYear: parsed.data.academicYear ? sanitizeInput(parsed.data.academicYear) : undefined,
      amount: parsed.data.amount,
      adminFee: computedAdminFee,
      paymentMethod: method,
      paymentGateway: parsed.data.paymentGateway,
      notes: parsed.data.notes ? sanitizeInput(parsed.data.notes) : undefined,
    });

    const checkout = await createGatewayCheckout(newPayment);

    return apiCreated(
      {
        transaction: isAdmin ? newPayment : maskPublicPayment(newPayment),
        checkout,
      },
      "Tagihan pembayaran berhasil diterbitkan"
    );
  } catch (error) {
    return handleApiError(error, "Gagal membuat tagihan pembayaran");
  }
}
