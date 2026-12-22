import { routePolicy, type RouteScope } from "./routePolicy.js";
import { BriefOpsError } from "./errors.js";

export type HarnessTaskType =
  | "small-bug-fix"
  | "medium-feature"
  | "large-feature"
  | "refactor"
  | "dependency-upgrade"
  | "ui-change"
  | "test-repair"
  | "production-incident"
  | "documentation-task"
  | "architecture-decision"
  | "exploratory-research"
  | "code-review"
  | "release-preparation";

export type HarnessRoute = {
  taskType: HarnessTaskType;
  label: string;
  spec: string;
  plan: string;
  goalLedger: string;
  findings: string;
  verification: string;
  memoryUpdate: string;
  artifacts: string[];
  exitCriteria: string[];
  finalResponse: string[];
};

export type HarnessRouteResult = ReturnType<typeof routePolicy> & {
  task: string;
  route: HarnessRoute | null;
  requestedType?: HarnessTaskType;
  inferred: boolean;
  signals: string[];
};

const routeTable: Record<HarnessTaskType, HarnessRoute> = {
  "small-bug-fix": {
    taskType: "small-bug-fix",
    label: "Small bug fix",
    spec: "No",
    plan: "Light",
    goalLedger: "Optional",
    findings: "Yes if debugging",
    verification: "Level 2 targeted test",
    memoryUpdate: "Work log",
    artifacts: ["work log", "targeted verification evidence"],
    exitCriteria: [
      "Root cause or bounded symptom is understood.",
      "Patch is scoped to the failing behavior.",
      "Targeted verification passes or the limitation is explicit."
    ],
    finalResponse: ["changed behavior", "files changed", "targeted verification", "residual risk"]
  },
  "medium-feature": {
    taskType: "medium-feature",
    label: "Medium feature",
    spec: "Light",
    plan: "Yes",
    goalLedger: "Yes",
    findings: "Optional",
    verification: "Level 2 or 3 based on surface area",
    memoryUpdate: "Work log plus decisions",
    artifacts: ["brief spec", "plan", "goal ledger", "verification evidence"],
    exitCriteria: [
      "Acceptance criteria are explicit.",
      "Implementation follows repo conventions.",
      "Relevant tests or checks pass."
    ],
    finalResponse: ["summary", "files changed", "acceptance coverage", "verification", "risks"]
  },
  "large-feature": {
    taskType: "large-feature",
    label: "Large feature",
    spec: "Yes",
    plan: "Yes",
    goalLedger: "Yes",
    findings: "Yes",
    verification: "Level 3 full project verification",
    memoryUpdate: "Decision, project state, handoff",
    artifacts: ["spec", "plan", "tasks", "goal ledger", "findings log", "handoff"],
    exitCriteria: [
      "Spec and task decomposition exist.",
      "All blocking findings are resolved.",
      "Full relevant project verification has evidence."
    ],
    finalResponse: ["feature outcome", "files changed", "verification evidence", "open risks", "handoff"]
  },
  refactor: {
    taskType: "refactor",
    label: "Refactor",
    spec: "No unless behavior changes",
    plan: "Yes",
    goalLedger: "Yes for multi-file",
    findings: "Optional",
    verification: "Level 3 regression verification",
    memoryUpdate: "Work log plus decision if architecture changes",
    artifacts: ["scope boundary", "risk notes", "goal ledger", "regression evidence"],
    exitCriteria: [
      "Behavior-preservation boundary is clear.",
      "Diff is incremental and reviewable.",
      "Regression checks cover touched behavior."
    ],
    finalResponse: ["refactor scope", "behavior preserved", "verification", "risks"]
  },
  "dependency-upgrade": {
    taskType: "dependency-upgrade",
    label: "Dependency upgrade",
    spec: "No",
    plan: "Yes",
    goalLedger: "Yes",
    findings: "Yes if breakage appears",
    verification: "Level 3 full project verification",
    memoryUpdate: "Decision plus work log",
    artifacts: ["upgrade plan", "compatibility notes", "verification evidence"],
    exitCriteria: [
      "Upgrade scope and migration notes are recorded.",
      "Lockfile/package changes are intentional.",
      "Build, tests, and relevant runtime checks pass."
    ],
    finalResponse: ["dependency changes", "migration notes", "verification", "known risks"]
  },
  "ui-change": {
    taskType: "ui-change",
    label: "UI change",
    spec: "Light",
    plan: "Light",
    goalLedger: "Optional",
    findings: "Yes for visual defects",
    verification: "Level 4 visual evidence",
    memoryUpdate: "Work log, decision if design pattern changes",
    artifacts: ["visual target", "screenshot or render evidence", "verification notes"],
    exitCriteria: [
      "UI renders in its natural environment.",
      "Responsive or target viewport behavior is inspected.",
      "Visual evidence backs the completion claim."
    ],
    finalResponse: ["UI outcome", "files changed", "visual evidence", "remaining visual risk"]
  },
  "test-repair": {
    taskType: "test-repair",
    label: "Test repair",
    spec: "No",
    plan: "Light",
    goalLedger: "Optional",
    findings: "Yes if failure cause is uncertain",
    verification: "Level 2 targeted test",
    memoryUpdate: "Work log",
    artifacts: ["failure reproduction", "targeted test output"],
    exitCriteria: [
      "Failure is reproduced or clearly explained.",
      "The test now asserts intended behavior.",
      "Targeted test command passes."
    ],
    finalResponse: ["failure fixed", "tests changed", "verification", "risk of brittleness"]
  },
  "production-incident": {
    taskType: "production-incident",
    label: "Production incident",
    spec: "No",
    plan: "Incident plan",
    goalLedger: "Yes",
    findings: "Yes",
    verification: "Level 4 evidence-based verification",
    memoryUpdate: "Incident, decision, handoff",
    artifacts: ["incident log", "findings log", "mitigation evidence", "handoff"],
    exitCriteria: [
      "Impact and mitigation are explicit.",
      "Blocking findings are tracked.",
      "Verification evidence matches the incident risk."
    ],
    finalResponse: ["impact", "mitigation", "verification evidence", "follow-up risks"]
  },
  "documentation-task": {
    taskType: "documentation-task",
    label: "Documentation task",
    spec: "No",
    plan: "No or light",
    goalLedger: "No",
    findings: "No",
    verification: "Level 0 or 1 static inspection",
    memoryUpdate: "Work log only if durable",
    artifacts: ["doc diff", "link or render check if relevant"],
    exitCriteria: [
      "Docs match current behavior.",
      "Links, examples, or commands are checked when practical."
    ],
    finalResponse: ["doc change", "files changed", "inspection or skipped verification reason"]
  },
  "architecture-decision": {
    taskType: "architecture-decision",
    label: "Architecture decision",
    spec: "Yes",
    plan: "Yes",
    goalLedger: "Optional",
    findings: "Research findings",
    verification: "Level 1 source inspection",
    memoryUpdate: "Decision plus architecture memory",
    artifacts: ["decision record", "tradeoff table", "source evidence"],
    exitCriteria: [
      "Options and tradeoffs are explicit.",
      "Decision is grounded in repo constraints.",
      "Durable rationale is recorded."
    ],
    finalResponse: ["decision", "rationale", "sources", "follow-up implementation step"]
  },
  "exploratory-research": {
    taskType: "exploratory-research",
    label: "Exploratory research",
    spec: "No",
    plan: "Research plan",
    goalLedger: "Optional",
    findings: "Yes",
    verification: "Level 1 source inspection",
    memoryUpdate: "Findings or decision if durable",
    artifacts: ["source notes", "findings", "recommendation"],
    exitCriteria: [
      "Sources are inspected directly.",
      "Confirmed facts and interpretation are separated.",
      "Recommendation names uncertainty."
    ],
    finalResponse: ["findings", "sources", "recommendation", "open questions"]
  },
  "code-review": {
    taskType: "code-review",
    label: "Code review",
    spec: "No",
    plan: "Review plan",
    goalLedger: "Optional",
    findings: "Yes",
    verification: "Level 1 or 2 depending on reviewed change",
    memoryUpdate: "Known issue if durable",
    artifacts: ["findings log", "file and line evidence"],
    exitCriteria: [
      "Findings are actionable and severity-ordered.",
      "No open finding is hidden in the summary.",
      "Verification gaps are explicit."
    ],
    finalResponse: ["findings first", "open questions", "test gaps", "brief summary"]
  },
  "release-preparation": {
    taskType: "release-preparation",
    label: "Release preparation",
    spec: "No",
    plan: "Yes",
    goalLedger: "Yes",
    findings: "Yes",
    verification: "Level 4 evidence-based verification",
    memoryUpdate: "Project state plus handoff",
    artifacts: ["release checklist", "verification evidence", "handoff"],
    exitCriteria: [
      "Release checklist is complete or exceptions are approved.",
      "Build/test/audit evidence is recorded.",
      "Remaining risks and rollback notes are clear."
    ],
    finalResponse: ["release readiness", "checks run", "evidence", "remaining blockers"]
  }
};

