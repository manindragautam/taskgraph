import type { DbClient } from "./client.ts";

export type EpicStatus = "OPEN" | "IN_PROGRESS" | "DONE";
export type SprintStatus = "PLANNED" | "ACTIVE" | "COMPLETED";
export type IssueStatus =
  | "BACKLOG"
  | "TODO"
  | "IN_PROGRESS"
  | "IN_REVIEW"
  | "DONE"
  | "BLOCKED";
export type Priority = "P0" | "P1" | "P2" | "P3";
export type CommentAuthor = "USER" | "AGENT";

export interface ProjectRow {
  id: string;
  key: string;
  name: string;
  description: string;
  repo_path: string | null;
  git_remote: string | null;
  issue_seq: number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface EpicRow {
  id: string;
  project_id: string;
  title: string;
  description: string;
  color: string;
  status: EpicStatus;
  created_at: Date | string;
}

export interface SprintRow {
  id: string;
  project_id: string;
  name: string;
  goal: string;
  status: SprintStatus;
  start_date: Date | string | null;
  end_date: Date | string | null;
  created_at: Date | string;
}

export interface IssueRow {
  id: string;
  key: string;
  project_id: string;
  epic_id: string | null;
  sprint_id: string | null;
  title: string;
  description: string;
  acceptance_criteria: string[] | string;
  target_files: string[] | string;
  status: IssueStatus;
  priority: Priority;
  order: number;
  verification_notes: string | null;
  commit_sha: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IssueCommentRow {
  id: string;
  issue_id: string;
  author: CommentAuthor;
  body: string;
  created_at: Date | string;
}

export interface ProjectDTO {
  id: string;
  key: string;
  name: string;
  description: string;
  repoPath: string | null;
  gitRemote: string | null;
  issueSeq: number;
  createdAt: string;
  updatedAt: string;
}

export interface EpicDTO {
  id: string;
  projectId: string;
  title: string;
  description: string;
  color: string;
  status: EpicStatus;
  createdAt: string;
}

export interface SprintDTO {
  id: string;
  projectId: string;
  name: string;
  goal: string;
  status: SprintStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
}

export interface IssueDTO {
  id: string;
  key: string;
  projectId: string;
  epicId: string | null;
  sprintId: string | null;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  targetFiles: string[];
  blockedByIds: string[];
  status: IssueStatus;
  priority: Priority;
  order: number;
  verificationNotes: string | null;
  commitSha: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IssueCommentDTO {
  id: string;
  issueId: string;
  author: CommentAuthor;
  body: string;
  createdAt: string;
}

function toIso(val: Date | string): string {
  return val instanceof Date ? val.toISOString() : new Date(val).toISOString();
}

function toIsoNullable(val: Date | string | null): string | null {
  return val ? toIso(val) : null;
}

function parseJsonStringArray(val: string[] | string | null | undefined): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function mapProject(row: ProjectRow): ProjectDTO {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    description: row.description,
    repoPath: row.repo_path,
    gitRemote: row.git_remote,
    issueSeq: Number(row.issue_seq),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapEpic(row: EpicRow): EpicDTO {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    description: row.description,
    color: row.color,
    status: row.status,
    createdAt: toIso(row.created_at),
  };
}

export function mapSprint(row: SprintRow): SprintDTO {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    goal: row.goal,
    status: row.status,
    startDate: toIsoNullable(row.start_date),
    endDate: toIsoNullable(row.end_date),
    createdAt: toIso(row.created_at),
  };
}

export function mapIssue(row: IssueRow, blockedByIds: string[] = []): IssueDTO {
  return {
    id: row.id,
    key: row.key,
    projectId: row.project_id,
    epicId: row.epic_id,
    sprintId: row.sprint_id,
    title: row.title,
    description: row.description,
    acceptanceCriteria: parseJsonStringArray(row.acceptance_criteria),
    targetFiles: parseJsonStringArray(row.target_files),
    blockedByIds,
    status: row.status,
    priority: row.priority,
    order: Number(row.order),
    verificationNotes: row.verification_notes,
    commitSha: row.commit_sha,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapComment(row: IssueCommentRow): IssueCommentDTO {
  return {
    id: row.id,
    issueId: row.issue_id,
    author: row.author,
    body: row.body,
    createdAt: toIso(row.created_at),
  };
}

export async function attachBlockedByIds(
  db: DbClient,
  rows: IssueRow[],
): Promise<IssueDTO[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const depsRes = await db.query<{ issue_id: string; blocked_by_id: string }>(
    `SELECT issue_id, blocked_by_id
     FROM issue_dependencies
     WHERE issue_id = ANY($1::uuid[])`,
    [ids],
  );
  const byIssue = new Map<string, string[]>();
  for (const dep of depsRes.rows) {
    const list = byIssue.get(dep.issue_id) ?? [];
    list.push(dep.blocked_by_id);
    byIssue.set(dep.issue_id, list);
  }
  return rows.map((r) => mapIssue(r, byIssue.get(r.id) ?? []));
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export async function resolveIssueReferences(
  db: DbClient,
  refs: string[],
): Promise<string[]> {
  if (refs.length === 0) return [];
  const resolved: string[] = [];
  for (const raw of refs) {
    const ref = raw.trim();
    if (!ref) continue;
    if (isUuid(ref)) {
      const check = await db.query<{ id: string }>(
        "SELECT id FROM issues WHERE id = $1",
        [ref],
      );
      if (check.rowCount === 0) {
        throw new Error(`Referenced blocker issue ID not found: ${ref}`);
      }
      resolved.push(check.rows[0].id);
    } else {
      const check = await db.query<{ id: string }>(
        "SELECT id FROM issues WHERE key = $1",
        [ref.toUpperCase()],
      );
      if (check.rowCount === 0) {
        throw new Error(`Referenced blocker issue key not found: ${ref}`);
      }
      resolved.push(check.rows[0].id);
    }
  }
  return Array.from(new Set(resolved));
}

export async function syncIssueDependencies(
  db: DbClient,
  issueId: string,
  blockedByIds: string[],
): Promise<string[]> {
  const unique = Array.from(new Set(blockedByIds)).filter((id) =>
    id !== issueId
  );
  await db.query("DELETE FROM issue_dependencies WHERE issue_id = $1", [
    issueId,
  ]);
  for (const blockerId of unique) {
    await db.query(
      `INSERT INTO issue_dependencies (issue_id, blocked_by_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [issueId, blockerId],
    );
  }
  return unique;
}

export const NEXT_READY_ISSUE_SQL = `
  WITH active_sprint AS (
    SELECT id
    FROM sprints
    WHERE project_id = $1 AND status = 'ACTIVE'
    ORDER BY created_at DESC
    LIMIT 1
  )
  SELECT i.*
  FROM issues i
  LEFT JOIN active_sprint a ON TRUE
  WHERE i.project_id = $1
    AND i.status = 'TODO'
    AND (
      (a.id IS NOT NULL AND (i.sprint_id = a.id OR i.sprint_id IS NULL))
      OR (a.id IS NULL AND i.sprint_id IS NULL)
    )
    AND NOT EXISTS (
      SELECT 1
      FROM issue_dependencies d
      JOIN issues blocker ON blocker.id = d.blocked_by_id
      WHERE d.issue_id = i.id
        AND blocker.status <> 'DONE'
    )
  ORDER BY
    CASE WHEN a.id IS NOT NULL AND i.sprint_id = a.id THEN 0 ELSE 1 END ASC,
    CASE i.priority
      WHEN 'P0' THEN 0
      WHEN 'P1' THEN 1
      WHEN 'P2' THEN 2
      ELSE 3
    END ASC,
    i."order" ASC,
    i.created_at ASC
  LIMIT 1
`;
