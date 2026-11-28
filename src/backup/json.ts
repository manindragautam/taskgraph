import { withTransaction, type DbPool } from "../db/client.ts";
import {
  type CommentAuthor,
  type EpicDTO,
  type EpicRow,
  type EpicStatus,
  type IssueCommentDTO,
  type IssueCommentRow,
  type IssueDTO,
  type IssueRow,
  type IssueStatus,
  mapComment,
  mapEpic,
  mapIssue,
  mapProject,
  mapSprint,
  type Priority,
  type ProjectDTO,
  type ProjectRow,
  type SprintDTO,
  type SprintRow,
  type SprintStatus,
} from "../db/queries.ts";
import { eventBus } from "../events.ts";

export interface BackupSnapshotV1 {
  version: 1;
  exportedAt: string;
  data: {
    projects: ProjectDTO[];
    epics: EpicDTO[];
    sprints: SprintDTO[];
    issues: IssueDTO[];
    dependencies: Array<{ issueId: string; blockedById: string }>;
    comments: IssueCommentDTO[];
  };
}

export type ImportMode = "MERGE" | "REPLACE_ALL";

export interface ImportSummary {
  ok: true;
  mode: ImportMode;
  projectsImported: number;
  epicsImported: number;
  sprintsImported: number;
  issuesImported: number;
  dependenciesImported: number;
  commentsImported: number;
}

export async function exportJsonBackup(pool: DbPool): Promise<BackupSnapshotV1> {
  const [projectsRes, epicsRes, sprintsRes, issuesRes, depsRes, commentsRes] =
    await Promise.all([
      pool.query<ProjectRow>("SELECT * FROM projects ORDER BY created_at ASC"),
      pool.query<EpicRow>("SELECT * FROM epics ORDER BY created_at ASC"),
      pool.query<SprintRow>("SELECT * FROM sprints ORDER BY created_at ASC"),
      pool.query<IssueRow>(
        'SELECT * FROM issues ORDER BY created_at ASC, "order" ASC',
      ),
      pool.query<{ issue_id: string; blocked_by_id: string }>(
        "SELECT issue_id, blocked_by_id FROM issue_dependencies ORDER BY issue_id, blocked_by_id",
      ),
      pool.query<IssueCommentRow>(
        "SELECT * FROM issue_comments ORDER BY created_at ASC",
      ),
    ]);

  const blockedMap = new Map<string, string[]>();
  const dependencies = depsRes.rows.map((d) => {
    const arr = blockedMap.get(d.issue_id) ?? [];
    arr.push(d.blocked_by_id);
    blockedMap.set(d.issue_id, arr);
    return { issueId: d.issue_id, blockedById: d.blocked_by_id };
  });

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      projects: projectsRes.rows.map(mapProject),
      epics: epicsRes.rows.map(mapEpic),
      sprints: sprintsRes.rows.map(mapSprint),
      issues: issuesRes.rows.map((row) =>
        mapIssue(row, blockedMap.get(row.id) ?? [])
      ),
      dependencies,
      comments: commentsRes.rows.map(mapComment),
    },
  };
}

function normalizeSnapshot(raw: unknown): BackupSnapshotV1 {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid backup JSON: expected an object");
  }
  const obj = raw as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === "object"
    ? obj.data
    : obj) as Record<string, unknown>;

  const projects = Array.isArray(data.projects)
    ? (data.projects as ProjectDTO[])
    : [];
  const epics = Array.isArray(data.epics) ? (data.epics as EpicDTO[]) : [];
  const sprints = Array.isArray(data.sprints)
    ? (data.sprints as SprintDTO[])
    : [];
  const issues = Array.isArray(data.issues) ? (data.issues as IssueDTO[]) : [];
  const comments = Array.isArray(data.comments)
    ? (data.comments as IssueCommentDTO[])
    : [];

  const depsList: Array<{ issueId: string; blockedById: string }> = [];
  if (Array.isArray(data.dependencies)) {
    for (const d of data.dependencies as Array<{
      issueId?: string;
      blockedById?: string;
    }>) {
      if (d?.issueId && d?.blockedById) {
        depsList.push({ issueId: d.issueId, blockedById: d.blockedById });
      }
    }
  }
  for (const issue of issues) {
    if (Array.isArray(issue.blockedByIds)) {
      for (const blockerId of issue.blockedByIds) {
        if (
          !depsList.some((d) =>
            d.issueId === issue.id && d.blockedById === blockerId
          )
        ) {
          depsList.push({ issueId: issue.id, blockedById: blockerId });
        }
      }
    }
  }

  return {
    version: 1,
    exportedAt: typeof obj.exportedAt === "string"
      ? obj.exportedAt
      : new Date().toISOString(),
    data: {
      projects,
      epics,
      sprints,
      issues,
      dependencies: depsList,
      comments,
    },
  };
}

