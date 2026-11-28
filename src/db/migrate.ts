import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { withTransaction, type DbPool } from "./client.ts";

interface Migration {
  version: number;
  name: string;
  sql: string;
}

async function loadMigrations(): Promise<Migration[]> {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const migrationsDir = join(currentDir, "migrations");
  const entries = await readdir(migrationsDir, { withFileTypes: true });
  const migrations: Migration[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".sql")) continue;
    const match = entry.name.match(/^(\d+)_(.+)\.sql$/);
    if (!match) continue;
    const version = Number(match[1]);
    const sql = await readFile(join(migrationsDir, entry.name), "utf8");
    migrations.push({ version, name: entry.name, sql });
  }

  migrations.sort((a, b) => a.version - b.version);
  return migrations;
}

export async function runMigrations(pool: DbPool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const appliedRes = await pool.query<{ version: number }>(
    "SELECT version FROM _migrations",
  );
  const applied = new Set(appliedRes.rows.map((r) => r.version));
  const migrations = await loadMigrations();

  for (const migration of migrations) {
    if (applied.has(migration.version)) continue;
    await withTransaction(pool, async (tx) => {
      // Split or execute multi-statement migration via simple query
      await tx.query(migration.sql);
      await tx.query(
        "INSERT INTO _migrations (version, name) VALUES ($1, $2)",
        [migration.version, migration.name],
      );
    });
  }
}
