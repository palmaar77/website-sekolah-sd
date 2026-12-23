/**
 * Modul Integrasi Gateway Pembayaran berbasis 4 Pilar OOP:
 * - Abstraction  : BasePaymentGateway mendefinisikan kontrak checkout, verifikasi webhook, dan mapping status.
 * - Encapsulation: Secret key/token disimpan di private field (#) agar tidak bocor ke luar kelas.
 * - Inheritance  : MidtransGateway, XenditGateway, dan SimulationGateway mewarisi BasePaymentGateway.
 * - Polymorphism : Factory createPaymentGateway() & webhook handler memanggil method yang sama dengan perilaku berbeda.
 */

import crypto from "crypto";
import type { PaymentTransaction } from "../services/payments.ts";
import { updatePaymentStatus } from "../services/payments.ts";

export type GatewayProvider = "MIDTRANS" | "XENDIT" | "SIMULATION";
export type MappedWebhookStatus = "SUCCESS" | "PENDING" | "FAILED" | "EXPIRED";

export interface GatewayConfig {
  provider: GatewayProvider;
  isProduction: boolean;
  midtrans: {
    serverKey: string;
    clientKey: string;
    isProduction: boolean;
    snapUrl: string;
  };
  xendit: {
    secretKey: string;
    invoiceUrl: string;
  };
}

export interface GatewayCheckoutResult {
  provider: GatewayProvider;
  snapToken?: string;
  redirectUrl?: string;
  qrCodeUrl?: string;
  vaNumber?: string;
  instructions: string[];
}

export interface MidtransWebhookPayload {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
}

export interface XenditWebhookPayload {
  callbackToken: string | null;
}

export type WebhookVerificationPayload = MidtransWebhookPayload | XenditWebhookPayload;

/**
 * Abstraction: Kelas induk abstrak untuk semua provider gateway pembayaran.
 */
export abstract class BasePaymentGateway {
  protected readonly provider: GatewayProvider;
  protected readonly isProduction: boolean;

  constructor(provider: GatewayProvider, isProduction: boolean) {
    this.provider = provider;
    this.isProduction = isProduction;
  }

  public getProvider(): GatewayProvider {
    return this.provider;
  }

  public isProductionMode(): boolean {
    return this.isProduction;
  }

  /**
   * Encapsulation: perbandingan konstan-waktu terpusat untuk mencegah timing attack.
   */
  protected timingSafeEqualString(actual: string, expected: string): boolean {
    const actualBuf = Buffer.from(actual, "utf8");
    const expectedBuf = Buffer.from(expected, "utf8");
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  }

  protected buildCheckoutBase(transaction: PaymentTransaction): Omit<GatewayCheckoutResult, "instructions"> {
    return {
      provider: this.provider,
      qrCodeUrl: transaction.qrCodeUrl || undefined,
      vaNumber: transaction.vaNumber || undefined,
    };
  }

  public abstract createCheckout(transaction: PaymentTransaction): GatewayCheckoutResult;
  public abstract verifyWebhook(payload: WebhookVerificationPayload): boolean;
  public abstract mapWebhookStatus(rawStatus: string): MappedWebhookStatus;
}

/**
 * Inheritance + Encapsulation: Implementasi khusus Midtrans.
 */
export class MidtransGateway extends BasePaymentGateway {
  #serverKey: string;
  #clientKey: string;

  constructor(config: { serverKey: string; clientKey: string; isProduction: boolean }) {
    super("MIDTRANS", config.isProduction);
    this.#serverKey = config.serverKey.trim();
    this.#clientKey = config.clientKey.trim();
  }

  public getSnapScriptUrl(): string {
    return this.isProduction
      ? "https://app.midtrans.com/snap/snap.js"
      : "https://app.sandbox.midtrans.com/snap/snap.js";
  }

