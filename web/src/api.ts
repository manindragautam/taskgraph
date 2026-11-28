import type {
  CommentAuthor,
  Epic,
  EpicStatus,
  Issue,
  IssueComment,
  IssueStatus,
  Priority,
  Project,
  Sprint,
  SprintStatus,
} from "./types";

async function gql<T>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch("/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e: { message: string }) => e.message).join("; "));
  }
  return json.data as T;
}

export const ISSUE_FIELDS = `
  id
  key
  projectId
  epicId
  sprintId
  title
  description
  acceptanceCriteria
  targetFiles
  blockedByIds
  status
  priority
  order
  verificationNotes
  commitSha
  createdAt
  updatedAt
`;

export async function fetchProjects(): Promise<Project[]> {
  const data = await gql<{ projects: Project[] }>(`
    query {
      projects {
        id key name description repoPath gitRemote issueSeq createdAt updatedAt
      }
    }
  `);
  return data.projects;
}

export async function fetchProjectWorkspace(projectId: string): Promise<{
  epics: Epic[];
  sprints: Sprint[];
  issues: Issue[];
}> {
  const data = await gql<{
    epics: Epic[];
    sprints: Sprint[];
    issues: Issue[];
  }>(
    `
    query Workspace($projectId: ID!) {
      epics(projectId: $projectId) {
        id projectId title description color status createdAt
      }
      sprints(projectId: $projectId) {
        id projectId name goal status startDate endDate createdAt
      }
      issues(projectId: $projectId) {
        ${ISSUE_FIELDS}
      }
    }
  `,
    { projectId },
  );
  return data;
}

export async function fetchIssueComments(issueId: string): Promise<IssueComment[]> {
  const data = await gql<{ issue: { comments: IssueComment[] } | null }>(
    `
    query IssueComments($id: ID!) {
      issue(id: $id) {
        comments {
          id issueId author body createdAt
        }
      }
    }
  `,
    { id: issueId },
  );
  return data.issue?.comments ?? [];
}

export async function createProject(input: {
  key: string;
  name: string;
  description?: string;
  repoPath?: string;
  gitRemote?: string;
}): Promise<Project> {
  const data = await gql<{ createProject: Project }>(
    `
    mutation CreateProject($input: CreateProjectInput!) {
      createProject(input: $input) {
        id key name description repoPath gitRemote issueSeq createdAt updatedAt
      }
    }
  `,
    { input },
  );
  return data.createProject;
}

export async function createEpic(input: {
  projectId: string;
  title: string;
  description?: string;
  color?: string;
  status?: EpicStatus;
}): Promise<Epic> {
  const data = await gql<{ createEpic: Epic }>(
    `
    mutation CreateEpic($input: CreateEpicInput!) {
      createEpic(input: $input) {
        id projectId title description color status createdAt
      }
    }
  `,
    { input },
  );
  return data.createEpic;
}

export async function updateEpic(input: {
  id: string;
  title?: string;
  description?: string;
  color?: string;
  status?: EpicStatus;
}): Promise<Epic> {
  const data = await gql<{ updateEpic: Epic }>(
    `
    mutation UpdateEpic($input: UpdateEpicInput!) {
      updateEpic(input: $input) {
        id projectId title description color status createdAt
      }
    }
  `,
    { input },
  );
  return data.updateEpic;
}

export async function deleteEpic(id: string): Promise<boolean> {
  const data = await gql<{ deleteEpic: boolean }>(
    `mutation DeleteEpic($id: ID!) { deleteEpic(id: $id) }`,
    { id },
  );
  return data.deleteEpic;
}

export async function createSprint(input: {
  projectId: string;
  name: string;
  goal?: string;
  status?: SprintStatus;
}): Promise<Sprint> {
  const data = await gql<{ createSprint: Sprint }>(
    `
    mutation CreateSprint($input: CreateSprintInput!) {
      createSprint(input: $input) {
        id projectId name goal status startDate endDate createdAt
      }
    }
  `,
    { input },
  );
  return data.createSprint;
}

