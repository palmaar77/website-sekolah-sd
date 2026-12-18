/**
 * Google Maps Embed & Navigation Helpers
 * Terlindungi dari injeksi URL berbahaya (javascript:, iframe phishing non-Google).
 */

const ALLOWED_MAPS_HOSTS = new Set([
  "www.google.com",
  "google.com",
  "maps.google.com",
  "www.google.co.id",
  "maps.google.co.id",
]);

function isAllowedGoogleMapsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_MAPS_HOSTS.has(host)) return null;
    if (parsed.pathname.includes("/maps")) {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function parseGoogleMapsEmbedUrl(
  input?: string | null,
  fallbackQuery = "SD Negeri Harapan Bangsa"
): string {
  const cleanInput = (input || "").trim();

  // 1. Jika pengguna menempelkan kode tag HTML <iframe> lengkap dari Google Maps
  if (cleanInput.includes("<iframe")) {
    const srcMatch = cleanInput.match(/src=["']([^"']+)["']/i);
    if (srcMatch && srcMatch[1]) {
      const validated = isAllowedGoogleMapsUrl(srcMatch[1]);
      if (validated) return validated;
    }
    return `https://maps.google.com/maps?q=${encodeURIComponent(fallbackQuery)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  }

  // 2. Jika sudah berupa embed URL Google Maps yang valid
  if (
    cleanInput.startsWith("http") &&
    (cleanInput.includes("/maps/embed") || cleanInput.includes("output=embed"))
  ) {
    const validated = isAllowedGoogleMapsUrl(cleanInput);
    if (validated) return validated;
  }

  // 3. Jika pengguna menyalin link URL pencarian Google Maps biasa (host resmi terverifikasi)
  if (isAllowedGoogleMapsUrl(cleanInput)) {
    const qParamMatch = cleanInput.match(/[?&]q=([^&]+)/);
    if (qParamMatch && qParamMatch[1]) {
      const decoded = decodeURIComponent(qParamMatch[1].replace(/\+/g, " "));
      return `https://maps.google.com/maps?q=${encodeURIComponent(decoded)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
    }

    const placeMatch = cleanInput.match(/\/place\/([^/@?]+)/);
    if (placeMatch && placeMatch[1]) {
      const decoded = decodeURIComponent(placeMatch[1].replace(/\+/g, " "));
      return `https://maps.google.com/maps?q=${encodeURIComponent(decoded)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
    }

    const coordMatch = cleanInput.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
    if (coordMatch && coordMatch[1] && coordMatch[2]) {
      return `https://maps.google.com/maps?q=${coordMatch[1]},${coordMatch[2]}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
    }
  }

  // 4. Jika input berupa nama alamat, kota, atau nama sekolah manual (tolak HTML maupun URL asing)
  if (
    cleanInput.length > 0 &&
    !cleanInput.includes("<") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(cleanInput)
  ) {
    return `https://maps.google.com/maps?q=${encodeURIComponent(cleanInput)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  }

  // 5. Fallback ke alamat sekolah default
  return `https://maps.google.com/maps?q=${encodeURIComponent(fallbackQuery)}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
}

/**
 * Menghasilkan link langsung untuk petunjuk arah / navigasi Google Maps
 */
export function getGoogleMapsDirectionsUrl(destinationQuery: string): string {
  const query = (destinationQuery || "SD Negeri Harapan Bangsa").trim();
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
}

/**
 * Menghasilkan link langsung untuk membuka lokasi di Google Maps di tab baru
 */
export function getGoogleMapsSearchUrl(locationQuery: string): string {
  const query = (locationQuery || "SD Negeri Harapan Bangsa").trim();
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
