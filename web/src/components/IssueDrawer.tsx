import { useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Plus,
  Send,
  Trash2,
  User,
  X,
} from "lucide-react";
import { fetchIssueComments } from "../api";
import {
  ALL_STATUSES,
  PRIORITIES,
  type CommentAuthor,
  type Epic,
  type Issue,
  type IssueComment,
  type IssueStatus,
  type Priority,
  type Sprint,
} from "../types";
import { MarkdownView } from "./MarkdownView";

interface IssueDrawerProps {
  issue: Issue;
  allIssues: Issue[];
  epics: Epic[];
  sprints: Sprint[];
  onClose: () => void;
  onUpdate: (input: {
    id: string;
    epicId?: string | null;
    sprintId?: string | null;
    title?: string;
    description?: string;
    acceptanceCriteria?: string[];
    targetFiles?: string[];
    blockedByIds?: string[];
    status?: IssueStatus;
    priority?: Priority;
    verificationNotes?: string | null;
    commitSha?: string | null;
  }) => Promise<void>;
  onComplete: (args: {
    id: string;
    verificationNotes?: string;
    commitSha?: string;
  }) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onAddComment: (args: {
    issueId: string;
    author: CommentAuthor;
    body: string;
  }) => Promise<IssueComment>;
}

export function IssueDrawer({
  issue,
  allIssues,
  epics,
  sprints,
  onClose,
  onUpdate,
  onComplete,
  onDelete,
  onAddComment,
}: IssueDrawerProps) {
  const [title, setTitle] = useState(issue.title);
  const [description, setDescription] = useState(issue.description);
  const [descMode, setDescMode] = useState<"preview" | "edit">("preview");
  const [verificationNotes, setVerificationNotes] = useState(
    issue.verificationNotes ?? "",
  );
  const [commitSha, setCommitSha] = useState(issue.commitSha ?? "");
  const [newCriterion, setNewCriterion] = useState("");
  const [newFile, setNewFile] = useState("");
  const [blockerToAdd, setBlockerToAdd] = useState("");
  const [comments, setComments] = useState<IssueComment[]>([]);
  const [commentAuthor, setCommentAuthor] = useState<CommentAuthor>("USER");
  const [commentBody, setCommentBody] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitle(issue.title);
    setDescription(issue.description);
    setVerificationNotes(issue.verificationNotes ?? "");
    setCommitSha(issue.commitSha ?? "");
  }, [issue]);

  useEffect(() => {
    let cancelled = false;
    fetchIssueComments(issue.id).then((list) => {
      if (!cancelled) setComments(list);
    });
    return () => {
      cancelled = true;
    };
  }, [issue.id, issue.updatedAt]);

  const issueMap = new Map(allIssues.map((i) => [i.id, i]));
  const availableBlockers = allIssues.filter(
    (other) => other.id !== issue.id && !issue.blockedByIds.includes(other.id),
  );

  const saveField = async (patch: Parameters<typeof onUpdate>[0]) => {
    setSaving(true);
    try {
      await onUpdate(patch);
    } finally {
      setSaving(false);
    }
  };

  const toggleCriterion = (idx: number) => {
    const next = [...issue.acceptanceCriteria];
    const item = next[idx];
    if (item.startsWith("[x] ") || item.startsWith("[X] ")) {
      next[idx] = "[ ] " + item.slice(4);
    } else if (item.startsWith("[ ] ")) {
      next[idx] = "[x] " + item.slice(4);
    } else {
      next[idx] = "[x] " + item;
    }
    void saveField({ id: issue.id, acceptanceCriteria: next });
  };

  const addCriterion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCriterion.trim()) return;
    const next = [...issue.acceptanceCriteria, `[ ] ${newCriterion.trim()}`];
    setNewCriterion("");
    void saveField({ id: issue.id, acceptanceCriteria: next });
  };

  const removeCriterion = (idx: number) => {
    const next = issue.acceptanceCriteria.filter((_, i) => i !== idx);
    void saveField({ id: issue.id, acceptanceCriteria: next });
  };

  const addTargetFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFile.trim()) return;
    const next = Array.from(new Set([...issue.targetFiles, newFile.trim()]));
    setNewFile("");
    void saveField({ id: issue.id, targetFiles: next });
  };

  const removeTargetFile = (path: string) => {
    void saveField({
      id: issue.id,
      targetFiles: issue.targetFiles.filter((f) => f !== path),
    });
  };

  const addBlocker = () => {
    if (!blockerToAdd) return;
    const next = [...issue.blockedByIds, blockerToAdd];
    setBlockerToAdd("");
    void saveField({ id: issue.id, blockedByIds: next });
  };

  const removeBlocker = (id: string) => {
    void saveField({
      id: issue.id,
      blockedByIds: issue.blockedByIds.filter((b) => b !== id),
    });
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    const created = await onAddComment({
      issueId: issue.id,
      author: commentAuthor,
      body: commentBody.trim(),
    });
    setComments((prev) => [...prev, created]);
    setCommentBody("");
  };

  return (
    <div
      className="drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel" role="dialog" aria-label={issue.key}>
        <div className="drawer-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="project-key-badge">{issue.key}</span>
            <span className={`status-pill status-${issue.status}`}>
              {issue.status}
            </span>
            {saving && (
              <span style={{ fontSize: 12, color: "var(--text-dim)" }}>
                Saving...
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {issue.status !== "DONE" && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() =>
                  void onComplete({
                    id: issue.id,
                    verificationNotes: verificationNotes || undefined,
                    commitSha: commitSha || undefined,
                  })
                }
              >
                <CheckCircle2 size={13} />
                Mark Done
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => {
                if (confirm(`Delete ${issue.key}?`)) {
                  void onDelete(issue.id);
                }
              }}
              title="Delete issue"
            >
              <Trash2 size={13} />
            </button>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              <X size={15} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          {/* Title */}
          <div>
            <label className="field-label">Title</label>
            <input
              className="input"
              style={{ width: "100%", fontWeight: 600, fontSize: 15 }}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => {
                if (title.trim() && title !== issue.title) {
                  void saveField({ id: issue.id, title: title.trim() });
                }
              }}
            />
          </div>

          {/* Metadata grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
              gap: 10,
            }}
          >
            <div>
              <label className="field-label">Status</label>
              <select
                className="select"
                style={{ width: "100%" }}
                value={issue.status}
                onChange={(e) =>
                  void saveField({
                    id: issue.id,
                    status: e.target.value as IssueStatus,
                  })
                }
              >
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">Priority</label>
              <select
                className="select"
                style={{ width: "100%" }}
                value={issue.priority}
                onChange={(e) =>
                  void saveField({
                    id: issue.id,
                    priority: e.target.value as Priority,
                  })
                }
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">Epic</label>
              <select
                className="select"
                style={{ width: "100%" }}
                value={issue.epicId ?? ""}
                onChange={(e) =>
                  void saveField({
                    id: issue.id,
                    epicId: e.target.value || null,
                  })
                }
              >
                <option value="">No Epic</option>
                {epics.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="field-label">Sprint</label>
              <select
                className="select"
                style={{ width: "100%" }}
                value={issue.sprintId ?? ""}
                onChange={(e) =>
                  void saveField({
                    id: issue.id,
                    sprintId: e.target.value || null,
                  })
                }
              >
                <option value="">Backlog</option>
                {sprints.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name} ({sp.status})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 6,
              }}
            >
              <label className="field-label" style={{ margin: 0 }}>
                Description (Markdown)
              </label>
              <div className="tabs">
                <button
                  type="button"
                  className={`tab-btn ${descMode === "preview" ? "active" : ""}`}
                  style={{ padding: "3px 8px", fontSize: 12 }}
                  onClick={() => setDescMode("preview")}
                >
                  Preview
                </button>
                <button
                  type="button"
                  className={`tab-btn ${descMode === "edit" ? "active" : ""}`}
                  style={{ padding: "3px 8px", fontSize: 12 }}
                  onClick={() => setDescMode("edit")}
                >
                  Edit
                </button>
              </div>
            </div>
            {descMode === "edit" ? (
              <textarea
                className="textarea"
                style={{ width: "100%", minHeight: 120 }}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={() => {
                  if (description !== issue.description) {
                    void saveField({ id: issue.id, description });
                  }
                }}
              />
            ) : (
              <div
                style={{
                  background: "var(--bg)",
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: 12,
                  cursor: "text",
                }}
                onClick={() => setDescMode("edit")}
              >
                <MarkdownView content={description} />
              </div>
            )}
          </div>

          {/* Acceptance Criteria */}
          <div>
            <label className="field-label">Acceptance Criteria</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {issue.acceptanceCriteria.map((item, idx) => {
                const checked =
                  item.startsWith("[x] ") || item.startsWith("[X] ");
                const label =
                  item.startsWith("[x] ") ||
                  item.startsWith("[X] ") ||
                  item.startsWith("[ ] ")
                    ? item.slice(4)
                    : item;
                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      background: "var(--bg)",
                      border: "1px solid var(--border)",
                      borderRadius: 7,
                      padding: "6px 10px",
                    }}
                  >
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        cursor: "pointer",
                        flex: 1,
                        textDecoration: checked ? "line-through" : "none",
                        color: checked ? "var(--text-dim)" : "var(--text)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCriterion(idx)}
                      />
                      <span>{label}</span>
                    </label>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "2px 6px" }}
                      onClick={() => removeCriterion(idx)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}
              <form
                onSubmit={addCriterion}
                style={{ display: "flex", gap: 8, marginTop: 4 }}
              >
                <input
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Add acceptance criterion..."
                  value={newCriterion}
                  onChange={(e) => setNewCriterion(e.target.value)}
                />
                <button type="submit" className="btn btn-sm">
                  <Plus size={13} />
                  Add
                </button>
              </form>
            </div>
          </div>

          {/* Dependencies (blockedBy) */}
          <div>
            <label className="field-label">Blocked By (Dependencies)</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              {issue.blockedByIds.length === 0 ? (
                <span style={{ color: "var(--text-dim)", fontSize: 12.5 }}>
                  No blockers — ready once in TODO.
                </span>
              ) : (
                issue.blockedByIds.map((bid) => {
                  const blocker = issueMap.get(bid);
                  return (
                    <span
                      key={bid}
                      className={`status-pill ${
                        blocker?.status === "DONE"
                          ? "status-DONE"
                          : "status-BLOCKED"
                      }`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <span>
                        {blocker ? `${blocker.key}: ${blocker.title}` : bid}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeBlocker(bid)}
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          color: "inherit",
                        }}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })
              )}
            </div>
            {availableBlockers.length > 0 && (
              <div style={{ display: "flex", gap: 8 }}>
                <select
                  className="select"
                  style={{ flex: 1 }}
                  value={blockerToAdd}
                  onChange={(e) => setBlockerToAdd(e.target.value)}
                >
                  <option value="">Select blocking issue...</option>
                  {availableBlockers.map((other) => (
                    <option key={other.id} value={other.id}>
                      {other.key} — {other.title} ({other.status})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={addBlocker}
                  disabled={!blockerToAdd}
                >
                  Add Blocker
                </button>
              </div>
            )}
          </div>

          {/* Target Files */}
          <div>
            <label className="field-label">Target Files</label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
              {issue.targetFiles.map((f) => (
                <span
                  key={f}
                  className="status-pill"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  {f}
                  <button
                    type="button"
                    onClick={() => removeTargetFile(f)}
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      color: "inherit",
                    }}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
            <form onSubmit={addTargetFile} style={{ display: "flex", gap: 8 }}>
              <input
                className="input"
                style={{ flex: 1, fontFamily: "var(--font-mono)", fontSize: 12.5 }}
                placeholder="src/path/to/file.ts"
                value={newFile}
                onChange={(e) => setNewFile(e.target.value)}
              />
              <button type="submit" className="btn btn-sm">
                <Plus size={13} />
                Add File
              </button>
            </form>
          </div>

          {/* Verification Notes & Commit SHA */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 180px",
              gap: 10,
            }}
          >
            <div>
              <label className="field-label">Verification Notes</label>
              <textarea
                className="textarea"
                style={{ width: "100%", minHeight: 72 }}
                placeholder="Tests run, curl output, verification evidence..."
                value={verificationNotes}
                onChange={(e) => setVerificationNotes(e.target.value)}
                onBlur={() => {
                  if (verificationNotes !== (issue.verificationNotes ?? "")) {
                    void saveField({
                      id: issue.id,
                      verificationNotes: verificationNotes || null,
                    });
                  }
                }}
              />
            </div>
            <div>
              <label className="field-label">Commit SHA</label>
              <input
                className="input"
                style={{ width: "100%", fontFamily: "var(--font-mono)" }}
                placeholder="abc1234"
                value={commitSha}
                onChange={(e) => setCommitSha(e.target.value)}
                onBlur={() => {
                  if (commitSha !== (issue.commitSha ?? "")) {
                    void saveField({
                      id: issue.id,
                      commitSha: commitSha || null,
                    });
                  }
                }}
              />
            </div>
          </div>

          {/* Comments */}
          <div>
            <label className="field-label">
              Comments ({comments.length})
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
              {comments.map((c) => (
                <div
                  key={c.id}
                  style={{
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                    borderRadius: 8,
                    padding: "9px 12px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 6,
                    }}
                  >
                    <span
                      className={`status-pill ${
                        c.author === "AGENT" ? "status-IN_REVIEW" : "status-ACTIVE"
                      }`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      {c.author === "AGENT" ? (
                        <Bot size={11} />
                      ) : (
                        <User size={11} />
                      )}
                      {c.author}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--text-dim)" }}>
                      {new Date(c.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <MarkdownView content={c.body} />
                </div>
              ))}
            </div>

            <form
              onSubmit={submitComment}
              style={{ display: "flex", flexDirection: "column", gap: 8 }}
            >
              <textarea
                className="textarea"
                style={{ width: "100%", minHeight: 70 }}
                placeholder="Write a comment (Markdown supported)..."
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <select
                  className="select"
                  value={commentAuthor}
                  onChange={(e) =>
                    setCommentAuthor(e.target.value as CommentAuthor)
                  }
                >
                  <option value="USER">Author: USER</option>
                  <option value="AGENT">Author: AGENT</option>
                </select>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Send size={13} />
                  Post Comment
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
