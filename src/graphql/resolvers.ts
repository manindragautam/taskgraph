import { withTransaction, type DbPool } from "../db/client.ts";
import {
  attachBlockedByIds,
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
  NEXT_READY_ISSUE_SQL,
  type Priority,
  type ProjectDTO,
  type ProjectRow,
  resolveIssueReferences,
  type SprintDTO,
  type SprintRow,
  type SprintStatus,
  syncIssueDependencies,
} from "../db/queries.ts";
import { exportJsonBackup, type ImportMode, importJsonBackup } from "../backup/json.ts";
import { eventBus } from "../events.ts";

export interface GraphQLContext {
  pool: DbPool;
}

const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{0,15}$/;

function normalizeProjectKey(key: string): string {
  const normalized = key.trim().toUpperCase();
  if (!PROJECT_KEY_RE.test(normalized)) {
    throw new Error(
      `Invalid project key "${key}". Must match ^[A-Z][A-Z0-9_]{0,15}$`,
    );
  }
  return normalized;
}

export function createResolvers(pool: DbPool) {
  return {
    Query: {
      projects: async (): Promise<ProjectDTO[]> => {
        const res = await pool.query<ProjectRow>(
          "SELECT * FROM projects ORDER BY created_at ASC",
        );
        return res.rows.map(mapProject);
      },

      project: async (
        _: unknown,
        args: { id?: string; key?: string; repoPath?: string },
      ): Promise<ProjectDTO | null> => {
        if (args.id) {
          const res = await pool.query<ProjectRow>(
            "SELECT * FROM projects WHERE id = $1",
            [args.id],
          );
          return res.rows[0] ? mapProject(res.rows[0]) : null;
        }
        if (args.key) {
          const res = await pool.query<ProjectRow>(
            "SELECT * FROM projects WHERE key = $1",
            [args.key.trim().toUpperCase()],
          );
          return res.rows[0] ? mapProject(res.rows[0]) : null;
        }
        if (args.repoPath) {
          const res = await pool.query<ProjectRow>(
            "SELECT * FROM projects WHERE repo_path = $1",
            [args.repoPath],
          );
          return res.rows[0] ? mapProject(res.rows[0]) : null;
        }
        throw new Error("project query requires one of: id, key, or repoPath");
      },

      epics: async (
        _: unknown,
        args: { projectId: string },
      ): Promise<EpicDTO[]> => {
        const res = await pool.query<EpicRow>(
          "SELECT * FROM epics WHERE project_id = $1 ORDER BY created_at ASC",
          [args.projectId],
        );
        return res.rows.map(mapEpic);
      },

      sprints: async (
        _: unknown,
        args: { projectId: string },
      ): Promise<SprintDTO[]> => {
        const res = await pool.query<SprintRow>(
          "SELECT * FROM sprints WHERE project_id = $1 ORDER BY created_at ASC",
          [args.projectId],
        );
        return res.rows.map(mapSprint);
      },

      activeSprint: async (
        _: unknown,
        args: { projectId: string },
      ): Promise<SprintDTO | null> => {
        const res = await pool.query<SprintRow>(
          `SELECT * FROM sprints
           WHERE project_id = $1 AND status = 'ACTIVE'
           ORDER BY created_at DESC
           LIMIT 1`,
          [args.projectId],
        );
        return res.rows[0] ? mapSprint(res.rows[0]) : null;
      },

      issues: async (
        _: unknown,
        args: {
          projectId: string;
          sprintId?: string | null;
          epicId?: string | null;
          status?: IssueStatus | null;
        },
      ): Promise<IssueDTO[]> => {
        const conditions: string[] = ["project_id = $1"];
        const params: unknown[] = [args.projectId];

        if (args.sprintId !== undefined) {
          if (args.sprintId === null) {
            conditions.push("sprint_id IS NULL");
          } else {
            params.push(args.sprintId);
            conditions.push(`sprint_id = $${params.length}`);
          }
        }
        if (args.epicId !== undefined) {
          if (args.epicId === null) {
            conditions.push("epic_id IS NULL");
          } else {
            params.push(args.epicId);
            conditions.push(`epic_id = $${params.length}`);
          }
        }
        if (args.status !== undefined && args.status !== null) {
          params.push(args.status);
          conditions.push(`status = $${params.length}`);
        }

        const res = await pool.query<IssueRow>(
          `SELECT * FROM issues
           WHERE ${conditions.join(" AND ")}
           ORDER BY "order" ASC, created_at ASC`,
          params,
        );
        return await attachBlockedByIds(pool, res.rows);
      },

      issue: async (
        _: unknown,
        args: { id?: string; key?: string },
      ): Promise<IssueDTO | null> => {
        let res;
        if (args.id) {
          res = await pool.query<IssueRow>(
            "SELECT * FROM issues WHERE id = $1",
            [args.id],
          );
        } else if (args.key) {
          res = await pool.query<IssueRow>(
            "SELECT * FROM issues WHERE key = $1",
            [args.key.trim().toUpperCase()],
          );
        } else {
          throw new Error("issue query requires id or key");
        }
        if (res.rows.length === 0) return null;
        const [mapped] = await attachBlockedByIds(pool, res.rows);
        return mapped;
      },

      nextReadyIssue: async (
        _: unknown,
        args: { projectId: string },
      ): Promise<IssueDTO | null> => {
        const res = await pool.query<IssueRow>(NEXT_READY_ISSUE_SQL, [
          args.projectId,
        ]);
        if (res.rows.length === 0) return null;
        const [mapped] = await attachBlockedByIds(pool, res.rows);
        return mapped;
      },

      exportBackup: async (): Promise<string> => {
        const snapshot = await exportJsonBackup(pool);
        return JSON.stringify(snapshot, null, 2);
      },
    },

    Mutation: {
      createProject: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            key: string;
            name: string;
            description?: string | null;
            repoPath?: string | null;
            gitRemote?: string | null;
          };
        },
      ): Promise<ProjectDTO> => {
        const key = normalizeProjectKey(input.key);
        const res = await pool.query<ProjectRow>(
          `INSERT INTO projects (key, name, description, repo_path, git_remote)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [
            key,
            input.name.trim(),
            input.description ?? "",
            input.repoPath?.trim() || null,
            input.gitRemote?.trim() || null,
          ],
        );
        const proj = mapProject(res.rows[0]);
        eventBus.broadcast("createProject", proj.id, proj.id);
        return proj;
      },

      updateProject: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            id: string;
            key?: string | null;
            name?: string | null;
            description?: string | null;
            repoPath?: string | null;
            gitRemote?: string | null;
          };
        },
      ): Promise<ProjectDTO> => {
        const sets: string[] = [];
        const params: unknown[] = [];

        if (input.key !== undefined && input.key !== null) {
          params.push(normalizeProjectKey(input.key));
          sets.push(`key = $${params.length}`);
        }
        if (input.name !== undefined && input.name !== null) {
          params.push(input.name.trim());
          sets.push(`name = $${params.length}`);
        }
        if (input.description !== undefined && input.description !== null) {
          params.push(input.description);
          sets.push(`description = $${params.length}`);
        }
        if (input.repoPath !== undefined) {
          params.push(input.repoPath?.trim() || null);
          sets.push(`repo_path = $${params.length}`);
        }
        if (input.gitRemote !== undefined) {
          params.push(input.gitRemote?.trim() || null);
          sets.push(`git_remote = $${params.length}`);
        }

        sets.push("updated_at = NOW()");
        params.push(input.id);

        const res = await pool.query<ProjectRow>(
          `UPDATE projects SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
          params,
        );
        if (res.rowCount === 0) {
          throw new Error(`Project not found: ${input.id}`);
        }
        const proj = mapProject(res.rows[0]);
        eventBus.broadcast("updateProject", proj.id, proj.id);
        return proj;
      },

      deleteProject: async (
        _: unknown,
        { id }: { id: string },
      ): Promise<boolean> => {
        const res = await pool.query<{ id: string }>(
          "DELETE FROM projects WHERE id = $1 RETURNING id",
          [id],
        );
        if (res.rowCount > 0) {
          eventBus.broadcast("deleteProject", id, id);
          return true;
        }
        return false;
      },

      createEpic: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            projectId: string;
            title: string;
            description?: string | null;
            color?: string | null;
            status?: EpicStatus | null;
          };
        },
      ): Promise<EpicDTO> => {
        const res = await pool.query<EpicRow>(
          `INSERT INTO epics (project_id, title, description, color, status)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [
            input.projectId,
            input.title.trim(),
            input.description ?? "",
            input.color || "#6366f1",
            input.status ?? "OPEN",
          ],
        );
        const epic = mapEpic(res.rows[0]);
        eventBus.broadcast("createEpic", epic.projectId, epic.id);
        return epic;
      },

      updateEpic: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            id: string;
            title?: string | null;
            description?: string | null;
            color?: string | null;
            status?: EpicStatus | null;
          };
        },
      ): Promise<EpicDTO> => {
        const sets: string[] = [];
        const params: unknown[] = [];

        if (input.title !== undefined && input.title !== null) {
          params.push(input.title.trim());
          sets.push(`title = $${params.length}`);
        }
        if (input.description !== undefined && input.description !== null) {
          params.push(input.description);
          sets.push(`description = $${params.length}`);
        }
        if (input.color !== undefined && input.color !== null) {
          params.push(input.color);
          sets.push(`color = $${params.length}`);
        }
        if (input.status !== undefined && input.status !== null) {
          params.push(input.status);
          sets.push(`status = $${params.length}`);
        }
        if (sets.length === 0) {
          const cur = await pool.query<EpicRow>(
            "SELECT * FROM epics WHERE id = $1",
            [input.id],
          );
          if (cur.rowCount === 0) throw new Error(`Epic not found: ${input.id}`);
          return mapEpic(cur.rows[0]);
        }

        params.push(input.id);
        const res = await pool.query<EpicRow>(
          `UPDATE epics SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
          params,
        );
        if (res.rowCount === 0) throw new Error(`Epic not found: ${input.id}`);
        const epic = mapEpic(res.rows[0]);
        eventBus.broadcast("updateEpic", epic.projectId, epic.id);
        return epic;
      },

      deleteEpic: async (
        _: unknown,
        { id }: { id: string },
      ): Promise<boolean> => {
        const res = await pool.query<{ project_id: string }>(
          "DELETE FROM epics WHERE id = $1 RETURNING project_id",
          [id],
        );
        if (res.rowCount > 0) {
          eventBus.broadcast("deleteEpic", res.rows[0].project_id, id);
          return true;
        }
        return false;
      },

      createSprint: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            projectId: string;
            name: string;
            goal?: string | null;
            status?: SprintStatus | null;
            startDate?: string | null;
            endDate?: string | null;
          };
        },
      ): Promise<SprintDTO> => {
        const sprint = await withTransaction(pool, async (tx) => {
          const status = input.status ?? "PLANNED";
          if (status === "ACTIVE") {
            await tx.query(
              "UPDATE sprints SET status = 'COMPLETED', end_date = COALESCE(end_date, NOW()) WHERE project_id = $1 AND status = 'ACTIVE'",
              [input.projectId],
            );
          }
          const res = await tx.query<SprintRow>(
            `INSERT INTO sprints (project_id, name, goal, status, start_date, end_date)
             VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING *`,
            [
              input.projectId,
              input.name.trim(),
              input.goal ?? "",
              status,
              input.startDate || (status === "ACTIVE" ? new Date().toISOString() : null),
              input.endDate || null,
            ],
          );
          return mapSprint(res.rows[0]);
        });
        eventBus.broadcast("createSprint", sprint.projectId, sprint.id);
        return sprint;
      },

      updateSprint: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            id: string;
            name?: string | null;
            goal?: string | null;
            status?: SprintStatus | null;
            startDate?: string | null;
            endDate?: string | null;
          };
        },
      ): Promise<SprintDTO> => {
        const sets: string[] = [];
        const params: unknown[] = [];

        if (input.name !== undefined && input.name !== null) {
          params.push(input.name.trim());
          sets.push(`name = $${params.length}`);
        }
        if (input.goal !== undefined && input.goal !== null) {
          params.push(input.goal);
          sets.push(`goal = $${params.length}`);
        }
        if (input.status !== undefined && input.status !== null) {
          params.push(input.status);
          sets.push(`status = $${params.length}`);
        }
        if (input.startDate !== undefined) {
          params.push(input.startDate || null);
          sets.push(`start_date = $${params.length}`);
        }
        if (input.endDate !== undefined) {
          params.push(input.endDate || null);
          sets.push(`end_date = $${params.length}`);
        }
        if (sets.length === 0) {
          const cur = await pool.query<SprintRow>(
            "SELECT * FROM sprints WHERE id = $1",
            [input.id],
          );
          if (cur.rowCount === 0) {
            throw new Error(`Sprint not found: ${input.id}`);
          }
          return mapSprint(cur.rows[0]);
        }

        params.push(input.id);
        const res = await pool.query<SprintRow>(
          `UPDATE sprints SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
          params,
        );
        if (res.rowCount === 0) throw new Error(`Sprint not found: ${input.id}`);
        const sprint = mapSprint(res.rows[0]);
        eventBus.broadcast("updateSprint", sprint.projectId, sprint.id);
        return sprint;
      },

      deleteSprint: async (
        _: unknown,
        { id }: { id: string },
      ): Promise<boolean> => {
        const res = await pool.query<{ project_id: string }>(
          "DELETE FROM sprints WHERE id = $1 RETURNING project_id",
          [id],
        );
        if (res.rowCount > 0) {
          eventBus.broadcast("deleteSprint", res.rows[0].project_id, id);
          return true;
        }
        return false;
      },

      startSprint: async (
        _: unknown,
        { id }: { id: string },
      ): Promise<SprintDTO> => {
        const sprint = await withTransaction(pool, async (tx) => {
          const cur = await tx.query<SprintRow>(
            "SELECT * FROM sprints WHERE id = $1 FOR UPDATE",
            [id],
          );
          if (cur.rowCount === 0) throw new Error(`Sprint not found: ${id}`);
          const projectId = cur.rows[0].project_id;

          await tx.query(
            `UPDATE sprints
             SET status = 'COMPLETED', end_date = COALESCE(end_date, NOW())
             WHERE project_id = $1 AND status = 'ACTIVE' AND id <> $2`,
            [projectId, id],
          );

          const updated = await tx.query<SprintRow>(
            `UPDATE sprints
             SET status = 'ACTIVE', start_date = COALESCE(start_date, NOW())
             WHERE id = $1
             RETURNING *`,
            [id],
          );
          return mapSprint(updated.rows[0]);
        });
        eventBus.broadcast("startSprint", sprint.projectId, sprint.id);
        return sprint;
      },

      completeSprint: async (
        _: unknown,
        { id }: { id: string },
      ): Promise<SprintDTO> => {
        const res = await pool.query<SprintRow>(
          `UPDATE sprints
           SET status = 'COMPLETED', end_date = COALESCE(end_date, NOW())
           WHERE id = $1
           RETURNING *`,
          [id],
        );
        if (res.rowCount === 0) throw new Error(`Sprint not found: ${id}`);
        const sprint = mapSprint(res.rows[0]);
        eventBus.broadcast("completeSprint", sprint.projectId, sprint.id);
        return sprint;
      },

      createIssue: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            projectId: string;
            epicId?: string | null;
            sprintId?: string | null;
            title: string;
            description?: string | null;
            acceptanceCriteria?: string[] | null;
            targetFiles?: string[] | null;
            blockedByIds?: string[] | null;
            status?: IssueStatus | null;
            priority?: Priority | null;
            order?: number | null;
          };
        },
      ): Promise<IssueDTO> => {
        const issue = await withTransaction(pool, async (tx) => {
          const projRes = await tx.query<ProjectRow>(
            "SELECT * FROM projects WHERE id = $1 FOR UPDATE",
            [input.projectId],
          );
          if (projRes.rowCount === 0) {
            throw new Error(`Project not found: ${input.projectId}`);
          }
          const proj = projRes.rows[0];
          const nextSeq = Number(proj.issue_seq) + 1;
          const issueKey = `${proj.key}-${nextSeq}`;

          await tx.query(
            "UPDATE projects SET issue_seq = $1, updated_at = NOW() WHERE id = $2",
            [nextSeq, proj.id],
          );

          let orderVal = input.order;
          if (orderVal === undefined || orderVal === null) {
            const maxRes = await tx.query<{ max_order: number | null }>(
              'SELECT MAX("order") AS max_order FROM issues WHERE project_id = $1',
              [proj.id],
            );
            orderVal = (Number(maxRes.rows[0]?.max_order ?? 0)) + 1000;
          }

          const defaultStatus: IssueStatus = input.status ??
            (input.sprintId ? "TODO" : "BACKLOG");

          const inserted = await tx.query<IssueRow>(
            `INSERT INTO issues (
               key, project_id, epic_id, sprint_id, title, description,
               acceptance_criteria, target_files, status, priority, "order"
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)
             RETURNING *`,
            [
              issueKey,
              proj.id,
              input.epicId || null,
              input.sprintId || null,
              input.title.trim(),
              input.description ?? "",
              input.acceptanceCriteria ?? [],
              input.targetFiles ?? [],
              defaultStatus,
              input.priority ?? "P2",
              orderVal,
            ],
          );

          const row = inserted.rows[0];
          const resolvedBlockers = await resolveIssueReferences(
            tx,
            input.blockedByIds ?? [],
          );
          const synced = await syncIssueDependencies(tx, row.id, resolvedBlockers);
          return mapIssue(row, synced);
        });

        eventBus.broadcast("createIssue", issue.projectId, issue.id);
        return issue;
      },

      updateIssue: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            id: string;
            epicId?: string | null;
            sprintId?: string | null;
            title?: string | null;
            description?: string | null;
            acceptanceCriteria?: string[] | null;
            targetFiles?: string[] | null;
            blockedByIds?: string[] | null;
            status?: IssueStatus | null;
            priority?: Priority | null;
            order?: number | null;
            verificationNotes?: string | null;
            commitSha?: string | null;
          };
        },
      ): Promise<IssueDTO> => {
        const issue = await withTransaction(pool, async (tx) => {
          const sets: string[] = [];
          const params: unknown[] = [];

          if ("epicId" in input && input.epicId !== undefined) {
            params.push(input.epicId || null);
            sets.push(`epic_id = $${params.length}`);
          }
          if ("sprintId" in input && input.sprintId !== undefined) {
            params.push(input.sprintId || null);
            sets.push(`sprint_id = $${params.length}`);
          }
          if (input.title !== undefined && input.title !== null) {
            params.push(input.title.trim());
            sets.push(`title = $${params.length}`);
          }
          if (input.description !== undefined && input.description !== null) {
            params.push(input.description);
            sets.push(`description = $${params.length}`);
          }
          if (
            input.acceptanceCriteria !== undefined &&
            input.acceptanceCriteria !== null
          ) {
            params.push(input.acceptanceCriteria);
            sets.push(`acceptance_criteria = $${params.length}::jsonb`);
          }
          if (input.targetFiles !== undefined && input.targetFiles !== null) {
            params.push(input.targetFiles);
            sets.push(`target_files = $${params.length}::jsonb`);
          }
          if (input.status !== undefined && input.status !== null) {
            params.push(input.status);
            sets.push(`status = $${params.length}`);
          }
          if (input.priority !== undefined && input.priority !== null) {
            params.push(input.priority);
            sets.push(`priority = $${params.length}`);
          }
          if (input.order !== undefined && input.order !== null) {
            params.push(input.order);
            sets.push(`"order" = $${params.length}`);
          }
          if ("verificationNotes" in input && input.verificationNotes !== undefined) {
            params.push(input.verificationNotes);
            sets.push(`verification_notes = $${params.length}`);
          }
          if ("commitSha" in input && input.commitSha !== undefined) {
            params.push(input.commitSha);
            sets.push(`commit_sha = $${params.length}`);
          }

          sets.push("updated_at = NOW()");
          params.push(input.id);

          const res = await tx.query<IssueRow>(
            `UPDATE issues SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
            params,
          );
          if (res.rowCount === 0) {
            throw new Error(`Issue not found: ${input.id}`);
          }

          if (input.blockedByIds !== undefined && input.blockedByIds !== null) {
            const resolved = await resolveIssueReferences(tx, input.blockedByIds);
            await syncIssueDependencies(tx, input.id, resolved);
          }

          const [mapped] = await attachBlockedByIds(tx, res.rows);
          return mapped;
        });

        eventBus.broadcast("updateIssue", issue.projectId, issue.id);
        return issue;
      },

      deleteIssue: async (
        _: unknown,
        { id }: { id: string },
      ): Promise<boolean> => {
        const res = await pool.query<{ project_id: string }>(
          "DELETE FROM issues WHERE id = $1 RETURNING project_id",
          [id],
        );
        if (res.rowCount > 0) {
          eventBus.broadcast("deleteIssue", res.rows[0].project_id, id);
          return true;
        }
        return false;
      },

      moveIssue: async (
        _: unknown,
        args: {
          id: string;
          status?: IssueStatus | null;
          sprintId?: string | null;
          order?: number | null;
        },
      ): Promise<IssueDTO> => {
        const sets: string[] = [];
        const params: unknown[] = [];

        if (args.status !== undefined && args.status !== null) {
          params.push(args.status);
          sets.push(`status = $${params.length}`);
        }
        if ("sprintId" in args && args.sprintId !== undefined) {
          params.push(args.sprintId || null);
          sets.push(`sprint_id = $${params.length}`);
        }
        if (args.order !== undefined && args.order !== null) {
          params.push(args.order);
          sets.push(`"order" = $${params.length}`);
        }

        sets.push("updated_at = NOW()");
        params.push(args.id);

        const res = await pool.query<IssueRow>(
          `UPDATE issues SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
          params,
        );
        if (res.rowCount === 0) throw new Error(`Issue not found: ${args.id}`);
        const [mapped] = await attachBlockedByIds(pool, res.rows);
        eventBus.broadcast("moveIssue", mapped.projectId, mapped.id);
        return mapped;
      },

      addIssueComment: async (
        _: unknown,
        args: { issueId: string; author: CommentAuthor; body: string },
      ): Promise<IssueCommentDTO> => {
        const issueCheck = await pool.query<{ project_id: string }>(
          "SELECT project_id FROM issues WHERE id = $1",
          [args.issueId],
        );
        if (issueCheck.rowCount === 0) {
          throw new Error(`Issue not found: ${args.issueId}`);
        }
        const res = await pool.query<IssueCommentRow>(
          `INSERT INTO issue_comments (issue_id, author, body)
           VALUES ($1, $2, $3)
           RETURNING *`,
          [args.issueId, args.author, args.body],
        );
        const comment = mapComment(res.rows[0]);
        eventBus.broadcast(
          "addIssueComment",
          issueCheck.rows[0].project_id,
          args.issueId,
        );
        return comment;
      },

      planProject: async (
        _: unknown,
        {
          input,
        }: {
          input: {
            key: string;
            name: string;
            description?: string | null;
            repoPath?: string | null;
            gitRemote?: string | null;
            epics?: Array<{
              ref?: string | null;
              title: string;
              description?: string | null;
              color?: string | null;
              status?: EpicStatus | null;
            }> | null;
            sprint?: {
              name: string;
              goal?: string | null;
              status?: SprintStatus | null;
              startDate?: string | null;
              endDate?: string | null;
            } | null;
            issues?: Array<{
              ref?: string | null;
              epicRef?: string | null;
              epicTitle?: string | null;
              epicId?: string | null;
              title: string;
              description?: string | null;
              acceptanceCriteria?: string[] | null;
              targetFiles?: string[] | null;
              blockedByRefs?: string[] | null;
              blockedByIds?: string[] | null;
              status?: IssueStatus | null;
              priority?: Priority | null;
              order?: number | null;
              assignToSprint?: boolean | null;
            }> | null;
          };
        },
      ) => {
        const result = await withTransaction(pool, async (tx) => {
          const normalizedKey = normalizeProjectKey(input.key);
          const repoPath = input.repoPath?.trim() || null;

          // Match project by key or repoPath
          let existingProj = await tx.query<ProjectRow>(
            "SELECT * FROM projects WHERE key = $1 FOR UPDATE",
            [normalizedKey],
          );
          if (existingProj.rowCount === 0 && repoPath) {
            existingProj = await tx.query<ProjectRow>(
              "SELECT * FROM projects WHERE repo_path = $1 FOR UPDATE",
              [repoPath],
            );
          }

          let projectRow: ProjectRow;
          if (existingProj.rowCount > 0) {
            const updated = await tx.query<ProjectRow>(
              `UPDATE projects
               SET key = $1,
                   name = $2,
                   description = COALESCE($3, description),
                   repo_path = COALESCE($4, repo_path),
                   git_remote = COALESCE($5, git_remote),
                   updated_at = NOW()
               WHERE id = $6
               RETURNING *`,
              [
                normalizedKey,
                input.name.trim(),
                input.description ?? null,
                repoPath,
                input.gitRemote?.trim() || null,
                existingProj.rows[0].id,
              ],
            );
            projectRow = updated.rows[0];
          } else {
            const inserted = await tx.query<ProjectRow>(
              `INSERT INTO projects (key, name, description, repo_path, git_remote)
               VALUES ($1, $2, $3, $4, $5)
               RETURNING *`,
              [
                normalizedKey,
                input.name.trim(),
                input.description ?? "",
                repoPath,
                input.gitRemote?.trim() || null,
              ],
            );
            projectRow = inserted.rows[0];
          }

          // Upsert / create Epics
          const epicByRef = new Map<string, string>();
          const epicByTitle = new Map<string, string>();
          const createdEpics: EpicDTO[] = [];

          // Preload existing project epics by title
          const existingEpicsRes = await tx.query<EpicRow>(
            "SELECT * FROM epics WHERE project_id = $1",
            [projectRow.id],
          );
          for (const e of existingEpicsRes.rows) {
            epicByTitle.set(e.title.trim().toLowerCase(), e.id);
          }

          for (const epicInput of input.epics ?? []) {
            const title = epicInput.title.trim();
            const existingId = epicByTitle.get(title.toLowerCase());
            let row: EpicRow;
            if (existingId) {
              const upd = await tx.query<EpicRow>(
                `UPDATE epics
                 SET description = COALESCE($1, description),
                     color = COALESCE($2, color),
                     status = COALESCE($3, status)
                 WHERE id = $4
                 RETURNING *`,
                [
                  epicInput.description ?? null,
                  epicInput.color ?? null,
                  epicInput.status ?? null,
                  existingId,
                ],
              );
              row = upd.rows[0];
            } else {
              const ins = await tx.query<EpicRow>(
                `INSERT INTO epics (project_id, title, description, color, status)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING *`,
                [
                  projectRow.id,
                  title,
                  epicInput.description ?? "",
                  epicInput.color || "#6366f1",
                  epicInput.status ?? "OPEN",
                ],
              );
              row = ins.rows[0];
            }
            const dto = mapEpic(row);
            createdEpics.push(dto);
            epicByTitle.set(title.toLowerCase(), dto.id);
            if (epicInput.ref) {
              epicByRef.set(epicInput.ref, dto.id);
            }
          }

          // Optional Sprint
          let sprintDto: SprintDTO | null = null;
          if (input.sprint) {
            const sprintStatus: SprintStatus = input.sprint.status ?? "ACTIVE";
            if (sprintStatus === "ACTIVE") {
              await tx.query(
                `UPDATE sprints
                 SET status = 'COMPLETED', end_date = COALESCE(end_date, NOW())
                 WHERE project_id = $1 AND status = 'ACTIVE' AND name <> $2`,
                [projectRow.id, input.sprint.name.trim()],
              );
            }

            const existingSprint = await tx.query<SprintRow>(
              "SELECT * FROM sprints WHERE project_id = $1 AND name = $2",
              [projectRow.id, input.sprint.name.trim()],
            );
            let sRow: SprintRow;
            if (existingSprint.rowCount > 0) {
              const upd = await tx.query<SprintRow>(
                `UPDATE sprints
                 SET goal = COALESCE($1, goal),
                     status = $2,
                     start_date = COALESCE($3, start_date),
                     end_date = COALESCE($4, end_date)
                 WHERE id = $5
                 RETURNING *`,
                [
                  input.sprint.goal ?? null,
                  sprintStatus,
                  input.sprint.startDate ??
                    (sprintStatus === "ACTIVE" ? new Date().toISOString() : null),
                  input.sprint.endDate ?? null,
                  existingSprint.rows[0].id,
                ],
              );
              sRow = upd.rows[0];
            } else {
              const ins = await tx.query<SprintRow>(
                `INSERT INTO sprints (project_id, name, goal, status, start_date, end_date)
                 VALUES ($1, $2, $3, $4, $5, $6)
                 RETURNING *`,
                [
                  projectRow.id,
                  input.sprint.name.trim(),
                  input.sprint.goal ?? "",
                  sprintStatus,
                  input.sprint.startDate ??
                    (sprintStatus === "ACTIVE" ? new Date().toISOString() : null),
                  input.sprint.endDate ?? null,
                ],
              );
              sRow = ins.rows[0];
            }
            sprintDto = mapSprint(sRow);
          }

          // Create ordered Issues
          let seq = Number(projectRow.issue_seq);
          const issueRefToId = new Map<string, string>();
          const pendingIssues: Array<{
            row: IssueRow;
            blockedByRefs: string[];
            blockedByIds: string[];
          }> = [];

          const issueInputs = input.issues ?? [];
          for (let idx = 0; idx < issueInputs.length; idx++) {
            const item = issueInputs[idx];
            seq += 1;
            const issueKey = `${projectRow.key}-${seq}`;

            let epicId: string | null = item.epicId || null;
            if (!epicId && item.epicRef) {
              epicId = epicByRef.get(item.epicRef) ?? null;
            }
            if (!epicId && item.epicTitle) {
              epicId = epicByTitle.get(item.epicTitle.trim().toLowerCase()) ??
                null;
            }

            const assignSprint = item.assignToSprint ?? (sprintDto !== null);
            const sprintId = assignSprint && sprintDto ? sprintDto.id : null;
            const status: IssueStatus = item.status ??
              (sprintId ? "TODO" : "BACKLOG");
            const orderVal = item.order ?? (idx + 1) * 1000;

            const ins = await tx.query<IssueRow>(
              `INSERT INTO issues (
                 key, project_id, epic_id, sprint_id, title, description,
                 acceptance_criteria, target_files, status, priority, "order"
               )
               VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11)
               RETURNING *`,
              [
                issueKey,
                projectRow.id,
                epicId,
                sprintId,
                item.title.trim(),
                item.description ?? "",
                item.acceptanceCriteria ?? [],
                item.targetFiles ?? [],
                status,
                item.priority ?? "P2",
                orderVal,
              ],
            );

            const row = ins.rows[0];
            if (item.ref) {
              issueRefToId.set(item.ref, row.id);
            }
            issueRefToId.set(row.key, row.id);

            pendingIssues.push({
              row,
              blockedByRefs: item.blockedByRefs ?? [],
              blockedByIds: item.blockedByIds ?? [],
            });
          }

          if (seq !== Number(projectRow.issue_seq)) {
            const updProj = await tx.query<ProjectRow>(
              "UPDATE projects SET issue_seq = $1, updated_at = NOW() WHERE id = $2 RETURNING *",
              [seq, projectRow.id],
            );
            projectRow = updProj.rows[0];
          }

          // Resolve dependencies across batch and existing issues
          const createdIssues: IssueDTO[] = [];
          for (const pending of pendingIssues) {
            const blockerIds: string[] = [];
            const externalRefs: string[] = [];

            for (const ref of pending.blockedByRefs) {
              const localId = issueRefToId.get(ref) ??
                issueRefToId.get(ref.toUpperCase());
              if (localId) {
                blockerIds.push(localId);
              } else {
                externalRefs.push(ref);
              }
            }

            for (const rawId of pending.blockedByIds) {
              const localId = issueRefToId.get(rawId) ??
                issueRefToId.get(rawId.toUpperCase());
              if (localId) {
                blockerIds.push(localId);
              } else {
                externalRefs.push(rawId);
              }
            }

            if (externalRefs.length > 0) {
              const resolvedExternal = await resolveIssueReferences(
                tx,
                externalRefs,
              );
              blockerIds.push(...resolvedExternal);
            }

            const synced = await syncIssueDependencies(
              tx,
              pending.row.id,
              blockerIds,
            );
            createdIssues.push(mapIssue(pending.row, synced));
          }

          return {
            project: mapProject(projectRow),
            epics: createdEpics,
            sprint: sprintDto,
            issues: createdIssues,
          };
        });

        eventBus.broadcast("planProject", result.project.id, result.project.id);
        return result;
      },

      claimNextIssue: async (
        _: unknown,
        { projectId }: { projectId: string },
      ): Promise<IssueDTO | null> => {
        const claimed = await withTransaction(pool, async (tx) => {
          const readyRes = await tx.query<IssueRow>(
            `${NEXT_READY_ISSUE_SQL} FOR UPDATE OF i SKIP LOCKED`,
            [projectId],
          );
          if (readyRes.rowCount === 0) return null;

          const target = readyRes.rows[0];
          const upd = await tx.query<IssueRow>(
            `UPDATE issues
             SET status = 'IN_PROGRESS', updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [target.id],
          );
          const [mapped] = await attachBlockedByIds(tx, upd.rows);
          return mapped;
        });

        if (claimed) {
          eventBus.broadcast("claimNextIssue", claimed.projectId, claimed.id);
        }
        return claimed;
      },

      completeIssue: async (
        _: unknown,
        args: {
          id: string;
          verificationNotes?: string | null;
          commitSha?: string | null;
        },
      ): Promise<IssueDTO> => {
        const res = await pool.query<IssueRow>(
          `UPDATE issues
           SET status = 'DONE',
               verification_notes = COALESCE($2, verification_notes),
               commit_sha = COALESCE($3, commit_sha),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [args.id, args.verificationNotes ?? null, args.commitSha ?? null],
        );
        if (res.rowCount === 0) throw new Error(`Issue not found: ${args.id}`);
        const [mapped] = await attachBlockedByIds(pool, res.rows);
        eventBus.broadcast("completeIssue", mapped.projectId, mapped.id);
        return mapped;
      },

      importBackup: async (
        _: unknown,
        args: { json: string; mode: ImportMode },
      ) => {
        return await importJsonBackup(pool, args.json, args.mode);
      },
    },

    Project: {
      epics: async (project: ProjectDTO): Promise<EpicDTO[]> => {
        const res = await pool.query<EpicRow>(
          "SELECT * FROM epics WHERE project_id = $1 ORDER BY created_at ASC",
          [project.id],
        );
        return res.rows.map(mapEpic);
      },
      sprints: async (project: ProjectDTO): Promise<SprintDTO[]> => {
        const res = await pool.query<SprintRow>(
          "SELECT * FROM sprints WHERE project_id = $1 ORDER BY created_at ASC",
          [project.id],
        );
        return res.rows.map(mapSprint);
      },
      activeSprint: async (project: ProjectDTO): Promise<SprintDTO | null> => {
        const res = await pool.query<SprintRow>(
          `SELECT * FROM sprints
           WHERE project_id = $1 AND status = 'ACTIVE'
           ORDER BY created_at DESC LIMIT 1`,
          [project.id],
        );
        return res.rows[0] ? mapSprint(res.rows[0]) : null;
      },
      issues: async (
        project: ProjectDTO,
        args: {
          sprintId?: string | null;
          epicId?: string | null;
          status?: IssueStatus | null;
        },
      ): Promise<IssueDTO[]> => {
        const conditions: string[] = ["project_id = $1"];
        const params: unknown[] = [project.id];
        if (args.sprintId !== undefined) {
          if (args.sprintId === null) conditions.push("sprint_id IS NULL");
          else {
            params.push(args.sprintId);
            conditions.push(`sprint_id = $${params.length}`);
          }
        }
        if (args.epicId !== undefined) {
          if (args.epicId === null) conditions.push("epic_id IS NULL");
          else {
            params.push(args.epicId);
            conditions.push(`epic_id = $${params.length}`);
          }
        }
        if (args.status !== undefined && args.status !== null) {
          params.push(args.status);
          conditions.push(`status = $${params.length}`);
        }
        const res = await pool.query<IssueRow>(
          `SELECT * FROM issues WHERE ${conditions.join(" AND ")} ORDER BY "order" ASC, created_at ASC`,
          params,
        );
        return await attachBlockedByIds(pool, res.rows);
      },
    },

    Epic: {
      issues: async (epic: EpicDTO): Promise<IssueDTO[]> => {
        const res = await pool.query<IssueRow>(
          'SELECT * FROM issues WHERE epic_id = $1 ORDER BY "order" ASC, created_at ASC',
          [epic.id],
        );
        return await attachBlockedByIds(pool, res.rows);
      },
      doneCount: async (epic: EpicDTO): Promise<number> => {
        const res = await pool.query<{ cnt: string | number }>(
          "SELECT COUNT(*)::int AS cnt FROM issues WHERE epic_id = $1 AND status = 'DONE'",
          [epic.id],
        );
        return Number(res.rows[0]?.cnt ?? 0);
      },
      totalCount: async (epic: EpicDTO): Promise<number> => {
        const res = await pool.query<{ cnt: string | number }>(
          "SELECT COUNT(*)::int AS cnt FROM issues WHERE epic_id = $1",
          [epic.id],
        );
        return Number(res.rows[0]?.cnt ?? 0);
      },
    },

    Sprint: {
      issues: async (sprint: SprintDTO): Promise<IssueDTO[]> => {
        const res = await pool.query<IssueRow>(
          'SELECT * FROM issues WHERE sprint_id = $1 ORDER BY "order" ASC, created_at ASC',
          [sprint.id],
        );
        return await attachBlockedByIds(pool, res.rows);
      },
    },

    Issue: {
      epic: async (issue: IssueDTO): Promise<EpicDTO | null> => {
        if (!issue.epicId) return null;
        const res = await pool.query<EpicRow>(
          "SELECT * FROM epics WHERE id = $1",
          [issue.epicId],
        );
        return res.rows[0] ? mapEpic(res.rows[0]) : null;
      },
      sprint: async (issue: IssueDTO): Promise<SprintDTO | null> => {
        if (!issue.sprintId) return null;
        const res = await pool.query<SprintRow>(
          "SELECT * FROM sprints WHERE id = $1",
          [issue.sprintId],
        );
        return res.rows[0] ? mapSprint(res.rows[0]) : null;
      },
      blockedBy: async (issue: IssueDTO): Promise<IssueDTO[]> => {
        if (issue.blockedByIds.length === 0) return [];
        const res = await pool.query<IssueRow>(
          `SELECT * FROM issues WHERE id = ANY($1::uuid[]) ORDER BY "order" ASC`,
          [issue.blockedByIds],
        );
        return await attachBlockedByIds(pool, res.rows);
      },
      blocks: async (issue: IssueDTO): Promise<IssueDTO[]> => {
        const res = await pool.query<IssueRow>(
          `SELECT i.*
           FROM issues i
           JOIN issue_dependencies d ON d.issue_id = i.id
           WHERE d.blocked_by_id = $1
           ORDER BY i."order" ASC`,
          [issue.id],
        );
        return await attachBlockedByIds(pool, res.rows);
      },
      comments: async (issue: IssueDTO): Promise<IssueCommentDTO[]> => {
        const res = await pool.query<IssueCommentRow>(
          "SELECT * FROM issue_comments WHERE issue_id = $1 ORDER BY created_at ASC",
          [issue.id],
        );
        return res.rows.map(mapComment);
      },
    },
  };
}
