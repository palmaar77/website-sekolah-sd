/**
 * OWASP Top 10 CSRF (Cross-Site Request Forgery) & Origin Validation
 * Memvalidasi header Origin & Referer pada setiap request HTTP mutasi (POST, PUT, PATCH, DELETE)
 * untuk memastikan request berasal dari domain sekolah yang sah.
 */

import type { NextRequest } from "next/server";

export interface OriginValidationResult {
  isValid: boolean;
  reason?: string;
}

function getExpectedHost(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const hostHeader = forwardedHost || request.headers.get("host") || "";
  return hostHeader.split(",")[0].trim().toLowerCase();
}

/**
 * Memvalidasi apakah request mutasi berasal dari domain yang sama (Same-Origin)
 */
export function validateSameOrigin(request: NextRequest): OriginValidationResult {
  const method = request.method.toUpperCase();

  // Request aman (idempotent / read-only) tidak memerlukan pengecekan origin
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return { isValid: true };
  }

  const hostHeader = getExpectedHost(request);
  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");

  // 1. Jika ada Origin header, periksa kecocokan ketat dengan Host
  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      if (hostHeader && originUrl.host.toLowerCase() === hostHeader) {
        return { isValid: true };
      }
      return {
        isValid: false,
        reason: `Origin tidak cocok. Permintaan dari ${originUrl.host} ditolak untuk host ${hostHeader}.`,
      };
    } catch {
      return { isValid: false, reason: "Format Origin header tidak valid." };
    }
  }

  // 2. Jika Origin tidak tersedia, fallback ke Referer header
  if (refererHeader) {
    try {
      const refererUrl = new URL(refererHeader);
      if (hostHeader && refererUrl.host.toLowerCase() === hostHeader) {
        return { isValid: true };
      }
      return {
        isValid: false,
        reason: `Referer tidak cocok. Permintaan dari ${refererUrl.host} ditolak untuk host ${hostHeader}.`,
      };
    } catch {
      return { isValid: false, reason: "Format Referer header tidak valid." };
    }
  }

  // 3. Periksa header modern Fetch Metadata bila tersedia
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "same-origin") {
    return { isValid: true };
  }
  if (secFetchSite && secFetchSite !== "none") {
    return {
      isValid: false,
      reason: `Sec-Fetch-Site tidak diizinkan: ${secFetchSite}.`,
    };
  }

  // Di lingkungan produksi, tolak mutasi jika tidak ada bukti Origin / Referer / Sec-Fetch-Site sama sekali
  if (process.env.NODE_ENV === "production") {
    return {
      isValid: false,
      reason: "Permintaan mutasi wajib menyertakan header Origin atau Referer yang valid.",
    };
  }

  return { isValid: true };
}
