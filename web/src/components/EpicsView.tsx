import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Epic, EpicStatus, Issue } from "../types";

interface EpicsViewProps {
  projectId: string;
  epics: Epic[];
  issues: Issue[];
  onCreateEpic: (input: {
    projectId: string;
    title: string;
    description?: string;
    color?: string;
  }) => Promise<void>;
  onUpdateEpic: (input: {
    id: string;
    status?: EpicStatus;
    title?: string;
    description?: string;
    color?: string;
  }) => Promise<void>;
  onDeleteEpic: (id: string) => Promise<void>;
  onFilterByEpic: (epicId: string) => void;
}

const EPIC_COLORS = [
  "#6366f1",
  "#22d3ee",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#a855f7",
];

export function EpicsView({
  projectId,
  epics,
  issues,
  onCreateEpic,
  onUpdateEpic,
  onDeleteEpic,
  onFilterByEpic,
}: EpicsViewProps) {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(EPIC_COLORS[0]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateEpic({
      projectId,
      title: title.trim(),
      description: description.trim(),
      color,
    });
    setTitle("");
    setDescription("");
    setShowForm(false);
  };

  return (
    <div>
      <div className="kanban-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>Epics Overview</h2>
          <p style={{ margin: "3px 0 0", color: "var(--text-muted)", fontSize: 13 }}>
            Track multi-issue milestones and completion progress.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowForm((v) => !v)}
        >
          <Plus size={14} />
          New Epic
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="planning-section"
          style={{
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 10,
            marginBottom: 16,
          }}
        >
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <div style={{ flex: "2 1 220px" }}>
              <label className="field-label">Epic Title</label>
              <input
                className="input"
                style={{ width: "100%" }}
                placeholder="Authentication & API Security"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div style={{ flex: "1 1 180px" }}>
              <label className="field-label">Color</label>
              <div style={{ display: "flex", gap: 6, paddingTop: 4 }}>
                {EPIC_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      background: c,
                      border:
                        color === c ? "2px solid #fff" : "2px solid transparent",
                    }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className="field-label">Description</label>
            <textarea
              className="textarea"
              style={{ width: "100%", minHeight: 64 }}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Scope and milestones for this epic..."
            />
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="submit" className="btn btn-primary">
              Create Epic
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setShowForm(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {epics.length === 0 ? (
        <div
          className="epic-card"
          style={{ color: "var(--text-muted)", textAlign: "center", padding: 32 }}
        >
          No epics created yet. Click <strong>New Epic</strong> to group related issues.
        </div>
      ) : (
        <div className="epic-grid">
          {epics.map((epic) => {
            const epicIssues = issues.filter((i) => i.epicId === epic.id);
            const doneCount = epicIssues.filter((i) => i.status === "DONE").length;
            const totalCount = epicIssues.length;
            const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

            return (
              <div key={epic.id} className="epic-card">
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        width: 11,
                        height: 11,
                        borderRadius: "50%",
                        background: epic.color,
                        flexShrink: 0,
                      }}
                    />
                    <strong style={{ fontSize: 15 }}>{epic.title}</strong>
                  </div>
                  <select
                    className="select"
                    style={{ padding: "3px 7px", fontSize: 11.5 }}
                    value={epic.status}
                    onChange={(e) =>
                      void onUpdateEpic({
                        id: epic.id,
                        status: e.target.value as EpicStatus,
                      })
                    }
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="IN_PROGRESS">IN_PROGRESS</option>
                    <option value="DONE">DONE</option>
                  </select>
                </div>

                {epic.description && (
                  <p
                    style={{
                      margin: 0,
                      color: "var(--text-muted)",
                      fontSize: 13,
                    }}
                  >
                    {epic.description}
                  </p>
                )}

                <div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      color: "var(--text-muted)",
                      marginBottom: 6,
                    }}
                  >
                    <span>
                      {doneCount} / {totalCount} done
                    </span>
                    <span>{pct}%</span>
                  </div>
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${pct}%`, background: epic.color }}
                    />
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginTop: 4,
                  }}
                >
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onFilterByEpic(epic.id)}
                  >
                    View Board Filtered
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => void onDeleteEpic(epic.id)}
                    title="Delete epic"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
