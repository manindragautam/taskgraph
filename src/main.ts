import {
  createPool,
  ensureDatabaseExists,
  getDatabaseUrl,
} from "./db/client.ts";
import { runMigrations } from "./db/migrate.ts";
import { createRequestHandler } from "./server.ts";

const port = Number(Bun.env.PORT || "4321");
const hostname = "127.0.0.1";
const databaseUrl = getDatabaseUrl();

await ensureDatabaseExists(databaseUrl);
const pool = createPool(databaseUrl);
await runMigrations(pool);

const handler = createRequestHandler({ pool, databaseUrl });

const server = Bun.serve({
  hostname,
  port,
  fetch: handler,
  idleTimeout: 120,
});

console.log(`TaskGraph server listening on http://${hostname}:${server.port}`);
console.log(`GraphQL & GraphiQL: http://${hostname}:${server.port}/graphql`);
console.log(`GraphQL SDL:        http://${hostname}:${server.port}/schema.graphql`);

const shutdown = async () => {
  server.stop();
  await pool.close();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