export async function startSprint(id: string): Promise<Sprint> {
  const data = await gql<{ startSprint: Sprint }>(
    `
    mutation StartSprint($id: ID!) {
      startSprint(id: $id) {
        id projectId name goal status startDate endDate createdAt
      }
    }
  `,
    { id },
  );
  return data.startSprint;
}

export async function completeSprint(id: string): Promise<Sprint> {
  const data = await gql<{ completeSprint: Sprint }>(
    `
    mutation CompleteSprint($id: ID!) {
      completeSprint(id: $id) {
        id projectId name goal status startDate endDate createdAt
      }
    }
  `,
    { id },
  );
  return data.completeSprint;
}

export async function createIssue(input: {
  projectId: string;
  epicId?: string | null;
  sprintId?: string | null;
  title: string;
  description?: string;
  acceptanceCriteria?: string[];
  targetFiles?: string[];
  blockedByIds?: string[];
  status?: IssueStatus;
  priority?: Priority;
}): Promise<Issue> {
  const data = await gql<{ createIssue: Issue }>(
    `
    mutation CreateIssue($input: CreateIssueInput!) {
      createIssue(input: $input) {
        ${ISSUE_FIELDS}
      }
    }
  `,
    { input },
  );
  return data.createIssue;
}

export async function updateIssue(input: {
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
  order?: number;
  verificationNotes?: string | null;
  commitSha?: string | null;
}): Promise<Issue> {
  const data = await gql<{ updateIssue: Issue }>(
    `
    mutation UpdateIssue($input: UpdateIssueInput!) {
      updateIssue(input: $input) {
        ${ISSUE_FIELDS}
      }
    }
  `,
    { input },
  );
  return data.updateIssue;
}

export async function moveIssue(args: {
  id: string;
  status?: IssueStatus;
  sprintId?: string | null;
  order?: number;
}): Promise<Issue> {
  const data = await gql<{ moveIssue: Issue }>(
    `
    mutation MoveIssue($id: ID!, $status: IssueStatus, $sprintId: ID, $order: Float) {
      moveIssue(id: $id, status: $status, sprintId: $sprintId, order: $order) {
        ${ISSUE_FIELDS}
      }
    }
  `,
    args,
  );
  return data.moveIssue;
}

export async function deleteIssue(id: string): Promise<boolean> {
  const data = await gql<{ deleteIssue: boolean }>(
    `mutation DeleteIssue($id: ID!) { deleteIssue(id: $id) }`,
    { id },
  );
  return data.deleteIssue;
}

export async function claimNextIssue(projectId: string): Promise<Issue | null> {
  const data = await gql<{ claimNextIssue: Issue | null }>(
    `
    mutation ClaimNext($projectId: ID!) {
      claimNextIssue(projectId: $projectId) {
        ${ISSUE_FIELDS}
      }
    }
  `,
    { projectId },
  );
  return data.claimNextIssue;
}

export async function completeIssue(args: {
  id: string;
  verificationNotes?: string;
  commitSha?: string;
}): Promise<Issue> {
  const data = await gql<{ completeIssue: Issue }>(
    `
    mutation CompleteIssue($id: ID!, $verificationNotes: String, $commitSha: String) {
      completeIssue(id: $id, verificationNotes: $verificationNotes, commitSha: $commitSha) {
        ${ISSUE_FIELDS}
      }
    }
  `,
    args,
  );
  return data.completeIssue;
}

export async function addIssueComment(args: {
  issueId: string;
  author: CommentAuthor;
  body: string;
}): Promise<IssueComment> {
  const data = await gql<{ addIssueComment: IssueComment }>(
    `
    mutation AddComment($issueId: ID!, $author: CommentAuthor!, $body: String!) {
      addIssueComment(issueId: $issueId, author: $author, body: $body) {
        id issueId author body createdAt
      }
    }
  `,
    args,
  );
  return data.addIssueComment;
}

export async function importJsonSnapshot(
  backup: unknown,
  mode: "MERGE" | "REPLACE_ALL",
) {
  const res = await fetch("/api/import/json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, backup }),
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || "Import failed");
  }
  return json as {
    ok: boolean;
    mode: string;
    projectsImported: number;
    epicsImported: number;
    sprintsImported: number;
    issuesImported: number;
    dependenciesImported: number;
    commentsImported: number;
  };
}
