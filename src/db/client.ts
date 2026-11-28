import { SQL, type ReservedSQL, type TransactionSQL } from "bun";

export const DEFAULT_DATABASE_URL = "postgres://localhost:5432/local_planner";

export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>>;
}

export interface DbPool extends DbClient {
  sql: SQL;
  close(): Promise<void>;
}

export function getDatabaseUrl(overrideUrl?: string): string {
  if (overrideUrl) return overrideUrl;
  const envUrl = Bun.env.DATABASE_URL?.trim();
  if (envUrl) return envUrl;

  const host = Bun.env.PGHOST?.trim();
  const port = Bun.env.PGPORT?.trim() || "5432";
  const user = Bun.env.PGUSER?.trim();
  const password = Bun.env.PGPASSWORD ?? "";
  const database = Bun.env.PGDATABASE?.trim() || "local_planner";

  if (host || user || password || Bun.env.PGDATABASE?.trim()) {
    const auth = user
      ? password
        ? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`
        : `${encodeURIComponent(user)}@`
      : "";
    return `postgres://${auth}${host || "localhost"}:${port}/${encodeURIComponent(database)}`;
  }

  return DEFAULT_DATABASE_URL;
}

function wrapSql(handle: SQL | TransactionSQL | ReservedSQL): DbClient {
  return {
    async query<T = Record<string, unknown>>(
      text: string,
      params: unknown[] = [],
    ): Promise<QueryResult<T>> {
      const result = await handle.unsafe(text, params);
      const rows = Array.from(result) as T[];
      return {
        rows,
        rowCount: rows.length,
      };
    },
  };
}

/**
 * Ensures the target PostgreSQL database exists, creating it via the
 * maintenance `postgres` database if missing (PostgreSQL SQLSTATE 3D000).
 */
export async function ensureDatabaseExists(databaseUrl: string): Promise<void> {
  const probe = new SQL({ url: databaseUrl, max: 1 });
  try {
    await probe.unsafe("SELECT 1");
    return;
  } catch (err: unknown) {
    const pgErr = err as { code?: string; errno?: string };
    if (pgErr?.errno !== "3D000" && pgErr?.code !== "3D000") {
      throw err;
    }
  } finally {
    await probe.close().catch(() => {});
  }

  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, "");
  if (!dbName || !/^[A-Za-z0-9_.-]+$/.test(dbName)) {
    throw new Error(`Invalid database name in DATABASE_URL: "${dbName}"`);
  }

  parsed.pathname = "/postgres";
  const adminSql = new SQL({ url: parsed.toString(), max: 1 });
  try {
    const existing = await adminSql.unsafe(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [dbName],
    );
    if (existing.length === 0) {
      const safeName = dbName.replace(/"/g, '""');
      await adminSql.unsafe(`CREATE DATABASE "${safeName}"`);
    }
  } finally {
    await adminSql.close().catch(() => {});
  }
}

export function createPool(databaseUrl?: string): DbPool {
  const sql = new SQL({
    url: getDatabaseUrl(databaseUrl),
    max: 10,
  });
  const base = wrapSql(sql);
  return {
    sql,
    query: base.query,
    async close() {
      await sql.close();
    },
  };
}

export async function withTransaction<T>(
  pool: DbPool,
  fn: (client: DbClient) => Promise<T>,
): Promise<T> {
  return await pool.sql.begin(async (tx) => {
    return await fn(wrapSql(tx));
  });
}
