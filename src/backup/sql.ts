import { getDatabaseUrl } from "../db/client.ts";

export function createSqlDumpResponse(databaseUrl?: string): Response {
  const dbUrl = getDatabaseUrl(databaseUrl);
  const dateStr = new Date().toISOString().slice(0, 10);

  const proc = Bun.spawn(
    ["pg_dump", "--no-owner", "--no-acl", "--clean", "--if-exists", dbUrl],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );

  const stderrPromise = new Response(proc.stderr).text();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = proc.stdout.getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) controller.enqueue(value);
        }
        const exitCode = await proc.exited;
        if (exitCode !== 0) {
          const errText = await stderrPromise;
          controller.error(
            new Error(`pg_dump failed (${exitCode}): ${errText}`),
          );
          return;
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
    cancel() {
      try {
        proc.kill();
      } catch {
        // Ignore
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/sql; charset=utf-8",
      "Content-Disposition": `attachment; filename="local-planner-backup-${dateStr}.sql"`,
      "Cache-Control": "no-store",
    },
  });
}
