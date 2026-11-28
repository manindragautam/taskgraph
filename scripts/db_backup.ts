import { getDatabaseUrl } from "../src/db/client.ts";

const dateStr = new Date().toISOString().slice(0, 10);
const outputPath = Bun.argv[2] || `local-planner-backup-${dateStr}.sql`;
const dbUrl = getDatabaseUrl();

const proc = Bun.spawn(
  [
    "pg_dump",
    "--no-owner",
    "--no-acl",
    "--clean",
    "--if-exists",
    "-f",
    outputPath,
    dbUrl,
  ],
  {
    stdout: "inherit",
    stderr: "inherit",
  },
);

const code = await proc.exited;
if (code !== 0) {
  console.error(`pg_dump exited with code ${code}`);
  process.exit(code);
}
console.log(`Database backup written to ${outputPath}`);
