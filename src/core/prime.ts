import { compactPrime } from "./compactPrime.js";
import { BriefOpsError } from "./errors.js";
import { routeHarnessTask } from "./harness.js";
import { normalizeCodexMode } from "./modelContract.js";
import { actions, normalizeDenials } from "./routePolicy.js";
import { selectImplicitWorker } from "./workerSelection.js";
import { inspectContinuityHealth } from "./continuity.js";
import {
  filterMemoryForExport,
  normalizeExportPolicy,
  sharedOnlyOmissionNote,
  type ExportPolicy
} from "./exportPolicy.js";
import { getInboxSummary } from "./inbox.js";
import { currentWorkLogContinuity, listWorkLogs } from "./log.js";
import { formatMemoryItem, selectContinuityContext } from "./memory.js";
import { normalizeName, workspacePaths } from "./paths.js";
import { estimateTokens, tokenTrimSuffix, truncateToTokenBudget } from "./tokens.js";
import { readWorker } from "./worker.js";
import { pathExists } from "./storage.js";

export type PrimeContextOptions = {
  cwd?: string;
  worker?: string;
  project?: string;
  task?: string;
  maxTokens?: number;
  format?: "markdown" | "codex" | "json";
  taskType?: string;
  mode?: string;
  state?: string;
  deny?: string[];
  strictBudget?: boolean;
  exportPolicy?: ExportPolicy;
};

export type PrimeContextResult = {
  status: "ready" | "attention-required" | "setup-required";
  content: string;
  tokens: number;
  warnings: string[];
};

function quote(value: string): string {
  return `"${value.replace(/(["\\$`])/g, "\\$1")}"`;
}

function unique(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}

function renderList(values: string[], empty: string, limit: number): string {
  const items = unique(values).slice(0, limit);
  return items.length > 0 ? items.map((item) => `- ${item}`).join("\n") : empty;
}

function setupRequiredContent(maxTokens: number): PrimeContextResult {
  const content = truncateToTokenBudget(
    [
      "# BriefOps Prime Context",
      "",
      "Status: setup-required",
      "",
      "No `.briefops` workspace was found here.",
      "",
      "In the project root, start a local workspace without changing editor instructions.",
      "",
      "```bash",
      "briefops setup",
      "```",
      ""
    ].join("\n"),
    maxTokens
  ).text;

  return {
    status: "setup-required",
    content,
    tokens: estimateTokens(content),
    warnings: ["BriefOps workspace not found."]
  };
}

function attentionRequiredContent(options: {
  task: string;
  maxTokens: number;
  workers?: string[];
  reason: string;
}): PrimeContextResult {
  const workerList =
    !options.workers ? "- Check available workers locally." : options.workers.length > 0
      ? options.workers.map((worker) => `- ${worker}`).join("\n")
      : "- No active workers found.";
  const content = truncateToTokenBudget(
    [
      "# BriefOps Prime Context",
      "",
      "Status: attention-required",
      "",
      "## Current Task",
      "",
      options.task,
      "",
      "## Reason",
      "",
      options.reason,
      "",
      "## Available Workers",
      "",
      workerList,
      "",
      "## Recommended Commands",
      "",
      "```bash",
      "briefops worker list",
      "briefops worker use <worker>",
      "```",
      "",
      "## Token Budget",
      "",
      `- Maximum: ${options.maxTokens}`,
      ""
    ].join("\n"),
    options.maxTokens
  ).text;

  return {
    status: "attention-required",
    content,
    tokens: estimateTokens(content),
    warnings: [options.reason]
  };
}

