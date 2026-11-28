export type EpicStatus = "OPEN" | "IN_PROGRESS" | "DONE";
export type SprintStatus = "PLANNED" | "ACTIVE" | "COMPLETED";
export type IssueStatus =
  | "BACKLOG"
  | "TODO"
  | "IN_PROGRESS"
  | "IN_REVIEW"
  | "DONE"
  | "BLOCKED";
export type Priority = "P0" | "P1" | "P2" | "P3";
export type CommentAuthor = "USER" | "AGENT";
export type ViewMode = "board" | "planning" | "epics";

export interface Project {
  id: string;
  key: string;
  name: string;
  description: string;
  repoPath: string | null;
  gitRemote: string | null;
  issueSeq: number;
  createdAt: string;
  updatedAt: string;
}

export interface Epic {
  id: string;
  projectId: string;
  title: string;
  description: string;
  color: string;
  status: EpicStatus;
  createdAt: string;
}

export interface Sprint {
  id: string;
  projectId: string;
  name: string;
  goal: string;
  status: SprintStatus;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
}

export interface IssueComment {
  id: string;
  issueId: string;
  author: CommentAuthor;
  body: string;
  createdAt: string;
}

export interface Issue {
  id: string;
  key: string;
  projectId: string;
  epicId: string | null;
  sprintId: string | null;
  title: string;
  description: string;
  acceptanceCriteria: string[];
  targetFiles: string[];
  blockedByIds: string[];
  status: IssueStatus;
  priority: Priority;
  order: number;
  verificationNotes: string | null;
  commitSha: string | null;
  createdAt: string;
  updatedAt: string;
  comments?: IssueComment[];
}

export const BOARD_COLUMNS: Array<{
  status: IssueStatus;
  label: string;
  accent: string;
}> = [
  { status: "TODO", label: "To Do", accent: "#64748b" },
  { status: "IN_PROGRESS", label: "In Progress", accent: "#3b82f6" },
  { status: "IN_REVIEW", label: "In Review", accent: "#a855f7" },
  { status: "DONE", label: "Done", accent: "#10b981" },
  { status: "BLOCKED", label: "Blocked", accent: "#ef4444" },
];

export const ALL_STATUSES: IssueStatus[] = [
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "IN_REVIEW",
  "DONE",
  "BLOCKED",
];

export const PRIORITIES: Priority[] = ["P0", "P1", "P2", "P3"];
