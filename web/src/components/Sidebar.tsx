import { Database, FolderGit2, Plus } from "lucide-react";
import type { Project } from "../types";

interface SidebarProps {
  projects: Project[];
  selectedProjectId: string | null;
  sseConnected: boolean;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onOpenBackup: () => void;
}

export function Sidebar({
  projects,
  selectedProjectId,
  sseConnected,
  onSelectProject,
  onNewProject,
  onOpenBackup,
}: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-left">
          <img src="/icon.svg" alt="" width={24} height={24} />
          <span>TaskGraph</span>
        </div>
        <span
          className="sse-pill"
          title={sseConnected ? "Live SSE updates active" : "Reconnecting..."}
        >
          <span className={`sse-dot ${sseConnected ? "live" : ""}`} />
          {sseConnected ? "Live" : "Sync"}
        </span>
      </div>

      <div className="sidebar-section-label">Projects</div>

      <div className="project-list">
        {projects.length === 0 ? (
          <div
            style={{
              padding: "12px 10px",
              color: "var(--text-dim)",
              fontSize: 12.5,
            }}
          >
            No projects yet. Create one or connect an AI agent via{" "}
            <code>POST /graphql</code>.
          </div>
        ) : (
          projects.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`project-item ${
                p.id === selectedProjectId ? "active" : ""
              }`}
              onClick={() => onSelectProject(p.id)}
            >
              <div className="project-item-top">
                <span className="project-key-badge">{p.key}</span>
                <span className="project-name">{p.name}</span>
              </div>
              {p.repoPath && (
                <div className="project-repo" title={p.repoPath}>
                  <FolderGit2
                    size={11}
                    style={{ verticalAlign: "-2px", marginRight: 4 }}
                  />
                  {p.repoPath}
                </div>
              )}
            </button>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onNewProject}
        >
          <Plus size={15} />
          New Project
        </button>
        <button type="button" className="btn" onClick={onOpenBackup}>
          <Database size={15} />
          Export / Import DB
        </button>
      </div>
    </aside>
  );
}
