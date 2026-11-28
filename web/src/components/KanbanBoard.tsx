import { useState } from "react";
import { CheckSquare, FileCode2, Lock } from "lucide-react";
import {
  BOARD_COLUMNS,
  type Epic,
  type Issue,
  type IssueStatus,
  type Sprint,
} from "../types";

interface KanbanBoardProps {
  activeSprint: Sprint | null;
  issues: Issue[];
  allIssues: Issue[];
  epics: Epic[];
  onSelectIssue: (issue: Issue) => void;
  onMoveIssue: (
    issueId: string,
    status: IssueStatus,
    order: number,
  ) => Promise<void>;
}

export function KanbanBoard({
  activeSprint,
  issues,
  allIssues,
  epics,
  onSelectIssue,
  onMoveIssue,
}: KanbanBoardProps) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<IssueStatus | null>(null);

  const epicMap = new Map(epics.map((e) => [e.id, e]));
  const issueMap = new Map(allIssues.map((i) => [i.id, i]));

  // Show active sprint issues; if there is no active sprint, show non-BACKLOG issues (plus any explicitly in board statuses)
  const boardIssues = activeSprint
    ? issues.filter((i) => i.sprintId === activeSprint.id && i.status !== "BACKLOG")
    : issues.filter((i) => i.status !== "BACKLOG");

  const getColumnIssues = (status: IssueStatus) =>
    boardIssues
      .filter((i) => i.status === status)
      .sort((a, b) => a.order - b.order);

  const handleDropOnColumn = async (
    targetStatus: IssueStatus,
    dropTargetIssueId?: string,
  ) => {
    setDragOverCol(null);
    if (!draggedId) return;
    const id = draggedId;
    setDraggedId(null);

    const colItems = getColumnIssues(targetStatus).filter((i) => i.id !== id);
    let nextOrder = 1000;

    if (dropTargetIssueId) {
      const idx = colItems.findIndex((i) => i.id === dropTargetIssueId);
      if (idx === 0) {
        nextOrder = colItems[0].order - 1000;
      } else if (idx > 0) {
        nextOrder = (colItems[idx - 1].order + colItems[idx].order) / 2;
      }
    } else if (colItems.length > 0) {
      nextOrder = colItems[colItems.length - 1].order + 1000;
    }

    await onMoveIssue(id, targetStatus, nextOrder);
  };

  return (
    <div>
      <div className="kanban-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>
            {activeSprint ? activeSprint.name : "Active Board (No Active Sprint)"}
          </h2>
          <p style={{ margin: "3px 0 0", color: "var(--text-muted)", fontSize: 13 }}>
            {activeSprint?.goal ||
              (activeSprint
                ? "Drag cards across columns to update status and execution order."
                : "Start a sprint in Planning or move issues out of Backlog to see them here.")}
          </p>
        </div>
        <div style={{ color: "var(--text-muted)", fontSize: 12.5 }}>
          {boardIssues.filter((i) => i.status === "DONE").length} /{" "}
          {boardIssues.length} completed
        </div>
      </div>

      <div className="kanban-grid">
        {BOARD_COLUMNS.map((col) => {
          const colIssues = getColumnIssues(col.status);
          return (
            <div
              key={col.status}
              className={`kanban-col ${
                dragOverCol === col.status ? "drag-over" : ""
              }`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverCol(col.status);
              }}
              onDragLeave={() => {
                if (dragOverCol === col.status) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                void handleDropOnColumn(col.status);
              }}
            >
              <div className="kanban-col-head">
                <span style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: col.accent,
                    }}
                  />
                  {col.label}
                </span>
                <span className="status-pill">{colIssues.length}</span>
              </div>

              <div className="kanban-col-body">
                {colIssues.map((issue) => {
                  const epic = issue.epicId ? epicMap.get(issue.epicId) : null;
                  const unresolvedBlockers = issue.blockedByIds.filter((bid) => {
                    const b = issueMap.get(bid);
                    return b && b.status !== "DONE";
                  });
                  const checkedAc = issue.acceptanceCriteria.filter((c) =>
                    c.trim().startsWith("[x]") || c.trim().startsWith("[X]")
                  ).length;

                  return (
                    <div
                      key={issue.id}
                      draggable
                      onDragStart={() => setDraggedId(issue.id)}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOverCol(null);
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        void handleDropOnColumn(col.status, issue.id);
                      }}
                      onClick={() => onSelectIssue(issue)}
                      className="issue-card"
                    >
                      <div className="issue-card-top">
                        <span className="issue-key">{issue.key}</span>
                        <span
                          className={`priority-badge priority-${issue.priority}`}
                        >
                          {issue.priority}
                        </span>
                      </div>

                      <div style={{ fontWeight: 500, fontSize: 13.5 }}>
                        {issue.title}
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 6,
                          alignItems: "center",
                        }}
                      >
                        {epic && (
                          <span className="epic-pill">
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: "50%",
                                background: epic.color,
                                flexShrink: 0,
                              }}
                            />
                            <span
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {epic.title}
                            </span>
                          </span>
                        )}

                        {unresolvedBlockers.length > 0 && (
                          <span
                            className="status-pill status-BLOCKED"
                            title="Has unresolved dependencies"
                          >
                            <Lock
                              size={10}
                              style={{ verticalAlign: "-1px", marginRight: 3 }}
                            />
                            {unresolvedBlockers.length} blocked
                          </span>
                        )}

                        {issue.acceptanceCriteria.length > 0 && (
                          <span
                            className="status-pill"
                            title="Acceptance criteria"
                          >
                            <CheckSquare
                              size={10}
                              style={{ verticalAlign: "-1px", marginRight: 3 }}
                            />
                            {checkedAc}/{issue.acceptanceCriteria.length}
                          </span>
                        )}

                        {issue.targetFiles.length > 0 && (
                          <span className="status-pill" title="Target files">
                            <FileCode2
                              size={10}
                              style={{ verticalAlign: "-1px", marginRight: 3 }}
                            />
                            {issue.targetFiles.length}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
