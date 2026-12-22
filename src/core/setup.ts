import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { bootstrapWorkspace, reuseQuickProfile } from "./bootstrap.js";
import { BriefOpsError } from "./errors.js";
import { fixBriefOpsGitignore, gitProtection, hasLocalRule, runPrivacyDoctor } from "./privacyDoctor.js";
import { runStabilityDoctor } from "./stabilityDoctor.js";

export type SetupOptions = { cwd: string };
export type SetupPlan = SetupOptions & {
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

export async function planSetup({ cwd }: SetupOptions): Promise<SetupPlan> {
  const gitignore = await planIgnore(cwd);
  const reuse = await reuseQuickProfile(cwd).catch(() => {
    throw new BriefOpsError("Existing workspace does not match the starter profile. Check briefops worker list and briefops doctor --stability.");
  });
  return { cwd, profile: reuse ? "reuse" : "create", gitignore };
}

export async function applySetup(plan: SetupPlan): Promise<SetupResult> {
  const { cwd } = plan;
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
  return { created, kept, warnings: checks.filter(c => c.status === "warn").map(c => c.detail) };
}