const taskTypeAliases = new Map<string, HarnessTaskType>([
  ["bug", "small-bug-fix"], ["fix", "small-bug-fix"], ["small-bug", "small-bug-fix"],
  ["feature", "medium-feature"], ["dependency", "dependency-upgrade"], ["deps", "dependency-upgrade"],
  ["ui", "ui-change"], ["test", "test-repair"], ["incident", "production-incident"],
  ["docs", "documentation-task"], ["documentation", "documentation-task"],
  ["architecture", "architecture-decision"], ["adr", "architecture-decision"],
  ["research", "exploratory-research"], ["review", "code-review"], ["release", "release-preparation"]
]);

export function harnessRoutes(): HarnessRoute[] {
  return Object.values(routeTable);
}

export function normalizeHarnessTaskType(value: string): HarnessTaskType {
  const key = value.trim().toLowerCase().replace(/_/g, "-");
  if (Object.hasOwn(routeTable, key)) return key as HarnessTaskType;
  const taskType = taskTypeAliases.get(key);
  if (!taskType) {
    throw new BriefOpsError(`Unknown harness task type: ${value}`);
  }

  return taskType;
}

export function routeHarnessTask(options: RouteScope & {
  task?: string;
  taskType?: string;
}): HarnessRouteResult {
  const task = options.task ?? "";
  if (!task.trim() && options.taskType === undefined && options.state === undefined) {
    throw new BriefOpsError("Harness routing requires --type or --task.");
  }
  const taskType = options.taskType === undefined ? undefined : normalizeHarnessTaskType(options.taskType);
  const { status, policy } = routePolicy(options, taskType);
  return {
    task,
    status,
    policy,
    requestedType: taskType,
    route: status === "routed" && taskType ? routeTable[taskType] : null,
    inferred: false,
    signals: [status === "hold" ? `state: ${policy.state}` :
      taskType ? "explicit task type" : "structured task type required"]
  };
}

