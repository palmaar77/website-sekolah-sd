interface RateLimitRecord {
  count: number;
  resetAt: number;
}

const MAX_STORE_ENTRIES = 10_000;
const rateLimitStore = new Map<string, RateLimitRecord>();

/**
 * Pembersih berkala entri yang kedaluwarsa untuk menghemat memori
 */
function cleanupExpiredRecords() {
  const now = Date.now();
  for (const [key, record] of rateLimitStore.entries()) {
    if (record.resetAt <= now) {
      rateLimitStore.delete(key);
    }
  }
}

// Jalankan pembersihan setiap 5 menit tanpa menahan event loop Node.js
if (typeof setInterval !== "undefined") {
  const timer = setInterval(cleanupExpiredRecords, 5 * 60 * 1000);
  if (timer && typeof (timer as NodeJS.Timeout).unref === "function") {
    (timer as NodeJS.Timeout).unref();
  }
}

/**
 * Mengambil IP klien secara aman dengan sanitasi panjang dan pemisahan proxy header
 */
export function getClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) {
    return realIp;
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) {
      return first;
    }
  }

  return "local-ip";
}

export interface RateLimitOptions {
  limit: number; // Jumlah request maksimum
  windowMs: number; // Jendela waktu dalam milidetik
}

/**
 * Memeriksa apakah request melebihi batas laju (Rate Limit)
 */
export function checkRateLimit(
  identifier: string,
  options: RateLimitOptions = { limit: 10, windowMs: 60 * 1000 }
): { success: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const record = rateLimitStore.get(identifier);

  if (!record || record.resetAt <= now) {
    // Cegah kebocoran memori jika terjadi banjir IP acak (DoS protection)
    if (rateLimitStore.size >= MAX_STORE_ENTRIES) {
      cleanupExpiredRecords();
      if (rateLimitStore.size >= MAX_STORE_ENTRIES) {
        const oldestKey = rateLimitStore.keys().next().value;
        if (oldestKey) rateLimitStore.delete(oldestKey);
      }
    }

    const newRecord: RateLimitRecord = {
      count: 1,
      resetAt: now + options.windowMs,
    };
    rateLimitStore.set(identifier, newRecord);
    return {
      success: true,
      remaining: options.limit - 1,
      resetAt: newRecord.resetAt,
    };
  }

  if (record.count >= options.limit) {
    return {
      success: false,
      remaining: 0,
      resetAt: record.resetAt,
    };
  }

  record.count += 1;
  return {
    success: true,
    remaining: options.limit - record.count,
    resetAt: record.resetAt,
  };
}
