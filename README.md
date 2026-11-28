# TaskGraph — Local-First Project Planner & GraphQL Task Graph

A local-first, single-user Project Planner web app and GraphQL API built with **Bun 1.4+**, **PostgreSQL** (`Bun.SQL`), **GraphQL Yoga**, and **React + TypeScript + Vite**. Designed so both a human in the browser and AI coding agents over GraphQL can plan projects, epics, sprints, and dependency-aware issues and execute tasks one by one.

---

## Quick Start

### Prerequisites
- [Bun](https://bun.com/) `>= 1.4`
- PostgreSQL `>= 14` (running locally, with `psql` and `pg_dump` in `PATH`)

### Setup & Run
```bash
# 1. Install dependencies
bun install

# 2. Configure environment (optional — .env is pre-created from .env.example)
cp .env.example .env

# 3. Build the React frontend into dist/
bun run build

# 4. Start the server on http://127.0.0.1:4321 (auto-creates DB & runs migrations)
bun run start
```

For hot-reload development (Bun `--watch` API on `:4321` + Vite HMR UI on `:5173`):
```bash
bun run dev
```

Run integration tests (requires PostgreSQL running):
```bash
bun test
```

CLI database backup & restore:
```bash
bun run db:backup [output-path.sql]
bun run db:restore <path-to-backup.sql>
```

### macOS Menu Bar App (`TaskGraph.app`, Click-to-Start)
If you want a clickable Desktop app and a macOS top menu bar indicator (no login autostart) to start, monitor, and stop the server from anywhere:

1. **Configure `.env`**:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` if you need custom PostgreSQL credentials (`DATABASE_URL` or `PGUSER`/`PGPASSWORD`) or a custom `PORT`. Optionally set `TASKGRAPH_PROJECT_DIR` and `TASKGRAPH_BUN_PATH` (otherwise `build_app.sh` automatically detects your cloned repo path and `bun` binary).
2. **Build the frontend and macOS app**:
   ```bash
   bun install
   bun run build
   bun run macos:app
   ```
   This compiles `macos/TaskGraphMenu.swift` and installs `~/Desktop/TaskGraph.app` (you can also pass a custom destination path: `bash macos/build_app.sh /Applications/TaskGraph.app`).
3. **Run & Control**:
   - Double-click **`TaskGraph.app`** on your Desktop to start the server (`bun run start`) and show **`TaskGraph: Running`** in your macOS top menu bar.
   - Click the top bar icon anytime to **Stop Server**, **Restart Server**, **Start Server**, **Open Web UI**, **Open GraphiQL Explorer**, or **View Error Log**.
   - Choosing **Quit TaskGraph** from the top bar cleanly stops the server process.

---

## Endpoints
- `GET /` — React SPA (installable via browser **"Add to Dock"** using `/manifest.webmanifest`)
- `POST /graphql` & `GET /graphql` — GraphQL API + GraphiQL Explorer (introspection enabled)
- `GET /schema.graphql` — Full GraphQL SDL (`text/plain`) for instant AI agent discovery
- `GET /health` — Health check (`{ ok: true, db: "connected" }`)
- `GET /events` — Server-Sent Events stream notifying the UI on every GraphQL mutation / import
- `GET /api/export/json` — Download versioned JSON backup (`local-planner-backup-YYYY-MM-DD.json`)
- `POST /api/import/json` — Transactional JSON restore (`MERGE` or `REPLACE_ALL`)
- `GET /api/export/sql` — Stream native `pg_dump --no-owner --no-acl --clean --if-exists` `.sql` dump

---

## Implemented Features

### Runtime, Server & Database
- [x] Bun 1.4.5 runtime (`package.json` scripts for `dev`, `build`, `start`, `test`, `db:backup`, `db:restore`)
- [x] HTTP server bound strictly to `127.0.0.1` (configurable `PORT` via `.env` / environment)
- [x] PostgreSQL connection via native `Bun.SQL` supporting `DATABASE_URL` or discrete `PGHOST`/`PGPORT`/`PGUSER`/`PGPASSWORD`/`PGDATABASE`
- [x] Automatic database creation (on `3D000`) and versioned SQL migrations (`_migrations` tracking)
- [x] Live Server-Sent Events (`GET /events`) updating the UI automatically when agents or tabs mutate data

### GraphQL API & Agent Orchestration
- [x] `graphql-yoga` server with GraphQL Introspection, GraphiQL UI, and `GET /schema.graphql` SDL endpoint
- [x] Core domain entities: `Project`, `Epic`, `Sprint`, `Issue`, `IssueDependency`, `IssueComment`
- [x] Full CRUD queries and mutations for Projects, Epics, Sprints, Issues, and Comments (`USER` / `AGENT`)
- [x] `planProject` atomic transactional mutation (upsert project by `key` or `repoPath`, epics, optional sprint, ordered issues, acceptance criteria, target files, and `blockedByRefs`/`blockedByIds`)
- [x] Dependency-aware `nextReadyIssue` query (prioritizes active sprint, then priority `P0`–`P3`, then `order`, only when all `blockedByIds` are `DONE`)
- [x] Atomic `claimNextIssue` mutation using `FOR UPDATE OF i SKIP LOCKED` to prevent double-claiming
- [x] `completeIssue` mutation recording `verificationNotes` and `commitSha`
- [x] `moveIssue` mutation preserving or clearing `sprintId`, updating `status` and `order`

### Backup & Machine Migration
- [x] Portable JSON snapshot export (`GET /api/export/json` & GraphQL `exportBackup`)
- [x] Transactional JSON import (`POST /api/import/json` & GraphQL `importBackup`) with `MERGE` and `REPLACE_ALL` modes
- [x] Streaming PostgreSQL SQL dump (`GET /api/export/sql`) via `pg_dump`
- [x] CLI `db:backup` and `db:restore` scripts
- [x] In-app **Export / Import DB** modal for one-click `.json` / `.sql` downloads and `.json` restore

### Web UI & PWA
- [x] Clean dark UI with macOS Dock app web manifest (`manifest.webmanifest` + SVG icon)
- [x] Left sidebar project switcher (`key`, `name`, `repoPath`), `+ New Project`, and live SSE connection badge
- [x] **Active Sprint Kanban Board** (`TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`, `BLOCKED`) with drag-and-drop reordering and epic/priority/blocked badges
- [x] **Backlog & Sprint Planning View** with Sprint/Epic grouping, drag-and-drop sprint scheduling, and Start/Complete Sprint actions
- [x] **Epics Overview** with completion progress bars (`done / total`), status controls, and board filtering
- [x] **Issue Detail Drawer** with Markdown description edit/preview, interactive acceptance criteria checklist, `blockedBy` dependency editor, target files, verification notes, commit SHA, and `USER`/`AGENT` comments
- [x] Keyboard shortcuts (`/` search, `1`/`2`/`3` view switch, `n` new issue, `Esc` close modals/drawer)
- [x] `bun test` integration suite covering `planProject`, dependency-aware `nextReadyIssue`/`claimNextIssue`, `completeIssue`, and JSON export → wipe → import round-trip
- [x] Portable macOS Menu Bar app (`TaskGraph.app` via `bun run macos:app`) reading `.env` / build-time repo path & `PORT` for click-to-start and top-bar stop/restart control

---

## Suggested & Future Features

### Agent & Automation Capabilities
- [ ] **Built-in MCP Server (`POST /mcp` or stdio)**: Expose `plan_project`, `claim_next_issue`, `complete_issue`, and `add_issue_comment` natively as Model Context Protocol tools alongside GraphQL
- [ ] **Git Repository Integration**: Inspect `repoPath` directly to auto-fill `commitSha` from `git rev-parse`, validate `targetFiles` exist, and show branch/diff status inside the Issue Drawer
- [ ] **Dependency Cycle Detection & DAG Visualization**: Reject circular `blockedBy` chains on write and add an interactive Task Graph / DAG view showing critical paths
- [ ] **Agent Run Log / Heartbeat & Lease Timeout**: Track which agent claimed an issue, heartbeat timestamps, and automatic stale-claim recovery if an agent crashes mid-task

### Planning & Workflow Enhancements
- [ ] **Command Palette (`Cmd+K`)**: Quick-jump across projects, issues by key, views, and actions from anywhere
- [ ] **Subtasks & Issue Templates**: Lightweight checklist subtasks or reusable templates for recurring workflows (bugfix, feature, refactor)
- [ ] **Cross-Project "Today / All Active" View**: Unified board or queue across all local repositories to pick the next task globally
- [ ] **Sprint Velocity & Burndown Stats**: Simple completion metrics and cycle-time summary on completed sprints
- [ ] **Automated Scheduled Backups**: Optional background cron exporting `.json` / `.sql` snapshots to a configured local/cloud-synced folder (e.g. iCloud Drive / Dropbox)
- [ ] **Light / High-Contrast Theme Toggle & Mobile Polish**: User-selectable theme preference alongside the default dark mode