// Avoid sending the prompt and multi-section checklist back into the host's context.
export function compactHarnessRoute(result: HarnessRouteResult) {
  const { status, route, policy } = result;
  return {
    status,
    taskType: route?.taskType ?? null,
    policy,
    verification: route?.verification
  };
}

export function renderHarnessRoute(result: HarnessRouteResult): string {
  const { route, policy } = result;
  const header = [
    "# BriefOps Harness Route",
    "",
    `Status: ${result.status}`,
    `Mode: ${policy.mode}`,
    `State: ${policy.state}`,
    `Export policy: ${policy.exportPolicy}`,
    ...(policy.project ? [`Project: ${policy.project}`] : []),
    ...(policy.worker ? [`Worker: ${policy.worker}`] : []),
    `Denied: ${policy.deny.join(", ") || "none specified"}`,
    "No execution or permission is granted by routing."
  ];
  if (!route) {
    return [...header, "", result.status === "hold"
      ? "Resolve the scope or evidence issue before proceeding."
      : "Supply --type from the current request. See briefops harness matrix.", ""].join("\n");
  }
  return [
    ...header,
    "",
    ...(result.task ? [`Task: ${result.task}`] : []),
    `Route: ${route.label}`,
    `Signals: ${result.signals.join(", ")}`,
    "",
    "## Workflow Depth",
    "",
    `- Spec: ${route.spec}`,
    `- Plan: ${route.plan}`,
    `- Goal ledger: ${route.goalLedger}`,
    `- Findings: ${route.findings}`,
    `- Verification: ${route.verification}`,
    `- Memory update: ${route.memoryUpdate}`,
    "",
    "## Required Artifacts",
    "",
    ...route.artifacts.map(artifact => `- ${artifact}`),
    "",
    "## Exit Criteria",
    "",
    ...route.exitCriteria.map(criterion => `- ${criterion}`),
    "",
    "## Final Response Must Include",
    "",
    ...route.finalResponse.map(item => `- ${item}`),
    ""
  ].join("\n");
}
