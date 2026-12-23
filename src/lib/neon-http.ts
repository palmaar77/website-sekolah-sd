/**
 * Klien SQL over HTTPS (Port 443, dipaksa IPv4) untuk Neon PostgreSQL.
 * Digunakan sebagai jalur cadangan bila koneksi TCP port 5432 diblokir firewall hosting,
 * query engine native Prisma gagal dimuat, atau IPv6 server hosting timeout di Node.js 20.
 */

import https from "https";

export interface NeonAdminUserRow {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/**
 * Mengekstrak endpoint HTTPS Neon SQL API secara aman (anti-SSRF).
 * Mengembalikan null bila connection string tidak valid atau bukan domain resmi `.neon.tech`.
 */
export function buildNeonHttpEndpoint(rawConnectionString?: string): string | null {
  if (!rawConnectionString) return null;
  const trimmed = rawConnectionString.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    if (protocol !== "postgres:" && protocol !== "postgresql:") {
      return null;
    }

    const hostname = parsed.hostname.toLowerCase();
    if (!hostname.endsWith(".neon.tech")) {
      return null;
    }

    return `https://${hostname}/sql`;
  } catch {
    return null;
  }
}

/**
 * Melakukan HTTPS POST khusus IPv4 (family: 4) agar tidak terkena bug ETIMEDOUT IPv6 Node.js 20.
 */
function postJsonIpv4(
  endpointUrl: string,
  headers: Record<string, string>,
  payload: string,
  timeoutMs = 12000
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(endpointUrl);
    const req = https.request(
      {
        hostname: url.hostname,
        port: 443,
        path: url.pathname,
        method: "POST",
        family: 4,
        headers: {
          ...headers,
          "Content-Length": Buffer.byteLength(payload, "utf8"),
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(Object.assign(new Error("Request timeout"), { code: "ETIMEDOUT" }));
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

/**
 * Mengeksekusi query SQL berparameter ($1, $2, ...) ke Neon melalui HTTPS port 443 (IPv4).
 */
export async function neonHttpQuery<T = Record<string, unknown>>(
  query: string,
  params: unknown[] = []
): Promise<T[]> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("MISSING_DATABASE_URL");
  }
  const endpoint = buildNeonHttpEndpoint(connectionString);
  if (!endpoint) {
    throw new Error("NON_NEON_DATABASE_URL");
  }

  let response: { status: number; body: string };
  try {
    response = await postJsonIpv4(
      endpoint,
      {
        "Content-Type": "application/json",
        "Neon-Connection-String": connectionString,
      },
      JSON.stringify({ query, params })
    );
  } catch (err: unknown) {
    const e = err as { name?: string; cause?: { code?: string }; code?: string };
    const code = e?.cause?.code || e?.code || e?.name || "FETCH_FAILED";
    throw new Error(`NEON_FETCH_${code}`);
  }

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`NEON_HTTP_ERROR_${response.status}`);
  }

  const data = JSON.parse(response.body) as { rows?: T[] };
  return Array.isArray(data.rows) ? data.rows : [];
}

export async function findAdminUserByEmailViaNeonHttp(
  email: string
): Promise<NeonAdminUserRow | null> {
  const rows = await neonHttpQuery<NeonAdminUserRow>(
    `SELECT id, name, email, "passwordHash", role::text AS role, "isActive", "lastLoginAt", "createdAt"
     FROM admin_users
     WHERE email = $1
     LIMIT 1`,
    [email]
  );
  return rows[0] ?? null;
}

export async function findAdminUserByIdViaNeonHttp(
  userId: string
): Promise<NeonAdminUserRow | null> {
  const rows = await neonHttpQuery<NeonAdminUserRow>(
    `SELECT id, name, email, "passwordHash", role::text AS role, "isActive", "lastLoginAt", "createdAt"
     FROM admin_users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );
  return rows[0] ?? null;
}

export async function updateAdminLastLoginViaNeonHttp(userId: string): Promise<void> {
  await neonHttpQuery(
    `UPDATE admin_users
     SET "lastLoginAt" = NOW(), "updatedAt" = NOW()
     WHERE id = $1`,
    [userId]
  );
}

export interface DatabaseErrorDiagnostic {
  reason: string;
  hasDbUrl: boolean;
  isNeonHost: boolean;
}

/**
 * Mengklasifikasikan error database menjadi kode diagnostik aman tanpa membocorkan kredensial.
 */
export function classifyDatabaseError(dbError: unknown): DatabaseErrorDiagnostic {
  const errObj = dbError as {
    name?: string;
    code?: string;
    message?: string;
    cause?: { code?: string };
  };
  const rawMsg = typeof errObj?.message === "string" ? errObj.message : "";
  const dbUrl = process.env.DATABASE_URL?.trim() || "";
  const hasDbUrl = Boolean(dbUrl);
  const isNeonHost = /\.neon\.tech/i.test(dbUrl);

  let reason = "DB_UNKNOWN_ERROR";
  if (!hasDbUrl) {
    reason = "MISSING_DATABASE_URL";
  } else if (/^NEON_(FETCH|HTTP_ERROR)_/.test(rawMsg)) {
    reason = rawMsg.slice(0, 48);
  } else if (rawMsg === "NON_NEON_DATABASE_URL") {
    reason = "NON_NEON_DATABASE_URL";
  } else if (errObj?.cause?.code || errObj?.code) {
    reason = String(errObj.cause?.code || errObj.code).slice(0, 32);
  } else if (errObj?.name) {
    reason = String(errObj.name).slice(0, 32);
  }

  return { reason, hasDbUrl, isNeonHost };
}

export async function updateAdminPasswordHashViaNeonHttp(
  userId: string,
  passwordHash: string
): Promise<void> {
  await neonHttpQuery(
    `UPDATE admin_users
     SET "passwordHash" = $1, "updatedAt" = NOW()
     WHERE id = $2`,
    [passwordHash, userId]
  );
}
