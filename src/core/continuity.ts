import { currentWorkLogContinuity, listWorkLogs } from "./log.js";
import { filterMemoryForExport, type ExportPolicy } from "./exportPolicy.js";
import { listMemory } from "./memory.js";
import { memoryCategories, skillFilePath } from "./paths.js";
import { readProject } from "./project.js";
import { pathExists } from "./storage.js";
import { readWorker } from "./worker.js";

export type ContinuityReadiness = "PASS" | "WARN" | "FAIL";

export type ContinuityHealth = {
  project: string;
  worker: string;
  workspace: {
    project: boolean;
    worker: boolean;
    skills: boolean;
    missingSkills: string[];
  };
  memory: Record<string, number>;
  history: {
    workLogs: number;
    latestLog?: string;
    openRisks: number;
    nextSteps: number;
  };
  readiness: ContinuityReadiness;
  recommendedNextCommand: string;
};

export async function inspectContinuityHealth(options: {
  cwd?: string;
  exportPolicy?: ExportPolicy;
  project: string;
  worker: string;
}): Promise<ContinuityHealth> {
  const cwd = options.cwd ?? process.cwd();
  const policy = options.exportPolicy ?? "local-private";
  let projectOk = true;
  let workerOk = true;
  let workerProfile;

  try {
    await readProject(cwd, options.project);
  } catch {
    projectOk = false;
  }

  try {
    workerProfile = await readWorker(cwd, options.worker);
  } catch {
    workerOk = false;
  }

  const skills = workerProfile?.default_skills ?? [];
  const skillStatuses = await Promise.all(
    skills.map(async (skill) => [skill, await pathExists(skillFilePath(cwd, skill))] as const)
  );
  const missingSkills = skillStatuses.filter(([, ok]) => !ok).map(([skill]) => skill);
  const memoryEntries = await Promise.all(
    memoryCategories.map(async (category) => {
      const items = await listMemory({
        cwd,
        type: category,
        project: options.project,
        status: "active"
      });
      return [category, filterMemoryForExport(items, policy).length] as const;
    })
  );
  const memory = Object.fromEntries(memoryEntries);
  const logs = policy === "shared-only" ? [] : await listWorkLogs({
    cwd,
    project: options.project,
    worker: options.worker,
    limit: Number.MAX_SAFE_INTEGER
  });
  const { openRisks, nextSteps } = currentWorkLogContinuity(logs);
  const fail = !projectOk || !workerOk || skills.length === 0;
  // A complete task can have no risks, follow-up or reusable lesson.
  const warn = missingSkills.length > 0 || (policy === "local-private" && logs.length === 0);
  const readiness = fail ? "FAIL" : warn ? "WARN" : "PASS";
  const nextTask = nextSteps[0] ?? "<next task>";

  return {
    project: options.project,
    worker: options.worker,
    workspace: {
      project: projectOk,
      worker: workerOk,
      skills: skills.length > 0 && missingSkills.length === 0,
      missingSkills
    },
    memory,
    history: {
      workLogs: logs.length,
      latestLog: logs[0]?.created_at.slice(0, 10),
      openRisks: openRisks.length,
      nextSteps: nextSteps.length
    },
    readiness,
    recommendedNextCommand:
      `briefops handoff generate --project ${options.project} --worker ${options.worker} --task "${nextTask}" --save`
  };
}
