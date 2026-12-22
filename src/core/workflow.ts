import path from "node:path";
import { generateCodexResume } from "./codex.js";
import { inspectContinuityHealth } from "./continuity.js";
import { BriefOpsError } from "./errors.js";
import {
  normalizeExportPolicy,
  sharedOnlyOmissionNote,
  type ExportPolicy
} from "./exportPolicy.js";
import { generateHandoff, handoffPolicy } from "./handoff.js";
import { withWorkspaceLock } from "./lock.js";
import { addWorkLog, type AddWorkLogOptions } from "./log.js";
import {
  applyMemoryProposal,
  isNoMemoryProposalCandidatesError,
  listMemoryProposals,
  proposeMemoryForFinish
} from "./memoryProposal.js";
import { isNoSkillPatchCandidatesError, proposeSkillPatch } from "./patch.js";
import { writeGeneratedOutput } from "./output.js";
import { normalizeName, projectFilePath, slugForFilename, workspacePaths } from "./paths.js";
import { readProject } from "./project.js";
import { pathExists } from "./storage.js";
import { selectImplicitWorker } from "./workerSelection.js";
import { readWorker, refreshWorkerSummary } from "./worker.js";
import { requireWorkspace } from "./workspace.js";
import { estimateTokens } from "./tokens.js";

export type FinishWorkOptions = AddWorkLogOptions & {
  importance?: "trivial" | "normal" | "durable" | "incident" | string;
  noMemoryProposal?: boolean;
  memoryReview?: boolean;
  applyInferredMemory?: boolean;
  proposeSkillPatch?: boolean;
  refreshWorker?: boolean;
  continueTask?: string;
  exportPolicy?: ExportPolicy;
  mode?: string;
  deny?: string[];
};

export type FinishWorkResult = {
  logId: string;
  logPath: string;
  scope?: { project?: string; worker?: string };
  memoryProposalId?: string;
  memoryProposalPath?: string;
  memoryProposalStatus?: "proposed" | "applied" | "rejected";
  memoryCreated?: number;
  memorySkipped?: number;
  skillPatchId?: string;
  skillPatchPath?: string;
  workerSummaryPath?: string;
  nextCommand: string;
  warnings: string[];
};

export type ContinueWorkOptions = {
  cwd?: string;
  project?: string;
  worker: string;
  task: string;
  budget?: number;
  mode?: string;
  deny?: string[];
  completionPromise?: string;
  outputPath?: string;
  force?: boolean;
  pack?: boolean;
  exportPolicy?: ExportPolicy;
};

export type ContinueWorkResult = {
  readiness: string;
  pendingMemoryProposals: number;
  mode: string;
  workerSummaryPath?: string;
  handoffPath?: string;
  resumePath?: string;
  packPath?: string;
  nextCommand: string;
  warnings: string[];
};

export type PackResumeOptions = {
  deny?: string[];
  mode?: string;
  cwd?: string;
  worker: string;
  project?: string;
  task: string;
  budget?: number;
  outputPath?: string;
  force?: boolean;
  exportPolicy?: ExportPolicy;
};

export type PackResumeResult = {
  path: string;
  tokens: number;
  content: string;
  warnings: string[];
};

function shellQuote(value: string): string {
  return `"${value.replace(/(["\\$`])/g, "\\$1")}"`;
}

function followupCommand(options: {
  prime?: boolean;
  project?: string;
  worker?: string;
  task: string;
  exportPolicy?: ExportPolicy;
  mode?: string;
  deny?: string[];
  completionPromise?: string;
  pack?: boolean;
}): string {
  return [
    options.prime || !options.worker ? "briefops prime --format json" : "briefops continue",
    options.project ? `--project ${options.project}` : undefined,
    options.worker ? `--worker ${options.worker}` : undefined,
    options.exportPolicy ? `--export-policy ${options.exportPolicy}` : undefined,
    options.mode ? `--mode ${options.mode}` : undefined,
    options.deny?.length ? `--deny ${options.deny.join(",")}` : undefined,
    options.completionPromise ? `--completion-promise ${shellQuote(options.completionPromise)}` : undefined,
    options.pack ? "--pack" : undefined,
    `--task ${shellQuote(options.task)}`
  ].filter((part): part is string => Boolean(part)).join(" ");
}

function isMissingWorkerError(error: unknown): boolean {
  return error instanceof BriefOpsError && error.message.startsWith("Worker not found:");
}

function normalizeImportance(value?: string): "trivial" | "normal" | "durable" | "incident" {
  const importance = (value ?? "normal").trim().toLowerCase();
  if (
    importance === "trivial" ||
    importance === "normal" ||
    importance === "durable" ||
    importance === "incident"
  ) {
    return importance;
  }

  throw new BriefOpsError(`Invalid finish importance: ${value}`);
}