export async function importJsonBackup(
  pool: DbPool,
  payload: string | unknown,
  mode: ImportMode,
): Promise<ImportSummary> {
  const parsed = typeof payload === "string" ? JSON.parse(payload) : payload;
  const snapshot = normalizeSnapshot(parsed);
  const { projects, epics, sprints, issues, dependencies, comments } =
    snapshot.data;

  const summary = await withTransaction(pool, async (client) => {
    if (mode === "REPLACE_ALL") {
      await client.query("TRUNCATE projects CASCADE");
    }

    const projectIdMap = new Map<string, string>();
    for (const p of projects) {
      const normalizedKey = p.key.trim().toUpperCase();
      let targetId = p.id;

      if (mode === "MERGE") {
        const existingByKey = await client.query<{ id: string }>(
          "SELECT id FROM projects WHERE key = $1",
          [normalizedKey],
        );
        if (existingByKey.rowCount && existingByKey.rows[0].id !== p.id) {
          targetId = existingByKey.rows[0].id;
        }
      }

      projectIdMap.set(p.id, targetId);

      await client.query(
        `INSERT INTO projects (id, key, name, description, repo_path, git_remote, issue_seq, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           key = EXCLUDED.key,
           name = EXCLUDED.name,
           description = EXCLUDED.description,
           repo_path = EXCLUDED.repo_path,
           git_remote = EXCLUDED.git_remote,
           issue_seq = GREATEST(projects.issue_seq, EXCLUDED.issue_seq),
           updated_at = EXCLUDED.updated_at`,
        [
          targetId,
          normalizedKey,
          p.name,
          p.description ?? "",
          p.repoPath || null,
          p.gitRemote || null,
          p.issueSeq ?? 0,
          p.createdAt || new Date().toISOString(),
          p.updatedAt || new Date().toISOString(),
        ],
      );
    }

    const epicIdMap = new Map<string, string>();
    for (const e of epics) {
      const projId = projectIdMap.get(e.projectId) ?? e.projectId;
      epicIdMap.set(e.id, e.id);
      await client.query(
        `INSERT INTO epics (id, project_id, title, description, color, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           project_id = EXCLUDED.project_id,
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           color = EXCLUDED.color,
           status = EXCLUDED.status`,
        [
          e.id,
          projId,
          e.title,
          e.description ?? "",
          e.color || "#6366f1",
          (e.status as EpicStatus) || "OPEN",
          e.createdAt || new Date().toISOString(),
        ],
      );
    }

    const sprintIdMap = new Map<string, string>();
    for (const s of sprints) {
      const projId = projectIdMap.get(s.projectId) ?? s.projectId;
      sprintIdMap.set(s.id, s.id);
      await client.query(
        `INSERT INTO sprints (id, project_id, name, goal, status, start_date, end_date, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET
           project_id = EXCLUDED.project_id,
           name = EXCLUDED.name,
           goal = EXCLUDED.goal,
           status = EXCLUDED.status,
           start_date = EXCLUDED.start_date,
           end_date = EXCLUDED.end_date`,
        [
          s.id,
          projId,
          s.name,
          s.goal ?? "",
          (s.status as SprintStatus) || "PLANNED",
          s.startDate || null,
          s.endDate || null,
          s.createdAt || new Date().toISOString(),
        ],
      );
    }

    const issueIdMap = new Map<string, string>();
    for (const issue of issues) {
      const projId = projectIdMap.get(issue.projectId) ?? issue.projectId;
      let targetIssueId = issue.id;

      if (mode === "MERGE") {
        const existingByKey = await client.query<{ id: string }>(
          "SELECT id FROM issues WHERE key = $1",
          [issue.key],
        );
        if (
          existingByKey.rowCount && existingByKey.rows[0].id !== issue.id
        ) {
          targetIssueId = existingByKey.rows[0].id;
        }
      }
      issueIdMap.set(issue.id, targetIssueId);

      await client.query(
        `INSERT INTO issues (
           id, key, project_id, epic_id, sprint_id, title, description,
           acceptance_criteria, target_files, status, priority, "order",
           verification_notes, commit_sha, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (id) DO UPDATE SET
           key = EXCLUDED.key,
           project_id = EXCLUDED.project_id,
           epic_id = EXCLUDED.epic_id,
           sprint_id = EXCLUDED.sprint_id,
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           acceptance_criteria = EXCLUDED.acceptance_criteria,
           target_files = EXCLUDED.target_files,
           status = EXCLUDED.status,
           priority = EXCLUDED.priority,
           "order" = EXCLUDED."order",
           verification_notes = EXCLUDED.verification_notes,
           commit_sha = EXCLUDED.commit_sha,
           updated_at = EXCLUDED.updated_at`,
        [
          targetIssueId,
          issue.key,
          projId,
          issue.epicId ? (epicIdMap.get(issue.epicId) ?? issue.epicId) : null,
          issue.sprintId
            ? (sprintIdMap.get(issue.sprintId) ?? issue.sprintId)
            : null,
          issue.title,
          issue.description ?? "",
          issue.acceptanceCriteria ?? [],
          issue.targetFiles ?? [],
          (issue.status as IssueStatus) || "BACKLOG",
          (issue.priority as Priority) || "P2",
          issue.order ?? 0,
          issue.verificationNotes ?? null,
          issue.commitSha ?? null,
          issue.createdAt || new Date().toISOString(),
          issue.updatedAt || new Date().toISOString(),
        ],
      );
    }

    let depsImported = 0;
    for (const dep of dependencies) {
      const issueId = issueIdMap.get(dep.issueId) ?? dep.issueId;
      const blockedById = issueIdMap.get(dep.blockedById) ?? dep.blockedById;
      if (issueId === blockedById) continue;
      await client.query(
        `INSERT INTO issue_dependencies (issue_id, blocked_by_id)
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [issueId, blockedById],
      );
      depsImported++;
    }

    for (const c of comments) {
      const issueId = issueIdMap.get(c.issueId) ?? c.issueId;
      await client.query(
        `INSERT INTO issue_comments (id, issue_id, author, body, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO UPDATE SET
           author = EXCLUDED.author,
           body = EXCLUDED.body`,
        [
          c.id,
          issueId,
          (c.author as CommentAuthor) || "USER",
          c.body,
          c.createdAt || new Date().toISOString(),
        ],
      );
    }

    return {
      ok: true as const,
      mode,
      projectsImported: projects.length,
      epicsImported: epics.length,
      sprintsImported: sprints.length,
      issuesImported: issues.length,
      dependenciesImported: depsImported,
      commentsImported: comments.length,
    };
  });

  eventBus.broadcast("importBackup", null, null);
  return summary;
}
