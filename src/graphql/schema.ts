export const schemaSDL = /* GraphQL */ `
  enum EpicStatus {
    OPEN
    IN_PROGRESS
    DONE
  }

  enum SprintStatus {
    PLANNED
    ACTIVE
    COMPLETED
  }

  enum IssueStatus {
    BACKLOG
    TODO
    IN_PROGRESS
    IN_REVIEW
    DONE
    BLOCKED
  }

  enum Priority {
    P0
    P1
    P2
    P3
  }

  enum CommentAuthor {
    USER
    AGENT
  }

  enum ImportMode {
    MERGE
    REPLACE_ALL
  }

  type Project {
    id: ID!
    key: String!
    name: String!
    description: String!
    repoPath: String
    gitRemote: String
    issueSeq: Int!
    createdAt: String!
    updatedAt: String!
    epics: [Epic!]!
    sprints: [Sprint!]!
    activeSprint: Sprint
    issues(sprintId: ID, epicId: ID, status: IssueStatus): [Issue!]!
  }

  type Epic {
    id: ID!
    projectId: ID!
    title: String!
    description: String!
    color: String!
    status: EpicStatus!
    createdAt: String!
    issues: [Issue!]!
    doneCount: Int!
    totalCount: Int!
  }

  type Sprint {
    id: ID!
    projectId: ID!
    name: String!
    goal: String!
    status: SprintStatus!
    startDate: String
    endDate: String
    createdAt: String!
    issues: [Issue!]!
  }

  type Issue {
    id: ID!
    key: String!
    projectId: ID!
    epicId: ID
    sprintId: ID
    title: String!
    description: String!
    acceptanceCriteria: [String!]!
    targetFiles: [String!]!
    blockedByIds: [ID!]!
    status: IssueStatus!
    priority: Priority!
    order: Float!
    verificationNotes: String
    commitSha: String
    createdAt: String!
    updatedAt: String!
    epic: Epic
    sprint: Sprint
    blockedBy: [Issue!]!
    blocks: [Issue!]!
    comments: [IssueComment!]!
  }

  type IssueComment {
    id: ID!
    issueId: ID!
    author: CommentAuthor!
    body: String!
    createdAt: String!
  }

  type PlanProjectResult {
    project: Project!
    epics: [Epic!]!
    sprint: Sprint
    issues: [Issue!]!
  }

  type ImportResult {
    ok: Boolean!
    mode: ImportMode!
    projectsImported: Int!
    epicsImported: Int!
    sprintsImported: Int!
    issuesImported: Int!
    dependenciesImported: Int!
    commentsImported: Int!
  }

  input CreateProjectInput {
    key: String!
    name: String!
    description: String
    repoPath: String
    gitRemote: String
  }

  input UpdateProjectInput {
    id: ID!
    key: String
    name: String
    description: String
    repoPath: String
    gitRemote: String
  }

  input CreateEpicInput {
    projectId: ID!
    title: String!
    description: String
    color: String
    status: EpicStatus
  }

  input UpdateEpicInput {
    id: ID!
    title: String
    description: String
    color: String
    status: EpicStatus
  }

  input CreateSprintInput {
    projectId: ID!
    name: String!
    goal: String
    status: SprintStatus
    startDate: String
    endDate: String
  }

  input UpdateSprintInput {
    id: ID!
    name: String
    goal: String
    status: SprintStatus
    startDate: String
    endDate: String
  }

  input CreateIssueInput {
    projectId: ID!
    epicId: ID
    sprintId: ID
    title: String!
    description: String
    acceptanceCriteria: [String!]
    targetFiles: [String!]
    blockedByIds: [ID!]
    status: IssueStatus
    priority: Priority
    order: Float
  }

  input UpdateIssueInput {
    id: ID!
    epicId: ID
    sprintId: ID
    title: String
    description: String
    acceptanceCriteria: [String!]
    targetFiles: [String!]
    blockedByIds: [ID!]
    status: IssueStatus
    priority: Priority
    order: Float
    verificationNotes: String
    commitSha: String
  }

  input PlanEpicInput {
    ref: String
    title: String!
    description: String
    color: String
    status: EpicStatus
  }

  input PlanSprintInput {
    name: String!
    goal: String
    status: SprintStatus
    startDate: String
    endDate: String
  }

  input PlanIssueInput {
    ref: String
    epicRef: String
    epicTitle: String
    epicId: ID
    title: String!
    description: String
    acceptanceCriteria: [String!]
    targetFiles: [String!]
    blockedByRefs: [String!]
    blockedByIds: [ID!]
    status: IssueStatus
    priority: Priority
    order: Float
    assignToSprint: Boolean
  }

  input PlanProjectInput {
    key: String!
    name: String!
    description: String
    repoPath: String
    gitRemote: String
    epics: [PlanEpicInput!]
    sprint: PlanSprintInput
    issues: [PlanIssueInput!]
  }

  type Query {
    projects: [Project!]!
    project(id: ID, key: String, repoPath: String): Project
    epics(projectId: ID!): [Epic!]!
    sprints(projectId: ID!): [Sprint!]!
    activeSprint(projectId: ID!): Sprint
    issues(
      projectId: ID!
      sprintId: ID
      epicId: ID
      status: IssueStatus
    ): [Issue!]!
    issue(id: ID, key: String): Issue
    nextReadyIssue(projectId: ID!): Issue
    exportBackup: String!
  }

  type Mutation {
    createProject(input: CreateProjectInput!): Project!
    updateProject(input: UpdateProjectInput!): Project!
    deleteProject(id: ID!): Boolean!

    createEpic(input: CreateEpicInput!): Epic!
    updateEpic(input: UpdateEpicInput!): Epic!
    deleteEpic(id: ID!): Boolean!

    createSprint(input: CreateSprintInput!): Sprint!
    updateSprint(input: UpdateSprintInput!): Sprint!
    deleteSprint(id: ID!): Boolean!
    startSprint(id: ID!): Sprint!
    completeSprint(id: ID!): Sprint!

    createIssue(input: CreateIssueInput!): Issue!
    updateIssue(input: UpdateIssueInput!): Issue!
    deleteIssue(id: ID!): Boolean!
    moveIssue(
      id: ID!
      status: IssueStatus
      sprintId: ID
      order: Float
    ): Issue!

    addIssueComment(
      issueId: ID!
      author: CommentAuthor!
      body: String!
    ): IssueComment!

    planProject(input: PlanProjectInput!): PlanProjectResult!
    claimNextIssue(projectId: ID!): Issue
    completeIssue(
      id: ID!
      verificationNotes: String
      commitSha: String
    ): Issue!

    importBackup(json: String!, mode: ImportMode!): ImportResult!
  }
`;