export async function finishWork(options: FinishWorkOptions): Promise<FinishWorkResult> {
  const cwd = options.cwd ?? process.cwd();
  const summary = options.capture === "summary";
  if (summary && !(await pathExists(workspacePaths(cwd).root))) {
    throw new BriefOpsError("No workspace here. Run briefops setup in your project first.");
  }
  if (options.proposeSkillPatch && !options.skill) {
    throw new BriefOpsError("Skill patch proposal requires --skill.");
  }
  const { mode, deny } = handoffPolicy(options);
  const exportPolicy = normalizeExportPolicy(options.exportPolicy);
  return withWorkspaceLock({ cwd, name: "workflow" }, async () => {
    await requireWorkspace(cwd);
    const shared = exportPolicy === "shared-only";
    let project = options.project ? normalizeName(options.project) : undefined;
    let worker = options.worker ? normalizeName(options.worker) : undefined;
    const warnings: string[] = [];
    const importance = normalizeImportance(options.importance);
    let missingSkills = false;
    let unavailableWorker = false;
    let unresolvedProfile = false;
    if (worker) {
      try {
        const profile = await readWorker(cwd, worker);
        if (profile.name !== worker || profile.status !== "active") {
          unavailableWorker = true;
          warnings.push("The selected worker is inactive or its profile does not match. Select an active worker.");
        } else {
          project ??= profile.project;
          missingSkills = profile.default_skills.length === 0;
          if (!project) warnings.push("This worker has no default project. Supply --project to save a scoped entry.");
        }
      } catch (error) {
        if (!isMissingWorkerError(error)) {
          throw error;
        }
        unavailableWorker = true;
        warnings.push(
          `Worker ${worker} does not exist yet. Run: briefops worker create ${worker}`
        );
      }
    } else {
      const { worker: selected, activeNames, hasDefaults } = await selectImplicitWorker(cwd);
      // A project-only finish may never borrow a worker from a different project.
      if (selected?.project && (!project || project === selected.project) &&
          await pathExists(projectFilePath(cwd, selected.project))) {
        worker = selected.name;
        project = selected.project;
        missingSkills = selected.default_skills.length === 0;
      } else {
        unresolvedProfile = Boolean(selected || activeNames.length || hasDefaults);
        warnings.push(
          "No matching active worker and project. This log cannot be resumed by worker. " +
          "Run finish again with --worker and --project to save a scoped entry."
        );
      }
    }
    if (summary) {
      // A short save promises a resumable handoff. Never guess a profile or create an orphan log.
      const target = project && worker && !missingSkills && !unavailableWorker
        ? await readProject(cwd, project).catch(() => undefined) : undefined;
      if (!target || target.data.name !== project) {
        throw new BriefOpsError("Nothing saved. Run briefops worker list and select an active profile with --worker and --project.");
      }
    }
    const logResult = await addWorkLog({ ...options, cwd, project, worker });
    let memoryProposalId: string | undefined;
    let memoryProposalPath: string | undefined;
    let memoryProposalStatus: FinishWorkResult["memoryProposalStatus"];
    let memoryCreated: number | undefined;
    let memorySkipped: number | undefined;
    const summaryOnly = summary && ![options.lessons, options.decisions, options.incidents, options.openRisks]
      .some(fields => fields?.some(item => item.trim()));
    // A plain init can intentionally use global memory. A failed profile selection cannot.
    if (!project && (worker || unresolvedProfile) && !options.noMemoryProposal) {
      warnings.push("Memory skipped to avoid saving across projects. Choose a worker before recording memory.");
    } else if (options.noMemoryProposal || summaryOnly) {
      if (!summary) warnings.push("Memory proposal skipped by --no-memory-proposal.");
    } else if (importance === "trivial") {
      warnings.push("Trivial work is not proposed as durable memory.");
    } else {
      try {
        const memoryProposal = await proposeMemoryForFinish({
          cwd,
          log: logResult.log,
          includeSuggestions: !summary && Boolean(options.memoryReview || options.applyInferredMemory),
          incidentResult: importance === "incident"
        });
        memoryProposalId = memoryProposal.proposal.id;
        memoryProposalPath = memoryProposal.path;
        memoryProposalStatus = memoryProposal.proposal.status;
        const hasInferredMemory = memoryProposal.proposal.items.some((item) => item.origin === "inferred");
        if (summary || options.memoryReview || (hasInferredMemory && !options.applyInferredMemory)) {
          if (options.memoryReview) warnings.push("Memory left as a review proposal by --memory-review.");
          if (hasInferredMemory && !options.applyInferredMemory) warnings.push("Inferred memory requires review; use --apply-inferred-memory to apply it explicitly.");
        } else {
          const applied = await applyMemoryProposal({
            cwd,
            id: memoryProposal.proposal.id
          });
          memoryProposalStatus = applied.proposal.status;
          memoryCreated = applied.created;
          memorySkipped = applied.skipped;
        }
      } catch (error) {
        if (!isNoMemoryProposalCandidatesError(error)) {
          throw error;
        }
        if (importance === "durable") {
          warnings.push("Durable finish requested, but no durable memory fields were provided.");
        } else if (options.memoryReview || options.applyInferredMemory) {
          warnings.push("No durable memory proposal candidates found.");
        }
      }
    }
    let skillPatchId: string | undefined;
    let skillPatchPath: string | undefined;
    if (options.proposeSkillPatch && options.skill) {
      try {
        const patch = await proposeSkillPatch({
          cwd,
          skill: options.skill,
          fromLog: logResult.log.id
        });
        skillPatchId = patch.patch.id;
        skillPatchPath = patch.path;
      } catch (error) {
        if (!isNoSkillPatchCandidatesError(error)) {
          throw error;
        }
        warnings.push("No skill patch candidates found.");
      }
    }

    let workerSummaryPath: string | undefined;
    if (options.refreshWorker && worker && !unavailableWorker) {
      workerSummaryPath = (await refreshWorkerSummary({
        cwd,
        project: logResult.log.project,
        name: worker
      })).path;
    }

    // Even the presence of a private next step must not affect a shared recommendation.
    const nextTask = options.continueTask?.trim() ||
      (shared ? undefined : logResult.log.next_steps.find(step => step.trim()));
    const reviewTask = shared
      ? "Review the shared handoff and confirm the intended task."
      : "Review the last result and confirm what to do next.";
    let nextCommand = followupCommand({
      prime: !nextTask && !shared,
      exportPolicy: options.exportPolicy === undefined ? undefined : exportPolicy,
      mode: !nextTask ? "plan" : options.mode || mode === "plan" ? mode : undefined,
      deny,
      project: shared && !options.project ? undefined : logResult.log.project,
      worker: shared && !options.worker ? undefined : logResult.log.worker,
      task: nextTask ?? reviewTask
    });
    if (summary) {
      nextCommand = [
        "briefops prime --mode plan",
        shared ? "--export-policy shared-only" : undefined,
        options.project ? `--project ${project}` : undefined,
        options.worker ? `--worker ${worker}` : undefined
      ].filter(Boolean).join(" ");
    } else if (!worker || !project || unavailableWorker) {
      nextCommand = shared ? "briefops continue --help" : "briefops worker list";
    } else if (missingSkills && project) {
      warnings.push("The worker needs a default skill before it can resume. Inspect continuity locally.");
      nextCommand = shared
        ? "briefops inspect continuity --help"
        : `briefops inspect continuity --project ${logResult.log.project} --worker ${logResult.log.worker}`;
    }

    return {
      logId: logResult.log.id,
      logPath: logResult.path,
      scope: shared ? undefined : { project: logResult.log.project, worker: logResult.log.worker },
      memoryProposalId,
      memoryProposalPath,
      memoryProposalStatus,
      memoryCreated,
      memorySkipped,
      skillPatchId,
      skillPatchPath,
      workerSummaryPath,
      nextCommand,
      warnings
    };
  });
}

