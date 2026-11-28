import { ensureDatabaseExists, getDatabaseUrl } from "../src/db/client.ts";

const inputPath = Bun.argv[2];
if (!inputPath) {
  console.error("Usage: bun run db:restore <path-to-backup.sql>");
  process.exit(1);
}

const dbUrl = getDatabaseUrl();
await ensureDatabaseExists(dbUrl);

const proc = Bun.spawn(
  ["psql", dbUrl, "-v", "ON_ERROR_STOP=1", "-f", inputPath],
  {
    stdout: "inherit",
    stderr: "inherit",
  },
);

const code = await proc.exited;
if (code !== 0) {
  console.error(`psql restore exited with code ${code}`);
  process.exit(code);
}
console.log(`Database restored from ${inputPath}`);
