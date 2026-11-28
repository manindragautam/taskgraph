import { useState } from "react";
import { CheckCircle2, GripVertical, Play, Plus } from "lucide-react";
import type { Epic, Issue, IssueStatus, Sprint } from "../types";

interface PlanningViewProps {
  projectId: string;
  sprints: Sprint[];
  epics: Epic[];
  issues: Issue[];
  onSelectIssue: (issue: Issue) => void;
  onMoveIssue: (
    issueId: string,
    status: IssueStatus | undefined,
    sprintId: string | null | undefined,
    order?: number,
  ) => Promise<void>;
  onCreateSprint: (input: {
    projectId: string;
    name: string;
    goal?: string;
  }) => Promise<void>;
  onStartSprint: (id: string) => Promise<void>;
  onCompleteSprint: (id: string) => Promise<void>;
}

export function PlanningView({
  projectId,
  sprints,
  epics,
  issues,
  onSelectIssue,
  onMoveIssue,
  onCreateSprint,
  onStartSprint,
  onCompleteSprint,
}: PlanningViewProps) {
  const [groupBy, setGroupBy] = useState<"sprint" | "epic">("sprint");
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragTarget, setDragTarget] = useState<string | null>(null);
  const [newSprintName, setNewSprintName] = useState("");
  const [newSprintGoal, setNewSprintGoal] = useState("");
  const [showSprintForm, setShowSprintForm] = useState(false);

  const epicMap = new Map(epics.map((e) => [e.id, e]));
  const issueMap = new Map(issues.map((i) => [i.id, i]));

  const handleCreateSprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSprintName.trim()) return;
    await onCreateSprint({
      projectId,
      name: newSprintName.trim(),
      goal: newSprintGoal.trim(),
    });
    setNewSprintName("");
    setNewSprintGoal("");
    setShowSprintForm(false);
  };

  const handleDropToSprint = async (targetSprintId: string | null) => {
    setDragTarget(null);
    if (!draggedId) return;
    const issue = issueMap.get(draggedId);
    setDraggedId(null);
    if (!issue) return;

    let nextStatus: IssueStatus | undefined = undefined;
    if (targetSprintId === null && issue.status === "TODO") {
      nextStatus = "BACKLOG";
    } else if (targetSprintId !== null && issue.status === "BACKLOG") {
      nextStatus = "TODO";
    }

    const siblings = issues.filter((i) => i.sprintId === targetSprintId);
    const maxOrder = siblings.reduce((m, i) => Math.max(m, i.order), 0);
    await onMoveIssue(issue.id, nextStatus, targetSprintId, maxOrder + 1000);
  };

  const renderIssueRow = (issue: Issue) => {
    const epic = issue.epicId ? epicMap.get(issue.epicId) : null;
    return (
      <div
        key={issue.id}
        className="issue-row"
        draggable={groupBy === "sprint"}
        onDragStart={() => setDraggedId(issue.id)}
        onDragEnd={() => {
          setDraggedId(null);
          setDragTarget(null);
        }}
        onClick={() => onSelectIssue(issue)}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            minWidth: 0,
            flex: 1,
          }}
        >
          {groupBy === "sprint" && (
            <GripVertical size={14} style={{ color: "var(--text-dim)", flexShrink: 0 }} />
          )}
          <span className="issue-key">{issue.key}</span>
          <span
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              fontWeight: 500,
            }}
          >
            {issue.title}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          {epic && groupBy === "sprint" && (
            <span className="epic-pill">
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: "50%",
                  background: epic.color,
                }}
              />
              {epic.title}
            </span>
          )}
          <span className={`priority-badge priority-${issue.priority}`}>
            {issue.priority}
          </span>
          <span className={`status-pill status-${issue.status}`}>
            {issue.status}
          </span>
        </div>
      </div>
    );
  };

  const sortedSprints = [...sprints].sort((a, b) => {
    const rank = { ACTIVE: 0, PLANNED: 1, COMPLETED: 2 };
    return rank[a.status] - rank[b.status];
  });

  const backlogIssues = issues
    .filter((i) => !i.sprintId)
    .sort((a, b) => a.order - b.order);

  return (
    <div>
      <div className="kanban-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>Backlog & Sprint Planning</h2>
          <p style={{ margin: "3px 0 0", color: "var(--text-muted)", fontSize: 13 }}>
            {groupBy === "sprint"
              ? "Drag issues between Sprints and Backlog, then start or complete sprints."
              : "Review work grouped by Epic."}
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div className="tabs">
            <button
              type="button"
              className={`tab-btn ${groupBy === "sprint" ? "active" : ""}`}
              onClick={() => setGroupBy("sprint")}
            >
              Group by Sprint
            </button>
            <button
              type="button"
              className={`tab-btn ${groupBy === "epic" ? "active" : ""}`}
              onClick={() => setGroupBy("epic")}
            >
              Group by Epic
            </button>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowSprintForm((v) => !v)}
          >
            <Plus size={14} />
            New Sprint
          </button>
        </div>
      </div>

      {showSprintForm && (
        <form
          onSubmit={handleCreateSprint}
          className="planning-section"
          style={{ padding: 14, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}
        >
          <div style={{ flex: "1 1 200px" }}>
            <label className="field-label">Sprint Name</label>
            <input
              className="input"
              style={{ width: "100%" }}
              placeholder="Sprint 1 — Core Pipeline"
              value={newSprintName}
              onChange={(e) => setNewSprintName(e.target.value)}
              required
            />
          </div>
          <div style={{ flex: "2 1 280px" }}>
            <label className="field-label">Goal</label>
            <input
              className="input"
              style={{ width: "100%" }}
              placeholder="Optional sprint goal"
              value={newSprintGoal}
              onChange={(e) => setNewSprintGoal(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-primary">
            Create Sprint
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => setShowSprintForm(false)}
          >
            Cancel
          </button>
        </form>
      )}

      {groupBy === "sprint" ? (
        <>
          {sortedSprints.map((sprint) => {
            const sprintIssues = issues
              .filter((i) => i.sprintId === sprint.id)
              .sort((a, b) => a.order - b.order);
            return (
              <div
                key={sprint.id}
                className={`planning-section ${
                  dragTarget === sprint.id ? "drag-over" : ""
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTarget(sprint.id);
                }}
                onDragLeave={() => {
                  if (dragTarget === sprint.id) setDragTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleDropToSprint(sprint.id);
                }}
              >
                <div className="planning-head">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <strong>{sprint.name}</strong>
                    <span className={`status-pill status-${sprint.status}`}>
                      {sprint.status}
                    </span>
                    <span style={{ color: "var(--text-dim)", fontSize: 12 }}>
                      {sprintIssues.length} issues
                    </span>
                    {sprint.goal && (
                      <span style={{ color: "var(--text-muted)", fontSize: 12.5 }}>
                        — {sprint.goal}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {sprint.status === "PLANNED" && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => void onStartSprint(sprint.id)}
                      >
                        <Play size={12} />
                        Start Sprint
                      </button>
                    )}
                    {sprint.status === "ACTIVE" && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void onCompleteSprint(sprint.id)}
                      >
                        <CheckCircle2 size={12} />
                        Complete Sprint
                      </button>
                    )}
                  </div>
                </div>
                {sprintIssues.length === 0 ? (
                  <div style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>
                    Drop issues here to schedule them in {sprint.name}.
                  </div>
                ) : (
                  sprintIssues.map(renderIssueRow)
                )}
              </div>
            );
          })}

          <div
            className={`planning-section ${
              dragTarget === "BACKLOG" ? "drag-over" : ""
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget("BACKLOG");
            }}
            onDragLeave={() => {
              if (dragTarget === "BACKLOG") setDragTarget(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              void handleDropToSprint(null);
            }}
          >
            <div className="planning-head">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <strong>Backlog</strong>
                <span className="status-pill">{backlogIssues.length} issues</span>
              </div>
            </div>
            {backlogIssues.length === 0 ? (
              <div style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>
                Backlog is empty.
              </div>
            ) : (
              backlogIssues.map(renderIssueRow)
            )}
          </div>
        </>
      ) : (
        <>
          {epics.map((epic) => {
            const epicIssues = issues
              .filter((i) => i.epicId === epic.id)
              .sort((a, b) => a.order - b.order);
            return (
              <div key={epic.id} className="planning-section">
                <div className="planning-head">
                  <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: epic.color,
                      }}
                    />
                    <strong>{epic.title}</strong>
                    <span className={`status-pill status-${epic.status}`}>
                      {epic.status}
                    </span>
                    <span style={{ color: "var(--text-dim)", fontSize: 12 }}>
                      {epicIssues.length} issues
                    </span>
                  </div>
                </div>
                {epicIssues.length === 0 ? (
                  <div style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>
                    No issues in this epic yet.
                  </div>
                ) : (
                  epicIssues.map(renderIssueRow)
                )}
              </div>
            );
          })}

          <div className="planning-section">
            <div className="planning-head">
              <strong>No Epic</strong>
            </div>
            {issues.filter((i) => !i.epicId).length === 0 ? (
              <div style={{ padding: 14, color: "var(--text-dim)", fontSize: 13 }}>
                All issues are assigned to an epic.
              </div>
            ) : (
              issues
                .filter((i) => !i.epicId)
                .sort((a, b) => a.order - b.order)
                .map(renderIssueRow)
            )}
          </div>
        </>
      )}
    </div>
  );
}