export async function continueWork(options: ContinueWorkOptions): Promise<ContinueWorkResult> {
  const cwd = options.cwd ?? process.cwd();
  const { mode, deny } = handoffPolicy(options);
  return withWorkspaceLock({ cwd, name: "workflow" }, async () => {
    await requireWorkspace(cwd);
    const worker = normalizeName(options.worker);
    const workerProfile = await readWorker(cwd, worker);
    const project = options.project ? normalizeName(options.project) : workerProfile.project;
    if (!project) {
      throw new BriefOpsError("Continue requires --project when the worker has no default project.");
    }
    const exportPolicy = normalizeExportPolicy(options.exportPolicy);
    const health = await inspectContinuityHealth({
      cwd,
      project,
      exportPolicy,
      worker
    });
    if (health.readiness === "FAIL") {
      throw new BriefOpsError("Continuity health failed. Run `briefops inspect continuity` for details.");
    }

    const pending = exportPolicy === "shared-only" ? [] : (await listMemoryProposals({
      cwd,
      status: "proposed",
      project
    })).filter((proposal) => !proposal.worker || proposal.worker === worker);
    const summary = exportPolicy === "shared-only" ? undefined : await refreshWorkerSummary({
      cwd,
      project,
      name: worker
    });
    const handoff = await generateHandoff({
      cwd, mode, deny,
      exportPolicy,
      project,
      worker,
      task: options.task,
      budget: options.budget,
      save: true
    });
    const resume = await generateCodexResume({
      cwd,
      exportPolicy,
      project,
      worker,
      task: options.task,
      fromHandoff: handoff.id,
      budget: options.budget,
      mode, deny,
      completionPromise: options.completionPromise,
      save: true,
      outputPath: options.outputPath,
      force: options.force
    });
    const pack = options.pack
      ? await writeResumePack({
          cwd, project, worker, exportPolicy, mode, deny, task: options.task, budget: options.budget
        }, resume.content)
      : undefined;

    return {
      readiness: health.readiness,
      pendingMemoryProposals: pending.length,
      mode,
      workerSummaryPath: summary?.path,
      handoffPath: handoff.savedPath,
      resumePath: resume.savedPath,
      packPath: pack?.path,
      nextCommand: followupCommand({
        exportPolicy,
        mode: options.mode || mode === "plan" ? mode : undefined,
        deny,
        completionPromise: options.completionPromise,
        pack: options.pack,
        project,
        worker,
        task: options.task
      }),
      warnings: [
        health.readiness === "WARN" ? "Continuity health is WARN; prompt was still generated." : undefined,
        pending.length > 0 ? "Pending memory proposals exist; they are optional local review drafts and do not block continuing." : undefined,
        ...handoff.warnings,
        ...(pack?.warnings ?? [])
      ].filter((warning): warning is string => Boolean(warning))
    };
  });
}

