/**
 * Klien SQL over HTTPS (Port 443) untuk Neon PostgreSQL.
 * Digunakan sebagai jalur cadangan bila koneksi TCP port 5432 diblokir firewall hosting
 * atau query engine native Prisma gagal dimuat di lingkungan shared hosting.
 */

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
 * Mengeksekusi query SQL berparameter ($1, $2, ...) ke Neon melalui HTTPS port 443.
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

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Neon-Connection-String": connectionString,
      },
      body: JSON.stringify({ query, params }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err: unknown) {
    const e = err as { name?: string; cause?: { code?: string }; code?: string };
    const code = e?.cause?.code || e?.code || e?.name || "FETCH_FAILED";
    throw new Error(`NEON_FETCH_${code}`);
  }

  if (!response.ok) {
    throw new Error(`NEON_HTTP_ERROR_${response.status}`);
  }

  const data = (await response.json()) as { rows?: T[] };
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