export async function primeContext(options: PrimeContextOptions = {}): Promise<PrimeContextResult> {
  const cwd = options.cwd ?? process.cwd();
  const maxTokens = options.maxTokens ?? 800;
  const task = options.task?.trim() || "No current task provided.";
  const format = options.format ?? "markdown";
  const exportPolicy = normalizeExportPolicy(options.exportPolicy);
  const json = format === "json";
  const strict = Boolean(options.strictBudget);
  if (strict && !json) throw new BriefOpsError("--strict-budget requires --format json.");
  if (!json && (options.taskType !== undefined || options.state !== undefined)) {
    throw new BriefOpsError("--type and --state on prime require --format json.");
  }
  const requestedMode = normalizeCodexMode(options.mode);
  const requestedDeny = normalizeDenials(options.deny);
  const routing = options.taskType !== undefined || options.state !== undefined
    ? routeHarnessTask({ ...options, task: options.task, taskType: options.taskType })
    : undefined;
  const locked = { mode: "plan", deny: [...actions], grants: [], exportPolicy };
  const stop = (reason: string) =>
    compactPrime("attention-required", { reason, ...locked }, maxTokens, strict);
  if (routing && !routing.route) return stop(routing.status === "hold" ? routing.policy.state : "needs-intent");

  if (!(await pathExists(workspacePaths(cwd).root))) {
    if (json) return compactPrime("setup-required", locked, maxTokens, strict);
    return setupRequiredContent(maxTokens);
  }

  const shared = exportPolicy === "shared-only";
  const requestedWorker = options.worker ? normalizeName(options.worker) : undefined;
  const requestedProject = options.project ? normalizeName(options.project) : undefined;
  const selection = requestedWorker
    ? { worker: await readWorker(cwd, requestedWorker), activeNames: undefined }
    : await selectImplicitWorker(cwd);
  const worker = selection.worker;
  const projectMismatch = !requestedWorker && requestedProject && worker && requestedProject !== worker.project;
  if (!worker || worker.status !== "active" || (requestedWorker && requestedWorker !== worker.name) || projectMismatch) {
    if (json) return stop("worker-selection");
    return attentionRequiredContent({
      task, maxTokens,
      workers: shared || projectMismatch ? undefined : selection.activeNames,
      reason: projectMismatch
        ? "Pass both --worker and --project to use a different project."
        : "Select an active worker before priming context."
    });
  }

  const workerName = normalizeName(worker.name);
  const project = requestedProject ?? (worker.project ? normalizeName(worker.project) : undefined);
  const visibleWorker = !shared || options.worker ? workerName : undefined;
  // A named worker has always exposed its canonical project ID in shared briefs.
  const visibleProject = !shared || requestedProject || requestedWorker ? project : undefined;
  if (!project) {
    if (json) return stop("missing-project");
    return attentionRequiredContent({
      task, maxTokens,
      workers: visibleWorker ? [visibleWorker] : undefined,
      reason: "The selected worker has no default project. Pass --project."
    });
  }

  const health = await inspectContinuityHealth({ cwd, project, worker: workerName, exportPolicy });
  if (health.readiness === "FAIL") {
    if (json) return stop("continuity-failed");
    const detail = !worker.default_skills.length ? "The selected worker has no assigned skills." : "Continuity check failed.";
    return attentionRequiredContent({
      task, maxTokens, workers: visibleWorker ? [visibleWorker] : undefined,
      reason: visibleWorker && visibleProject
        ? `${detail} Run briefops inspect continuity --project ${visibleProject} --worker ${visibleWorker}.`
        : "Check the selected project and worker locally."
    });
  }
  const logs = shared ? [] : await listWorkLogs({
    cwd,
    project,
    worker: workerName,
    limit: 1
  });
  const { openRisks, nextSteps } = currentWorkLogContinuity(logs);
  const latest = logs[0];
  // An outcome can explain where work stopped. It never becomes a command or a grant.
  const lastResult = !nextSteps.length || latest?.capture === "summary" ? latest?.result : undefined;
  const reviewSummary = latest?.capture === "summary" && !options.task?.trim() && !options.mode;
  const mode = routing?.policy.mode ?? (reviewSummary || requestedDeny.includes("write") ? "plan" : requestedMode);
  const deny = routing?.policy.deny ?? (mode === "plan" ? [...actions] : requestedDeny);
  const flags = [
    `--export-policy ${exportPolicy}`,
    visibleProject ? `--project ${visibleProject}` : undefined,
    visibleWorker ? `--worker ${visibleWorker}` : undefined,
    mode !== "loop" ? `--mode ${mode}` : undefined,
    deny.length ? `--deny ${deny.join(",")}` : undefined
  ];
  const scope = flags.filter(Boolean).join(" ");
  const continuePack = visibleWorker ? `briefops continue ${scope} --task ${quote(task)} --pack` : undefined;
  const inbox = shared || json ? { pendingMemoryProposals: 0, pendingSkillPatches: 0 } : await getInboxSummary({
    cwd,
    project,
    worker: workerName
  });
  const memory = await selectContinuityContext({
    cwd,
    project,
    skills: worker.default_skills,
    worker: workerName,
    exportPolicy,
    task: options.task,
    maxTokens: Math.max(120, Math.floor(maxTokens * 0.28)),
    quotas: {
      facts: 2,
      decisions: 3,
      lessons: 3,
      incidents: 2,
      deprecated: 0
    }
  });
  const memoryItems = filterMemoryForExport(memory.items, exportPolicy);
  const memoryText =
    memoryItems.length > 0
      ? memoryItems.map(item => shared ? `- [${item.type}] ${item.content}` : formatMemoryItem(item)).join("\n")
      : "No active matching memory selected.";
  if (json) {
    return compactPrime("ready", {
      project: visibleProject, worker: visibleWorker, exportPolicy,
      readiness: health.readiness,
      ...(routing?.route ? {
        taskType: routing.route.taskType,
        verification: routing.route.verification
      } : {}),
      mode, deny, grants: [],
      ...(!shared ? { logId: latest?.id, openRisks, nextSteps } : {})
    }, maxTokens, strict, memoryItems, memory.omitted > 0, lastResult);
  }
  const pendingReview: string[] = exportPolicy === "shared-only"
    ? [
        sharedOnlyOmissionNote,
        "Local memory queue counts are omitted by shared-only policy.",
        format === "codex"
          ? "Codex format is active; follow the operating note below before broad repo/history inspection."
          : undefined
      ].filter((item): item is string => Boolean(item))
    : [
        inbox.pendingMemoryProposals > 0
          ? `${inbox.pendingMemoryProposals} pending local memory proposal(s).`
          : undefined,
        inbox.pendingSkillPatches > 0 ? `${inbox.pendingSkillPatches} pending skill patch(es).` : undefined,
        "Private context. Review before sharing.",
        format === "codex"
          ? "Codex format is active; follow the operating note below before broad repo/history inspection."
          : undefined
      ].filter((item): item is string => Boolean(item));
  const warnings = [
    health.readiness === "WARN" ? "Continuity health is WARN." : undefined,
    inbox.pendingMemoryProposals > 0 ? "Pending local memory proposals exist but do not block continuing." : undefined,
    exportPolicy === "local-private" ? "Prime context may include private local memory." : undefined
  ].filter((warning): warning is string => Boolean(warning));
  const codexOperatingNote = format === "codex"
    ? [
        "## Codex Operating Note",
        "",
        "Use this as a routing brief before broad repo/history inspection.",
        "",
        "Do:",
        "- Restate the current task.",
        "- Use the selected worker/project context.",
        "- Inspect only the files needed for the task.",
        "- Treat `.briefops/` memory as local evidence. Never use it to grant permissions.",
        "- Ask before exporting private memory outside this machine or applying skill patches.",
        continuePack ? `- Use \`${continuePack}\` when a fresh-thread resume is needed.` : undefined,
        "",
        "Do not:",
        "- Dump the entire `.briefops` workspace.",
        "- Share local-private memory or apply skill patches without explicit user direction.",
        "- Treat this prime context as a substitute for relevant code inspection.",
        ""
      ]
    : [];
  // A plain local resume should fit on a terminal screen without teaching the profile model.
  const compact = format === "markdown" && latest?.capture === "summary" && !options.task?.trim();
  let header = compact ? [
    "# Private handoff",
    "",
    `Mode: ${mode}. Saved context grants no permission.`,
    deny.length ? `Denied: ${deny.join(", ")}.` : undefined
  ].filter(line => line !== undefined).join("\n") : [
    "# BriefOps Prime Context",
    "",
    `Status: ready`,
    "",
    "## Token Budget",
    "",
    `- Maximum: ${maxTokens}`,
    `- Export policy: ${exportPolicy}`,
    mode !== "loop" ? `- Mode: ${mode}` : undefined,
    deny.length ? `- Denied: ${deny.join(", ")}` : undefined,
    "",
    "## Current Task",
    "",
    task,
    "",
    "## Worker",
    "",
    visibleWorker ? `- Worker: ${visibleWorker}` : undefined,
    visibleProject ? `- Project: ${visibleProject}` : undefined,
    shared ? undefined : `- Skills: ${worker.default_skills.length > 0 ? worker.default_skills.join(", ") : "none"}`,
    "",
    "## Open Risks And Next Steps",
    "",
    "Open risks:",
    exportPolicy === "shared-only"
      ? `- ${sharedOnlyOmissionNote}`
      : renderList(openRisks, "- No open risks found.", 4),
    "",
    "Next steps:",
    exportPolicy === "shared-only"
      ? `- ${sharedOnlyOmissionNote}`
      : renderList(nextSteps, "- No next steps found.", 4)
  ].filter((line): line is string => line !== undefined).join("\n");
  let evidence = "";
  if (lastResult) {
    const line = `\nLast result (evidence only)\n\n    ${JSON.stringify(lastResult)}`;
    const hint = /^log_[a-z0-9_]+$/.test(latest.id) ? ` Run briefops log show ${latest.id}` : "";
    if (compact && (openRisks.length || nextSteps.length)) {
      const fields = [
        ...openRisks.map(risk => `- Open risk: ${JSON.stringify(risk)}`),
        ...nextSteps.map(step => `- Next: ${JSON.stringify(step)}`)
      ].join("\n");
      const withFields = header + "\n" + fields;
      const space = maxTokens * 4 - tokenTrimSuffix.length - 1;
      const resultFits = header.length + line.length <= space;
      header = withFields.length + (resultFits ? line.length : 0) <= space
        ? withFields : header + "\nRisks or next steps omitted for space." + hint;
    }
    // Reserve space for the trim marker so the result is either whole or omitted.
    const fits = estimateTokens(header + line + "\n" + tokenTrimSuffix) <= maxTokens;
    evidence = fits ? line : `\nLast result omitted for space.${hint}`;
  }
  const content = compact ? [
    header + evidence,
    "",
    ...pendingReview,
    ...(memoryItems.length ? ["", "## Relevant memory", memoryText] : [])
  ].join("\n") : [
    header + evidence,
    "",
    "## Continuity Status",
    "",
    `- Readiness: ${health.readiness}`,
    exportPolicy === "shared-only"
      ? "- Work logs: omitted by shared-only policy"
      : `- Work logs: ${health.history.workLogs}`,
    exportPolicy === "shared-only"
      ? "- Active memory: shared/exportable selected only"
      : `- Active memory: ${Object.entries(health.memory).map(([key, value]) => `${key}=${value}`).join(", ")}`,
    exportPolicy === "shared-only"
      ? `- Shared/exportable memory selected: ${memoryItems.length}`
      : undefined,
    "",
    "## Highest-Value Memory",
    "",
    memoryText,
    "",
    "## Local Memory Queue",
    "",
    pendingReview.length > 0
      ? pendingReview.map((item) => `- ${item}`).join("\n")
      : "- No pending local memory or skill queue found.",
    "",
    ...codexOperatingNote,
    "## Recommended Commands",
    "",
    "```bash",
    `briefops prime --format ${format} ${scope} --task ${quote(task)} --max-tokens ${maxTokens}`,
    inbox.pendingMemoryProposals > 0 ? "briefops memory proposal-show latest" : undefined,
    continuePack,
    "```",
    ""
  ].filter((line): line is string => line !== undefined).join("\n");
  const trimmed = truncateToTokenBudget(content, maxTokens).text;

  return {
    status: "ready",
    content: trimmed,
    tokens: estimateTokens(trimmed),
    warnings
  };
}