  public hasClientKey(): boolean {
    return Boolean(this.#clientKey);
  }

  public createCheckout(transaction: PaymentTransaction): GatewayCheckoutResult {
    const snapToken = transaction.snapToken || `snap-token-${transaction.invoiceNumber}`;
    const snapHost = this.isProduction
      ? "https://app.midtrans.com"
      : "https://app.sandbox.midtrans.com";

    return {
      ...this.buildCheckoutBase(transaction),
      snapToken,
      redirectUrl: `${snapHost}/snap/v2/vtweb/${snapToken}`,
      instructions: [
        "Pilih metode pembayaran yang Anda inginkan (QRIS, GoPay, ShopeePay, atau Transfer Virtual Account).",
        "Lakukan pembayaran sesuai nominal tepat hingga digit terakhir sebelum batas waktu berakhir.",
        "Sistem akan memverifikasi pembayaran Anda secara otomatis dalam beberapa detik.",
        "Setelah lunas, Kwitansi Resmi Sekolah berstempel digital dapat langsung diunduh dalam format PDF.",
      ],
    };
  }

  public verifyWebhook(payload: WebhookVerificationPayload): boolean {
    if (!("orderId" in payload) || !this.#serverKey) return false;
    if (!payload.orderId || !payload.statusCode || !payload.grossAmount || !payload.signatureKey) {
      return false;
    }

    const expected = crypto
      .createHash("sha512")
      .update(`${payload.orderId}${payload.statusCode}${payload.grossAmount}${this.#serverKey}`)
      .digest("hex");

    return this.timingSafeEqualString(
      payload.signatureKey.toLowerCase(),
      expected.toLowerCase()
    );
  }

  public mapWebhookStatus(rawStatus: string): MappedWebhookStatus {
    const normalized = rawStatus.toLowerCase();
    if (normalized === "settlement" || normalized === "capture") return "SUCCESS";
    if (normalized === "expire") return "EXPIRED";
    if (normalized === "deny" || normalized === "cancel") return "FAILED";
    return "PENDING";
  }
}

/**
 * Inheritance + Encapsulation: Implementasi khusus Xendit.
 */
export class XenditGateway extends BasePaymentGateway {
  #callbackToken: string;

  constructor(config: { callbackToken: string; isProduction: boolean }) {
    super("XENDIT", config.isProduction);
    this.#callbackToken = config.callbackToken.trim();
  }

  public createCheckout(transaction: PaymentTransaction): GatewayCheckoutResult {
    const invoiceUrl =
      transaction.invoiceUrl || `https://checkout.xendit.co/web/${transaction.invoiceNumber}`;

    return {
      ...this.buildCheckoutBase(transaction),
      redirectUrl: invoiceUrl,
      instructions: [
        "Buka tautan Invoice Xendit atau pindai kode QRIS yang tersedia.",
        "Salin nomor Virtual Account sesuai bank pilihan Anda.",
        "Selesaikan transaksi melalui ATM, Mobile Banking, atau dompet digital.",
        "Kwitansi bukti bayar sah diterbitkan instan begitu pembayaran terdeteksi.",
      ],
    };
  }

  public verifyWebhook(payload: WebhookVerificationPayload): boolean {
    if (!("callbackToken" in payload) || !this.#callbackToken || !payload.callbackToken) {
      return false;
    }
    return this.timingSafeEqualString(payload.callbackToken.trim(), this.#callbackToken);
  }

  public mapWebhookStatus(rawStatus: string): MappedWebhookStatus {
    const normalized = rawStatus.toUpperCase();
    if (normalized === "PAID") return "SUCCESS";
    if (normalized === "EXPIRED") return "EXPIRED";
    return "FAILED";
  }
}

/**
 * Inheritance: Implementasi mode simulasi sandbox.
 */
export class SimulationGateway extends BasePaymentGateway {
  constructor() {
    super("SIMULATION", false);
  }

  public createCheckout(transaction: PaymentTransaction): GatewayCheckoutResult {
    return {
      ...this.buildCheckoutBase(transaction),
      instructions: [
        "Mode simulasi aktif (Sandbox / Test Mode).",
        "Gunakan tombol simulasi di bawah untuk menguji alur pembayaran berhasil secara instan.",
        "Kwitansi resmi PDF dapat langsung dicetak setelah simulasi berhasil.",
      ],
    };
  }

  public verifyWebhook(): boolean {
    return false;
  }

  public mapWebhookStatus(rawStatus: string): MappedWebhookStatus {
    return rawStatus.toUpperCase() === "SUCCESS" ? "SUCCESS" : "PENDING";
  }
}

/**
 * Polymorphism (Factory Pattern): mengembalikan instance konkret bertipe abstrak BasePaymentGateway.
 */
export function createPaymentGateway(provider?: GatewayProvider): BasePaymentGateway {
  const config = getGatewayConfig();
  const target = provider || config.provider;

  switch (target) {
    case "MIDTRANS":
      return new MidtransGateway({
        serverKey: process.env.MIDTRANS_SERVER_KEY || "",
        clientKey: process.env.MIDTRANS_CLIENT_KEY || "",
        isProduction: config.isProduction,
      });
    case "XENDIT":
      return new XenditGateway({
        callbackToken: process.env.XENDIT_CALLBACK_TOKEN || "",
        isProduction: config.isProduction,
      });
    case "SIMULATION":
    default:
      return new SimulationGateway();
  }
}

/**
 * Membaca konfigurasi gateway pembayaran dari Environment Variables atau Placeholder Default
 */
export function getGatewayConfig(): GatewayConfig {
  const isProd =
    process.env.NODE_ENV === "production" && process.env.MIDTRANS_IS_PRODUCTION === "true";
  const configuredProvider = (process.env.PAYMENT_GATEWAY_PROVIDER || "MIDTRANS").toUpperCase();
  const provider: GatewayProvider =
    configuredProvider === "XENDIT"
      ? "XENDIT"
      : configuredProvider === "SIMULATION"
        ? "SIMULATION"
        : "MIDTRANS";

  return {
    provider,
    isProduction: isProd,
    midtrans: {
      serverKey: process.env.MIDTRANS_SERVER_KEY || "",
      clientKey: process.env.MIDTRANS_CLIENT_KEY || "",
      isProduction: isProd,
      snapUrl: isProd
        ? "https://app.midtrans.com/snap/snap.js"
        : "https://app.sandbox.midtrans.com/snap/snap.js",
    },
    xendit: {
      secretKey: process.env.XENDIT_SECRET_KEY || "",
      invoiceUrl: "https://api.xendit.co/v2/invoices",
    },
  };
}

/**
 * Wrapper kompatibel mundur untuk verifikasi webhook Midtrans melalui MidtransGateway.
 */
export function verifyMidtransSignature(params: MidtransWebhookPayload): boolean {
  return createPaymentGateway("MIDTRANS").verifyWebhook(params);
}

/**
 * Wrapper kompatibel mundur untuk verifikasi webhook Xendit melalui XenditGateway.
 */
export function verifyXenditCallbackToken(headerToken: string | null): boolean {
  return createPaymentGateway("XENDIT").verifyWebhook({ callbackToken: headerToken });
}

/**
 * Menyiapkan payload checkout ke Gateway Pembayaran secara polimorfik.
 */
export async function createGatewayCheckout(
  transaction: PaymentTransaction
): Promise<GatewayCheckoutResult> {
  const gateway = createPaymentGateway(transaction.paymentGateway);
  return gateway.createCheckout(transaction);
}

/**
 * Simulasi konfirmasi pembayaran instan (Webhook simulator untuk testing & preview cepat)
 */
export function simulatePaymentSuccess(invoiceNumber: string) {
  return updatePaymentStatus(invoiceNumber, "SUCCESS");
}
