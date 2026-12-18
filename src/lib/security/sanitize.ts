/**
 * OWASP Top 10 Sanitization & Protection Utilities
 * Menerapkan mitigasi terhadap:
 * - A03: Injection & Stored/Reflected XSS (CWE-79)
 * - Anti-CSV Formula Injection / Spreadsheet Injection (CWE-1236)
 * - Perlindungan Data Pribadi / Masking Sensitif (UU PDP / GDPR / PII)
 */

const CSV_FORMULA_CHARACTERS = ["=", "+", "-", "@", "\t", "\r"];

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#x27;",
  "/": "&#x2F;",
  "`": "&#x60;",
};

/**
 * Mengonversi karakter khusus HTML menjadi HTML entity
 * Mencegah serangan Cross-Site Scripting (XSS)
 */
export function escapeHtml(input: string): string {
  if (!input || typeof input !== "string") return "";
  return input.replace(/[&<>"'/`]/g, (char) => HTML_ESCAPE_MAP[char] || char);
}

/**
 * Membersihkan string dari tag HTML berbahaya, event handler, dan pseudo-protocol injections
 */
export function sanitizeInput(input: string | null | undefined): string {
  if (input === null || input === undefined) return "";
  if (typeof input !== "string") return String(input);

  let cleaned = input.trim();
  // Hapus pola pseudo-protocol berbahaya dalam konten input
  cleaned = cleaned.replace(/javascript\s*:/gi, "");
  cleaned = cleaned.replace(/vbscript\s*:/gi, "");
  cleaned = cleaned.replace(/data\s*:\s*text\/html/gi, "");
  // Hapus tag HTML <script>...</script> beserta isinya
  cleaned = cleaned.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "");
  // Hapus inline event handlers seperti onerror=, onload=
  cleaned = cleaned.replace(/\bon\w+\s*=/gi, "");
  // Escape tag HTML sisa untuk keamanan
  return escapeHtml(cleaned);
}

/**
 * Validasi aman untuk URL gambar / lampiran agar menolak skema XSS (javascript:, data:text/html, svg)
 */
export function sanitizeSafeUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  // Izinkan path relatif lokal aplikasi
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  // Izinkan data URL khusus gambar raster (tolak image/svg+xml & html)
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  // Izinkan hanya protokol http(s) yang valid
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * Sanitasi rekursif untuk objek input (misalnya request body)
 */
export function sanitizeObject<T extends Record<string, unknown>>(obj: T): T {
  if (!obj || typeof obj !== "object") return obj;

  const result: Record<string, unknown> | unknown[] = Array.isArray(obj) ? [] : {};

  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === "string") {
      (result as Record<string, unknown>)[key] = sanitizeInput(value);
    } else if (value !== null && typeof value === "object") {
      (result as Record<string, unknown>)[key] = sanitizeObject(value as Record<string, unknown>);
    } else {
      (result as Record<string, unknown>)[key] = value;
    }
  }

  return result as T;
}

/**
 * Mencegah serangan CSV / Spreadsheet Formula Injection (CWE-1236)
 */
export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return '""';
  }

  let str = String(value).trim();

  if (str.length > 0 && CSV_FORMULA_CHARACTERS.includes(str[0])) {
    str = `'${str}`;
  }

  return `"${str.replace(/"/g, '""')}"`;
}

/**
 * Sensor Nomor Induk Kependudukan (NIK 16 digit)
 */
export function maskNIK(nik: string | null | undefined): string {
  if (!nik || typeof nik !== "string") return "-";
  const clean = nik.trim();
  if (clean.length < 8) return clean;
  const start = clean.slice(0, 4);
  const end = clean.slice(-4);
  const maskedCount = Math.max(0, clean.length - 8);
  return `${start}${"*".repeat(maskedCount)}${end}`;
}

/**
 * Sensor Nomor Telepon / WhatsApp
 */
export function maskPhone(phone: string | null | undefined): string {
  if (!phone || typeof phone !== "string") return "-";
  const clean = phone.trim();
  if (clean.length <= 6) return clean;
  const start = clean.slice(0, 4);
  const end = clean.slice(-4);
  const maskedCount = Math.max(0, clean.length - 8);
  return `${start}${"*".repeat(maskedCount)}${end}`;
}

/**
 * Sensor Alamat Email
 */
export function maskEmail(email: string | null | undefined): string {
  if (!email || typeof email !== "string" || !email.includes("@")) return "-";
  const [localPart, domain] = email.trim().split("@");
  if (localPart.length <= 2) {
    return `${localPart[0]}*@${domain}`;
  }
  const start = localPart[0];
  const end = localPart[localPart.length - 1];
  const maskedCount = Math.max(1, localPart.length - 2);
  return `${start}${"*".repeat(maskedCount)}${end}@${domain}`;
}
