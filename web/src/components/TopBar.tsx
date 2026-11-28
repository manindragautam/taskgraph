import type { RefObject } from "react";
import {
  Database,
  Kanban,
  Layers,
  ListTodo,
  Play,
  Plus,
  Search,
} from "lucide-react";
import type { Epic, Priority, Project, Sprint, ViewMode } from "../types";

interface TopBarProps {
  project: Project | null;
  activeSprint: Sprint | null;
  view: ViewMode;
  onChangeView: (view: ViewMode) => void;
  search: string;
  onSearchChange: (val: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  priorityFilter: Priority | "ALL";
  onPriorityFilterChange: (val: Priority | "ALL") => void;
  epicFilter: string | "ALL";
  onEpicFilterChange: (val: string) => void;
  epics: Epic[];
  onClaimNext: () => void;
  onNewIssue: () => void;
  onOpenBackup: () => void;
}

export function TopBar({
  project,
  activeSprint,
  view,
  onChangeView,
  search,
  onSearchChange,
  searchInputRef,
  priorityFilter,
  onPriorityFilterChange,
  epicFilter,
  onEpicFilterChange,
  epics,
  onClaimNext,
  onNewIssue,
  onOpenBackup,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-group">
        {project ? (
          <>
            <span className="project-key-badge">{project.key}</span>
            <strong style={{ fontSize: 15 }}>{project.name}</strong>
            {activeSprint && (
              <span className="status-pill status-ACTIVE">
                {activeSprint.name}
              </span>
            )}
          </>
        ) : (
          <strong style={{ fontSize: 15, color: "var(--text-muted)" }}>
            Select or create a project
          </strong>
        )}

        <div className="tabs" role="tablist" aria-label="Project Views">
          <button
            type="button"
            className={`tab-btn ${view === "board" ? "active" : ""}`}
            onClick={() => onChangeView("board")}
            title="Active Sprint Kanban (1)"
          >
            <Kanban size={14} />
            Board
          </button>
          <button
            type="button"
            className={`tab-btn ${view === "planning" ? "active" : ""}`}
            onClick={() => onChangeView("planning")}
            title="Backlog & Sprint Planning (2)"
          >
            <ListTodo size={14} />
            Planning
          </button>
          <button
            type="button"
            className={`tab-btn ${view === "epics" ? "active" : ""}`}
            onClick={() => onChangeView("epics")}
            title="Epics Overview (3)"
          >
            <Layers size={14} />
            Epics
          </button>
        </div>
      </div>

      <div className="topbar-group">
        <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
          <Search
            size={14}
            style={{
              position: "absolute",
              left: 9,
              color: "var(--text-dim)",
              pointerEvents: "none",
            }}
          />
          <input
            ref={searchInputRef}
            className="input"
            style={{ paddingLeft: 28, width: 175 }}
            placeholder="Filter issues (/)"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>

        <select
          className="select"
          value={priorityFilter}
          onChange={(e) =>
            onPriorityFilterChange(e.target.value as Priority | "ALL")
          }
          aria-label="Filter by priority"
        >
          <option value="ALL">All Priorities</option>
          <option value="P0">P0</option>
          <option value="P1">P1</option>
          <option value="P2">P2</option>
          <option value="P3">P3</option>
        </select>

        <select
          className="select"
          value={epicFilter}
          onChange={(e) => onEpicFilterChange(e.target.value)}
          aria-label="Filter by epic"
        >
          <option value="ALL">All Epics</option>
          {epics.map((e) => (
            <option key={e.id} value={e.id}>
              {e.title}
            </option>
          ))}
        </select>

        {project && (
          <>
            <button
              type="button"
              className="btn"
              onClick={onClaimNext}
              title="Atomically claim next ready TODO issue"
            >
              <Play size={14} />
              Claim Next
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onNewIssue}
              title="New Issue (n)"
            >
              <Plus size={14} />
              New Issue
            </button>
          </>
        )}

        <button
          type="button"
          className="btn"
          onClick={onOpenBackup}
          title="Export / Import Database"
        >
          <Database size={14} />
          DB
        </button>
      </div>
    </header>
  );
}