function scrubLocalBriefOpsReferences(content: string): string {
  return content
    .replace(
      /^Project file:\s*\.briefops\/[^\r\n]+$/gim,
      "Project context is included in this pack; no local BriefOps project file access is required."
    )
    .replace(
      /`?\.briefops\/[^`\s)]+`?/g,
      "included local BriefOps context"
    );
}

function renderPortablePackHeader(options: {
  worker: string;
  task: string;
  generatedAt: string;
  tokens: number;
  exportPolicy: ExportPolicy;
  denyShare: boolean;
}): string {
  const reviewLine = options.exportPolicy === "shared-only"
    ? sharedOnlyOmissionNote
    : "Review before sharing outside your local machine. It may include local project memory, decisions, lessons, risks, and worker history.";
  return [
    "# BriefOps Portable Resume Pack",
    "",
    options.denyShare
      ? "Keep this pack local. Do not share it outside this workspace."
      : "This pack is self-contained. Paste it into Codex or attach it to a fresh thread.",
    "",
    ...(options.denyShare ? [] : [reviewLine]),
    "",
    `Worker: ${options.worker}`,
    `Task: ${options.task}`,
    `Generated: ${options.generatedAt}`,
    `Estimated tokens: ${options.tokens}`,
    ""
  ].join("\n");
}

export async function packResume(options: PackResumeOptions): Promise<PackResumeResult> {
  const cwd = options.cwd ?? process.cwd();
  await requireWorkspace(cwd);
  const resume = await generateCodexResume({ ...options, cwd, save: false });
  return writeResumePack(options, resume.content);
}

// Only consume a prompt generated in this invocation under the requested policy.
async function writeResumePack(options: PackResumeOptions, contentToPack: string): Promise<PackResumeResult> {
  const cwd = options.cwd ?? process.cwd();
  const { deny } = handoffPolicy(options);
  return withWorkspaceLock({ cwd, name: "pack" }, async () => {
    const worker = normalizeName(options.worker);
    const exportPolicy = normalizeExportPolicy(options.exportPolicy);
    const portableResume = scrubLocalBriefOpsReferences(contentToPack).trim();
    const generatedAt = new Date().toISOString();
    let tokens = 0;
    const buildContent = (estimatedTokens: number) => [
        renderPortablePackHeader({
        worker,
        task: options.task.trim(),
        generatedAt,
        denyShare: deny.includes("share"),
        tokens: estimatedTokens,
        exportPolicy
      }),
        portableResume,
        ""
      ].join("\n");
    let content = buildContent(tokens);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const nextTokens = estimateTokens(content);
      if (nextTokens === tokens) {
        break;
      }
      tokens = nextTokens;
      content = buildContent(tokens);
    }
    const budget = options.budget ?? 3000;
    const warnings = tokens > budget
      ? [`Portable resume pack exceeds token budget by ${tokens - budget} estimated tokens; core continuity content was preserved.`]
      : [];
    const targetPath = await writeGeneratedOutput({
      defaultPath: path.join(
        workspacePaths(cwd).codexPrompts,
        `${slugForFilename(worker)}-resume-pack-${Date.now()}.md`
      ),
      outputPath: options.outputPath,
      content,
      force: options.force
    });

    return {
      path: targetPath,
      tokens,
      content,
      warnings
    };
  });
}
