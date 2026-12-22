import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { bootstrapWorkspace, reuseQuickProfile } from "./bootstrap.js";
import { BriefOpsError } from "./errors.js";
import { fixBriefOpsGitignore, gitProtection, hasLocalRule, runPrivacyDoctor } from "./privacyDoctor.js";
import { applyFiles, checkConflicts, entryExists, planFiles, type FilePlan, type SetupTool } from "./setupFiles.js";
import { renderSetupInstructions } from "./setupInstructions.js";
import { runStabilityDoctor } from "./stabilityDoctor.js";

export type SetupOptions = { cwd: string; tool?: SetupTool };
export type SetupPlan = SetupOptions & {
  files: FilePlan[];
  warnings: string[];
  profile: "create" | "reuse";
  gitignore: "append" | "keep";
};
export type SetupResult = { created: string[]; kept: string[]; warnings: string[] };

async function planIgnore(cwd: string): Promise<SetupPlan["gitignore"]> {
  const file = path.join(cwd, ".gitignore");
  const stat = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (stat && !stat.isFile()) throw new BriefOpsError("Expected a regular .gitignore file. Check the path before setup.");
  const protection = await gitProtection(cwd);
  if (protection === "tracked") throw new BriefOpsError(".briefops contains tracked files. Review the Git index before setup.");
  if (protection === "unknown") throw new BriefOpsError("Git protection is unknown. Check Git and run briefops doctor --privacy.");
  const content = stat ? await readFile(file, "utf8") : "";
  return hasLocalRule(content) && protection !== "exposed" ? "keep" : "append";
}

export async function planSetup({ cwd, tool }: SetupOptions): Promise<SetupPlan> {
  const gitignore = await planIgnore(cwd);
  const reuse = await reuseQuickProfile(cwd).catch(() => {
    throw new BriefOpsError("Existing workspace does not match the starter profile. Check briefops worker list and briefops doctor --stability.");
  });
  const files = await planFiles(cwd, tool ? [renderSetupInstructions(tool)] : []);
  const warnings: string[] = [];
  if (tool === "cursor") {
    for (const suffix of ["prime", "finish", "memory-review", "continue"]) {
      const relative = `.cursor/rules/briefops-${suffix}.mdc`;
      if (await entryExists(path.join(cwd, relative))) {
        files[0].action = "conflict";
        warnings.push(`Existing Cursor instructions at ${relative}. Keep those rules or merge manually.`);
      }
    }
  }
  if (tool === "antigravity") {
    for (const guide of ["AGENTS.md", "GEMINI.md", ".agent/rules/briefops.md"]) {
      if (await entryExists(path.join(cwd, guide))) {
        warnings.push(`Review ${guide} for overlapping instructions. BriefOps left it unchanged.`);
      }
    }
  }
  return { cwd, tool, profile: reuse ? "reuse" : "create", gitignore, files, warnings };
}

export async function applySetup(plan: SetupPlan): Promise<SetupResult> {
  const { cwd } = plan;
  checkConflicts(plan.files);
  const result = await bootstrapWorkspace({
    cwd, quick: true, codex: false, plugin: false, fixGitignore: false, doctor: false
  });
  const created = result.created.length ? [".briefops/"] : [];
  const kept = result.created.length ? [] : [".briefops/"];
  if (await planIgnore(cwd) === "append") {
    await fixBriefOpsGitignore(cwd);
    created.push(".gitignore");
  } else {
    kept.push(".gitignore");
  }

  const [privacy, stability] = await Promise.all([runPrivacyDoctor({ cwd }), runStabilityDoctor({ cwd })]);
  const checks = [...privacy.checks, ...stability.checks];
  if (!privacy.ok || !stability.ok || privacy.checks.some(c => c.name === "Gitignore" && c.status !== "ok")) {
    throw new BriefOpsError("Workspace checks failed. Run briefops doctor --privacy and briefops doctor --stability.");
  }
  try {
    await applyFiles(cwd, plan.files);
  } catch (error) {
    throw new BriefOpsError(`Workspace ready. Instructions failed. ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const file of plan.files) {
    (file.action === "keep" ? kept : created).push(file.relativePath);
  }
  return { created, kept, warnings: checks.filter(c => c.status === "warn").map(c => c.detail) };
}
