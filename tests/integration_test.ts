import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  createPool,
  ensureDatabaseExists,
  type DbPool,
} from "../src/db/client.ts";
import { runMigrations } from "../src/db/migrate.ts";
import { createRequestHandler } from "../src/server.ts";

const TEST_DB_URL =
  Bun.env.TEST_DATABASE_URL ||
  "postgres://localhost:5432/local_planner_test";

let pool: DbPool;
let handleRequest: (req: Request) => Promise<Response>;

async function gql<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const req = new Request("http://127.0.0.1:4321/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const res = await handleRequest(req);
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    data?: T;
    errors?: Array<{ message: string }>;
  };
  if (body.errors?.length) {
    throw new Error(body.errors.map((e) => e.message).join("; "));
  }
  return body.data as T;
}

beforeAll(async () => {
  await ensureDatabaseExists(TEST_DB_URL);
  pool = createPool(TEST_DB_URL);
  await runMigrations(pool);
  handleRequest = createRequestHandler({ pool, databaseUrl: TEST_DB_URL });
});

beforeEach(async () => {
  await pool.query("TRUNCATE projects CASCADE");
});

afterAll(async () => {
  await pool.close();
});

describe("TaskGraph GraphQL API & Backup Integration", () => {
  test("health and schema.graphql endpoints return expected payloads", async () => {
    const healthRes = await handleRequest(
      new Request("http://127.0.0.1:4321/health"),
    );
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toEqual({ ok: true, db: "connected" });

    const sdlRes = await handleRequest(
      new Request("http://127.0.0.1:4321/schema.graphql"),
    );
    expect(sdlRes.status).toBe(200);
    expect(sdlRes.headers.get("content-type")).toContain("text/plain");
    const sdl = await sdlRes.text();
    expect(sdl).toContain("planProject(input: PlanProjectInput!): PlanProjectResult!");
    expect(sdl).toContain("claimNextIssue(projectId: ID!): Issue");
  });

  test("planProject -> nextReadyIssue -> claimNextIssue -> completeIssue dependency workflow", async () => {
    const planned = await gql<{
      planProject: {
        project: { id: string; key: string; issueSeq: number; repoPath: string };
        epics: Array<{ id: string; title: string }>;
        sprint: { id: string; name: string; status: string };
        issues: Array<{
          id: string;
          key: string;
          title: string;
          status: string;
          priority: string;
          blockedByIds: string[];
          acceptanceCriteria: string[];
          targetFiles: string[];
        }>;
      };
    }>(`
      mutation {
        planProject(input: {
          key: "REEL",
          name: "Reel Engine",
          repoPath: "/tmp/reel-repo",
          epics: [
            { ref: "core", title: "Core Pipeline", color: "#6366f1" }
          ],
          sprint: {
            name: "Sprint 1",
            goal: "Ship initial pipeline",
            status: ACTIVE
          },
          issues: [
            {
              ref: "t1",
              epicRef: "core",
              title: "Setup DB schema",
              priority: P1,
              order: 100,
              acceptanceCriteria: ["Migration runs", "Tables created"],
              targetFiles: ["src/db/schema.ts"]
            },
            {
              ref: "t2",
              epicRef: "core",
              title: "Build GraphQL API",
              priority: P0,
              order: 50,
              blockedByRefs: ["t1"],
              acceptanceCriteria: ["Schema serves SDL"],
              targetFiles: ["src/graphql/yoga.ts"]
            },
            {
              ref: "t3",
              epicRef: "core",
              title: "Add health endpoint",
              priority: P2,
              order: 200
            }
          ]
        }) {
          project { id key issueSeq repoPath }
          epics { id title }
          sprint { id name status }
          issues {
            id key title status priority blockedByIds acceptanceCriteria targetFiles
          }
        }
      }
    `);

    const { project, issues } = planned.planProject;
    expect(project.key).toBe("REEL");
    expect(project.issueSeq).toBe(3);
    expect(issues.length).toBe(3);
    expect(issues[0].key).toBe("REEL-1");
    expect(issues[1].key).toBe("REEL-2");
    expect(issues[1].blockedByIds).toEqual([issues[0].id]);

    // Even though REEL-2 is P0, it is blocked by REEL-1, so nextReadyIssue must return REEL-1
    const next1 = await gql<{ nextReadyIssue: { id: string; key: string } | null }>(
      `query($pid: ID!) { nextReadyIssue(projectId: $pid) { id key } }`,
      { pid: project.id },
    );
    expect(next1.nextReadyIssue?.key).toBe("REEL-1");

    // Concurrent claimNextIssue calls must never claim the same issue twice
    const [claimA, claimB] = await Promise.all([
      gql<{ claimNextIssue: { id: string; key: string; status: string } | null }>(
        `mutation($pid: ID!) { claimNextIssue(projectId: $pid) { id key status } }`,
        { pid: project.id },
      ),
      gql<{ claimNextIssue: { id: string; key: string; status: string } | null }>(
        `mutation($pid: ID!) { claimNextIssue(projectId: $pid) { id key status } }`,
        { pid: project.id },
      ),
    ]);

    const claimedKeys = [
      claimA.claimNextIssue?.key,
      claimB.claimNextIssue?.key,
    ].sort();
    // REEL-1 and REEL-3 are unblocked; REEL-2 remains blocked until REEL-1 is DONE
    expect(claimedKeys).toEqual(["REEL-1", "REEL-3"]);

    // No further ready issue while REEL-1 is IN_PROGRESS
    const nextWhileBusy = await gql<{ nextReadyIssue: { key: string } | null }>(
      `query($pid: ID!) { nextReadyIssue(projectId: $pid) { key } }`,
      { pid: project.id },
    );
    expect(nextWhileBusy.nextReadyIssue).toBeNull();

    // Complete REEL-1 with verification evidence -> REEL-2 becomes ready
    const completed = await gql<{
      completeIssue: {
        id: string;
        key: string;
        status: string;
        verificationNotes: string;
        commitSha: string;
      };
    }>(
      `mutation($id: ID!) {
        completeIssue(id: $id, verificationNotes: "All checks green", commitSha: "deadbeef") {
          id key status verificationNotes commitSha
        }
      }`,
      { id: issues[0].id },
    );
    expect(completed.completeIssue.status).toBe("DONE");
    expect(completed.completeIssue.verificationNotes).toBe("All checks green");
    expect(completed.completeIssue.commitSha).toBe("deadbeef");

    const claimedAfter = await gql<{
      claimNextIssue: { key: string; status: string } | null;
    }>(
      `mutation($pid: ID!) { claimNextIssue(projectId: $pid) { key status } }`,
      { pid: project.id },
    );
    expect(claimedAfter.claimNextIssue?.key).toBe("REEL-2");
    expect(claimedAfter.claimNextIssue?.status).toBe("IN_PROGRESS");

    // Upsert existing project via planProject matched by repoPath
    const replan = await gql<{
      planProject: { project: { id: string; name: string }; issues: Array<{ key: string }> };
    }>(`
      mutation {
        planProject(input: {
          key: "REEL",
          name: "Reel Engine v2",
          repoPath: "/tmp/reel-repo",
          issues: [{ title: "Followup polish", priority: P3 }]
        }) {
          project { id name }
          issues { key }
        }
      }
    `);
    expect(replan.planProject.project.id).toBe(project.id);
    expect(replan.planProject.project.name).toBe("Reel Engine v2");
    expect(replan.planProject.issues[0].key).toBe("REEL-4");
  });

  test("JSON export -> wipe -> import round-trip preserves entities, dependencies, and comments", async () => {
    const planned = await gql<{
      planProject: {
        project: { id: string; key: string };
        issues: Array<{ id: string; key: string }>;
      };
    }>(`
      mutation {
        planProject(input: {
          key: "MIGR",
          name: "Migration Test",
          epics: [{ ref: "e1", title: "Backup Epic" }],
          sprint: { name: "Sprint M1", status: ACTIVE },
          issues: [
            { ref: "a", epicRef: "e1", title: "Base task", priority: P0 },
            { ref: "b", epicRef: "e1", title: "Dependent task", blockedByRefs: ["a"], priority: P1 }
          ]
        }) {
          project { id key }
          issues { id key }
        }
      }
    `);

    const issueA = planned.planProject.issues[0];
    const issueB = planned.planProject.issues[1];

    await gql(
      `mutation($id: ID!) {
        addIssueComment(issueId: $id, author: AGENT, body: "Ready to execute") { id }
      }`,
      { id: issueA.id },
    );

    // Export via HTTP endpoint
    const exportRes = await handleRequest(
      new Request("http://127.0.0.1:4321/api/export/json"),
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-disposition")).toContain(
      "local-planner-backup-",
    );
    const snapshot = await exportRes.json();
    expect(snapshot.version).toBe(1);
    expect(snapshot.data.projects.length).toBe(1);
    expect(snapshot.data.issues.length).toBe(2);
    expect(snapshot.data.dependencies.length).toBe(1);
    expect(snapshot.data.comments.length).toBe(1);

    // Wipe database completely
    await pool.query("TRUNCATE projects CASCADE");
    const emptyProjects = await gql<{ projects: unknown[] }>(`query { projects { id } }`);
    expect(emptyProjects.projects.length).toBe(0);

    // Restore via POST /api/import/json with REPLACE_ALL
    const importRes = await handleRequest(
      new Request("http://127.0.0.1:4321/api/import/json", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "REPLACE_ALL", backup: snapshot }),
      }),
    );
    expect(importRes.status).toBe(200);
    const importSummary = await importRes.json();
    expect(importSummary.ok).toBe(true);
    expect(importSummary.issuesImported).toBe(2);
    expect(importSummary.dependenciesImported).toBe(1);
    expect(importSummary.commentsImported).toBe(1);

    // Verify restored graph
    const restored = await gql<{
      issue: {
        id: string;
        key: string;
        blockedByIds: string[];
        comments: Array<{ author: string; body: string }>;
      } | null;
      nextReadyIssue: { key: string } | null;
    }>(
      `query($pid: ID!, $bid: ID!) {
        issue(id: $bid) {
          id key blockedByIds
          comments { author body }
        }
        nextReadyIssue(projectId: $pid) { key }
      }`,
      { pid: planned.planProject.project.id, bid: issueB.id },
    );

    expect(restored.issue?.key).toBe("MIGR-2");
    expect(restored.issue?.blockedByIds).toEqual([issueA.id]);
    expect(restored.nextReadyIssue?.key).toBe("MIGR-1");

    // Also verify comment survived on issueA
    const restoredA = await gql<{
      issue: { comments: Array<{ author: string; body: string }> } | null;
    }>(
      `query($aid: ID!) { issue(id: $aid) { comments { author body } } }`,
      { aid: issueA.id },
    );
    expect(restoredA.issue?.comments).toEqual([
      { author: "AGENT", body: "Ready to execute" },
    ]);

    // Verify MERGE mode upserts cleanly without duplicating
    const mergeRes = await gql<{
      importBackup: { ok: boolean; mode: string; projectsImported: number };
    }>(
      `mutation($json: String!) {
        importBackup(json: $json, mode: MERGE) {
          ok mode projectsImported
        }
      }`,
      { json: JSON.stringify(snapshot) },
    );
    expect(mergeRes.importBackup).toEqual({
      ok: true,
      mode: "MERGE",
      projectsImported: 1,
    });
  });
});
