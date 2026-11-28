import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addIssueComment,
  claimNextIssue,
  completeIssue,
  completeSprint,
  createEpic,
  createIssue,
  createProject,
  createSprint,
  deleteEpic,
  deleteIssue,
  fetchProjects,
  fetchProjectWorkspace,
  moveIssue,
  startSprint,
  updateEpic,
  updateIssue,
} from "./api";
import { EpicsView } from "./components/EpicsView";
import { IssueDrawer } from "./components/IssueDrawer";
import { KanbanBoard } from "./components/KanbanBoard";
import {
  BackupModal,
  NewIssueModal,
  NewProjectModal,
} from "./components/Modals";
import { PlanningView } from "./components/PlanningView";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import type {
  Epic,
  Issue,
  IssueStatus,
  Priority,
  Project,
  Sprint,
  ViewMode,
} from "./types";

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    () => localStorage.getItem("taskgraph:projectId"),
  );
  const [epics, setEpics] = useState<Epic[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [view, setView] = useState<ViewMode>("board");
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<Priority | "ALL">("ALL");
  const [epicFilter, setEpicFilter] = useState<string | "ALL">("ALL");
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewIssue, setShowNewIssue] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadProjects = useCallback(async () => {
    const list = await fetchProjects();
    setProjects(list);
    setSelectedProjectId((cur) => {
      if (cur && list.some((p) => p.id === cur)) return cur;
      return list[0]?.id ?? null;
    });
  }, []);

  const loadWorkspace = useCallback(async (projectId: string) => {
    const ws = await fetchProjectWorkspace(projectId);
    setEpics(ws.epics);
    setSprints(ws.sprints);
    setIssues(ws.issues);
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!selectedProjectId) {
      setEpics([]);
      setSprints([]);
      setIssues([]);
      return;
    }
    localStorage.setItem("taskgraph:projectId", selectedProjectId);
    void loadWorkspace(selectedProjectId);
  }, [selectedProjectId, loadWorkspace]);

  // Live SSE updates whenever any GraphQL mutation or import occurs
  useEffect(() => {
    const es = new EventSource("/events");
    es.addEventListener("connected", () => setSseConnected(true));
    es.addEventListener("open", () => setSseConnected(true));
    es.addEventListener("error", () => setSseConnected(false));
    es.addEventListener("mutation", (ev) => {
      void loadProjects();
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          projectId?: string | null;
        };
        if (
          selectedProjectId &&
          (!data.projectId || data.projectId === selectedProjectId)
        ) {
          void loadWorkspace(selectedProjectId);
        }
      } catch {
        if (selectedProjectId) void loadWorkspace(selectedProjectId);
      }
    });
    return () => {
      es.close();
    };
  }, [loadProjects, loadWorkspace, selectedProjectId]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (e.key === "Escape") {
        setSelectedIssueId(null);
        setShowNewIssue(false);
        setShowNewProject(false);
        setShowBackup(false);
        return;
      }

      if (typing) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "1") {
        setView("board");
      } else if (e.key === "2") {
        setView("planning");
      } else if (e.key === "3") {
        setView("epics");
      } else if (e.key === "n" && selectedProjectId) {
        e.preventDefault();
        setShowNewIssue(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  const activeSprint = useMemo(
    () => sprints.find((s) => s.status === "ACTIVE") ?? null,
    [sprints],
  );

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((issue) => {
      if (priorityFilter !== "ALL" && issue.priority !== priorityFilter) {
        return false;
      }
      if (epicFilter !== "ALL" && issue.epicId !== epicFilter) {
        return false;
      }
      if (
        q &&
        !issue.title.toLowerCase().includes(q) &&
        !issue.key.toLowerCase().includes(q) &&
        !issue.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [issues, search, priorityFilter, epicFilter]);

  const selectedIssue = useMemo(
    () => issues.find((i) => i.id === selectedIssueId) ?? null,
    [issues, selectedIssueId],
  );

  const handleClaimNext = async () => {
    if (!selectedProjectId) return;
    const claimed = await claimNextIssue(selectedProjectId);
    if (!claimed) {
      notify("No unblocked TODO issues ready to claim.");
      return;
    }
    await loadWorkspace(selectedProjectId);
    setSelectedIssueId(claimed.id);
    notify(`Claimed ${claimed.key}: ${claimed.title}`);
  };

  return (
    <div className="app-shell">
      <Sidebar
        projects={projects}
        selectedProjectId={selectedProjectId}
        sseConnected={sseConnected}
        onSelectProject={(id) => {
          setSelectedProjectId(id);
          setSelectedIssueId(null);
          setEpicFilter("ALL");
        }}
        onNewProject={() => setShowNewProject(true)}
        onOpenBackup={() => setShowBackup(true)}
      />

      <div className="main-area">
        <TopBar
          project={activeProject}
          activeSprint={activeSprint}
          view={view}
          onChangeView={setView}
          search={search}
          onSearchChange={setSearch}
          searchInputRef={searchInputRef}
          priorityFilter={priorityFilter}
          onPriorityFilterChange={setPriorityFilter}
          epicFilter={epicFilter}
          onEpicFilterChange={setEpicFilter}
          epics={epics}
          onClaimNext={() => void handleClaimNext()}
          onNewIssue={() => setShowNewIssue(true)}
          onOpenBackup={() => setShowBackup(true)}
        />

        <main className="content-scroll">
          {!activeProject ? (
            <div
              className="epic-card"
              style={{
                maxWidth: 540,
                margin: "48px auto",
                textAlign: "center",
                padding: 28,
              }}
            >
              <h2 style={{ margin: 0 }}>Welcome to TaskGraph</h2>
              <p style={{ color: "var(--text-muted)", margin: "6px 0 12px" }}>
                Create a project in the UI or let your AI coding agent plan one
                via <code>POST /graphql</code> using <code>planProject</code>.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setShowNewProject(true)}
                >
                  + Create First Project
                </button>
                <a className="btn" href="/graphql" target="_blank" rel="noreferrer">
                  Open GraphiQL
                </a>
              </div>
            </div>
          ) : view === "board" ? (
            <KanbanBoard
              activeSprint={activeSprint}
              issues={filteredIssues}
              allIssues={issues}
              epics={epics}
              onSelectIssue={(i) => setSelectedIssueId(i.id)}
              onMoveIssue={async (id, status, order) => {
                await moveIssue({ id, status, order });
                await loadWorkspace(activeProject.id);
              }}
            />
          ) : view === "planning" ? (
            <PlanningView
              projectId={activeProject.id}
              sprints={sprints}
              epics={epics}
              issues={filteredIssues}
              onSelectIssue={(i) => setSelectedIssueId(i.id)}
              onMoveIssue={async (id, status, sprintId, order) => {
                await moveIssue({ id, status, sprintId, order });
                await loadWorkspace(activeProject.id);
              }}
              onCreateSprint={async (input) => {
                await createSprint(input);
                await loadWorkspace(activeProject.id);
              }}
              onStartSprint={async (id) => {
                await startSprint(id);
                await loadWorkspace(activeProject.id);
                notify("Sprint started.");
              }}
              onCompleteSprint={async (id) => {
                await completeSprint(id);
                await loadWorkspace(activeProject.id);
                notify("Sprint completed.");
              }}
            />
          ) : (
            <EpicsView
              projectId={activeProject.id}
              epics={epics}
              issues={issues}
              onCreateEpic={async (input) => {
                await createEpic(input);
                await loadWorkspace(activeProject.id);
              }}
              onUpdateEpic={async (input) => {
                await updateEpic(input);
                await loadWorkspace(activeProject.id);
              }}
              onDeleteEpic={async (id) => {
                await deleteEpic(id);
                await loadWorkspace(activeProject.id);
              }}
              onFilterByEpic={(epicId) => {
                setEpicFilter(epicId);
                setView("board");
              }}
            />
          )}
        </main>
      </div>

      {selectedIssue && activeProject && (
        <IssueDrawer
          issue={selectedIssue}
          allIssues={issues}
          epics={epics}
          sprints={sprints}
          onClose={() => setSelectedIssueId(null)}
          onUpdate={async (input) => {
            await updateIssue(input);
            await loadWorkspace(activeProject.id);
          }}
          onComplete={async (args) => {
            const done = await completeIssue(args);
            await loadWorkspace(activeProject.id);
            notify(`Completed ${done.key}`);
          }}
          onDelete={async (id) => {
            await deleteIssue(id);
            setSelectedIssueId(null);
            await loadWorkspace(activeProject.id);
          }}
          onAddComment={async (args) => {
            return await addIssueComment(args);
          }}
        />
      )}

      {showNewProject && (
        <NewProjectModal
          onClose={() => setShowNewProject(false)}
          onCreate={async (input) => {
            const created = await createProject(input);
            await loadProjects();
            setSelectedProjectId(created.id);
            notify(`Created project ${created.key}`);
          }}
        />
      )}

      {showNewIssue && activeProject && (
        <NewIssueModal
          projectId={activeProject.id}
          epics={epics}
          sprints={sprints}
          defaultSprintId={activeSprint?.id ?? null}
          onClose={() => setShowNewIssue(false)}
          onCreate={async (input) => {
            const created = await createIssue(input);
            await loadWorkspace(activeProject.id);
            notify(`Created ${created.key}`);
          }}
        />
      )}

      {showBackup && (
        <BackupModal
          onClose={() => setShowBackup(false)}
          onImported={(msg) => {
            void loadProjects();
            if (selectedProjectId) void loadWorkspace(selectedProjectId);
            notify(msg);
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
