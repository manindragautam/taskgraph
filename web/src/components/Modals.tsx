import { useState } from "react";
import { Download, Upload, X } from "lucide-react";
import { importJsonSnapshot } from "../api";
import {
  PRIORITIES,
  type Epic,
  type IssueStatus,
  type Priority,
  type Sprint,
} from "../types";

export function NewProjectModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (input: {
    key: string;
    name: string;
    description?: string;
    repoPath?: string;
    gitRemote?: string;
  }) => Promise<void>;
}) {
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [repoPath, setRepoPath] = useState("");
  const [gitRemote, setGitRemote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await onCreate({
        key: key.trim().toUpperCase(),
        name: name.trim(),
        description: description.trim(),
        repoPath: repoPath.trim() || undefined,
        gitRemote: gitRemote.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form className="modal-card" onSubmit={submit}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h3 style={{ margin: 0 }}>New Project</h3>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        {error && (
          <div className="status-pill status-BLOCKED" style={{ padding: 8 }}>
            {error}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "130px 1fr", gap: 10 }}>
          <div>
            <label className="field-label">Key *</label>
            <input
              className="input"
              style={{ width: "100%", fontFamily: "var(--font-mono)" }}
              placeholder="PLAN"
              value={key}
              onChange={(e) => setKey(e.target.value.toUpperCase())}
              required
            />
          </div>
          <div>
            <label className="field-label">Name *</label>
            <input
              className="input"
              style={{ width: "100%" }}
              placeholder="Project Planner"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
        </div>

        <div>
          <label className="field-label">Repository Path</label>
          <input
            className="input"
            style={{ width: "100%", fontFamily: "var(--font-mono)" }}
            placeholder="/Users/you/Workspace/my-repo"
            value={repoPath}
            onChange={(e) => setRepoPath(e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">Git Remote</label>
          <input
            className="input"
            style={{ width: "100%", fontFamily: "var(--font-mono)" }}
            placeholder="git@github.com:user/repo.git"
            value={gitRemote}
            onChange={(e) => setGitRemote(e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">Description</label>
          <textarea
            className="textarea"
            style={{ width: "100%", minHeight: 72 }}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Create Project
          </button>
        </div>
      </form>
    </div>
  );
}

export function NewIssueModal({
  projectId,
  epics,
  sprints,
  defaultSprintId,
  onClose,
  onCreate,
}: {
  projectId: string;
  epics: Epic[];
  sprints: Sprint[];
  defaultSprintId: string | null;
  onClose: () => void;
  onCreate: (input: {
    projectId: string;
    epicId?: string | null;
    sprintId?: string | null;
    title: string;
    description?: string;
    acceptanceCriteria?: string[];
    targetFiles?: string[];
    status?: IssueStatus;
    priority?: Priority;
  }) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [epicId, setEpicId] = useState("");
  const [sprintId, setSprintId] = useState(defaultSprintId ?? "");
  const [priority, setPriority] = useState<Priority>("P2");
  const [criteriaText, setCriteriaText] = useState("");
  const [filesText, setFilesText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const acceptanceCriteria = criteriaText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const targetFiles = filesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      await onCreate({
        projectId,
        epicId: epicId || null,
        sprintId: sprintId || null,
        title: title.trim(),
        description,
        acceptanceCriteria,
        targetFiles,
        status: sprintId ? "TODO" : "BACKLOG",
        priority,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <form className="modal-card" onSubmit={submit}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h3 style={{ margin: 0 }}>New Issue</h3>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        {error && (
          <div className="status-pill status-BLOCKED" style={{ padding: 8 }}>
            {error}
          </div>
        )}

        <div>
          <label className="field-label">Title *</label>
          <input
            className="input"
            style={{ width: "100%" }}
            placeholder="Implement JWT middleware"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr 110px",
            gap: 10,
          }}
        >
          <div>
            <label className="field-label">Sprint</label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={sprintId}
              onChange={(e) => setSprintId(e.target.value)}
            >
              <option value="">Backlog</option>
              {sprints.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Epic</label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={epicId}
              onChange={(e) => setEpicId(e.target.value)}
            >
              <option value="">None</option>
              {epics.map((ep) => (
                <option key={ep.id} value={ep.id}>
                  {ep.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Priority</label>
            <select
              className="select"
              style={{ width: "100%" }}
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="field-label">Description (Markdown)</label>
          <textarea
            className="textarea"
            style={{ width: "100%", minHeight: 80 }}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <label className="field-label">
              Acceptance Criteria (one per line)
            </label>
            <textarea
              className="textarea"
              style={{ width: "100%", minHeight: 70 }}
              value={criteriaText}
              onChange={(e) => setCriteriaText(e.target.value)}
            />
          </div>
          <div>
            <label className="field-label">Target Files (one per line)</label>
            <textarea
              className="textarea"
              style={{ width: "100%", minHeight: 70, fontFamily: "var(--font-mono)" }}
              value={filesText}
              onChange={(e) => setFilesText(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Create Issue
          </button>
        </div>
      </form>
    </div>
  );
}

export function BackupModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: (msg: string) => void;
}) {
  const [mode, setMode] = useState<"MERGE" | "REPLACE_ALL">("MERGE");
  const [jsonText, setJsonText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setJsonText(text);
  };

  const handleImport = async () => {
    setError(null);
    if (!jsonText.trim()) {
      setError("Select a .json backup file or paste JSON first.");
      return;
    }
    setBusy(true);
    try {
      const parsed = JSON.parse(jsonText);
      const summary = await importJsonSnapshot(parsed, mode);
      onImported(
        `Imported ${summary.projectsImported} projects, ${summary.issuesImported} issues (${summary.mode})`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <h3 style={{ margin: 0 }}>Export / Import Database</h3>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div
          style={{
            background: "var(--bg)",
            border: "1px solid var(--border)",
            borderRadius: 9,
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <strong style={{ fontSize: 13.5 }}>Export Backup</strong>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a className="btn btn-primary" href="/api/export/json" download>
              <Download size={14} />
              Download .json Snapshot
            </a>
            <a className="btn" href="/api/export/sql" download>
              <Download size={14} />
              Download .sql Dump (pg_dump)
            </a>
          </div>
        </div>

        <div
          style={{
            background: "var(--bg)",
            border: "1px solid var(--border)",
            borderRadius: 9,
            padding: 12,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <strong style={{ fontSize: 13.5 }}>Restore from .json Snapshot</strong>

          {error && (
            <div className="status-pill status-BLOCKED" style={{ padding: 8 }}>
              {error}
            </div>
          )}

          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFile(e)}
            />
            <select
              className="select"
              value={mode}
              onChange={(e) =>
                setMode(e.target.value as "MERGE" | "REPLACE_ALL")
              }
            >
              <option value="MERGE">Merge (upsert by id/key)</option>
              <option value="REPLACE_ALL">Replace All (wipe & restore)</option>
            </select>
          </div>

          <textarea
            className="textarea"
            style={{ width: "100%", minHeight: 110, fontFamily: "var(--font-mono)", fontSize: 12 }}
            placeholder="Or paste exported JSON snapshot here..."
            value={jsonText}
            onChange={(e) => setJsonText(e.target.value)}
          />

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleImport()}
              disabled={busy}
            >
              <Upload size={14} />
              {busy ? "Importing..." : "Restore JSON"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
