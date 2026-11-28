import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { DbPool } from "./db/client.ts";
import { createGraphQLHandler } from "./graphql/yoga.ts";
import { schemaSDL } from "./graphql/schema.ts";
import {
  exportJsonBackup,
  type ImportMode,
  importJsonBackup,
} from "./backup/json.ts";
import { createSqlDumpResponse } from "./backup/sql.ts";
import { createSseResponse } from "./events.ts";

export interface AppServerOptions {
  pool: DbPool;
  databaseUrl?: string;
  distDir?: string;
}

export function createRequestHandler(options: AppServerOptions) {
  const { pool, databaseUrl } = options;
  const distDir = resolve(options.distDir ?? join(process.cwd(), "dist"));
  const yoga = createGraphQLHandler(pool);

  return async function handleRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === "/graphql" || pathname.startsWith("/graphql/")) {
      return await yoga.fetch(request, { pool });
    }

    if (pathname === "/schema.graphql" && request.method === "GET") {
      return new Response(schemaSDL.trim() + "\n", {
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
        },
      });
    }

    if (pathname === "/health" && request.method === "GET") {
      try {
        await pool.query("SELECT 1");
        return Response.json({ ok: true, db: "connected" });
      } catch (err) {
        return Response.json(
          {
            ok: false,
            db: "disconnected",
            error: err instanceof Error ? err.message : String(err),
          },
          { status: 503 },
        );
      }
    }

    if (pathname === "/events" && request.method === "GET") {
      return createSseResponse(request);
    }

    if (pathname === "/api/export/json" && request.method === "GET") {
      const snapshot = await exportJsonBackup(pool);
      const dateStr = new Date().toISOString().slice(0, 10);
      return new Response(JSON.stringify(snapshot, null, 2), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="local-planner-backup-${dateStr}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (pathname === "/api/import/json" && request.method === "POST") {
      try {
        const body = await request.json();
        const queryMode = url.searchParams.get("mode")?.toUpperCase();
        const bodyMode = typeof body?.mode === "string"
          ? body.mode.toUpperCase()
          : undefined;
        const rawMode = bodyMode || queryMode || "MERGE";
        const mode: ImportMode = rawMode === "REPLACE_ALL"
          ? "REPLACE_ALL"
          : "MERGE";
        const payload = body?.backup ?? body?.data ? body : body;
        const summary = await importJsonBackup(
          pool,
          body?.backup ?? payload,
          mode,
        );
        return Response.json(summary);
      } catch (err) {
        return Response.json(
          {
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          },
          { status: 400 },
        );
      }
    }

    if (pathname === "/api/export/sql" && request.method === "GET") {
      return createSqlDumpResponse(databaseUrl);
    }

    // Serve built frontend static assets from dist/
    if (request.method === "GET" || request.method === "HEAD") {
      const staticRes = await serveStaticDist(distDir, pathname);
      if (staticRes) return staticRes;
    }

    return new Response("Not Found", { status: 404 });
  };
}

async function serveStaticDist(
  distDir: string,
  pathname: string,
): Promise<Response | null> {
  if (!existsSync(distDir)) return null;

  const decoded = decodeURIComponent(pathname);
  const relPath = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const candidate = resolve(distDir, relPath);

  // Prevent path traversal outside distDir
  if (!candidate.startsWith(distDir)) {
    return new Response("Forbidden", { status: 403 });
  }

  const file = Bun.file(candidate);
  if (await file.exists()) {
    return new Response(file);
  }

  // SPA fallback for client-side routes (only if not requesting an API/asset extension)
  if (!relPath.includes(".")) {
    const indexFile = Bun.file(join(distDir, "index.html"));
    if (await indexFile.exists()) {
      return new Response(indexFile, {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }
  }

  return null;
}
