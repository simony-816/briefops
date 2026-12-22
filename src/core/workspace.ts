import path from "node:path";
import { inspectManagedPath } from "./managedPath.js";
import { workspaceSchemaVersion } from "./compatibility.js";
import { BriefOpsError } from "./errors.js";
import { memoryCategories, workspacePaths } from "./paths.js";
import { ensureDirectory, pathExists, writeFileIfAbsent } from "./storage.js";

export type InitResult = {
  root: string;
  created: string[];
  existing: string[];
};

const defaultBriefTemplates: Record<string, string> = {
  "brief.generic.md": [
    "# BriefOps Task Brief",
    "",
    "{{warnings}}",
    "## Role",
    "",
    "You are operating as an AI coding agent prepared by BriefOps.",
    "",
    "{{workerSection}}",
    "## Primary Skill",
    "",
    "{{skillText}}",
    "",
    "## Project Context",
    "",
    "{{projectText}}",
    "",
    "## Relevant Memory",
    "",
    "{{memoryText}}",
    "",
    "## Task",
    "",
    "{{taskText}}",
    "",
    "## Delivery Format",
    "",
    "{{outputContract}}",
    "",
    "## Read If Needed",
    "",
    "{{readIfNeeded}}",
    "",
    "## Token Budget Report",
    "",
    "{{tokenReport}}",
    ""
  ].join("\n"),
  "brief.codex.md": [
    "# BriefOps Task Brief",
    "",
    "{{warnings}}",
    "## Role",
    "",
    "You are Codex operating with a BriefOps-prepared task brief. Follow the repository's existing patterns and verify your work before completion.",
    "",
    "{{workerSection}}",
    "## Primary Skill",
    "",
    "{{skillText}}",
    "",
    "## Project Context",
    "",
    "{{projectText}}",
    "",
    "## Relevant Memory",
    "",
    "{{memoryText}}",
    "",
    "## Task",
    "",
    "{{taskText}}",
    "",
    "## Delivery Format",
    "",
    "{{outputContract}}",
    "",
    "## Read If Needed",
    "",
    "{{readIfNeeded}}",
    "",
    "## Token Budget Report",
    "",
    "{{tokenReport}}",
    ""
  ].join("\n"),
  "brief.claude-code.md": [
    "# BriefOps Task Brief",
    "",
    "{{warnings}}",
    "## Role",
    "",
    "You are Claude Code operating with a BriefOps-prepared task brief. Keep changes scoped, explain verification, and preserve user work.",
    "",
    "{{workerSection}}",
    "## Primary Skill",
    "",
    "{{skillText}}",
    "",
    "## Project Context",
    "",
    "{{projectText}}",
    "",
    "## Relevant Memory",
    "",
    "{{memoryText}}",
    "",
    "## Task",
    "",
    "{{taskText}}",
    "",
    "## Delivery Format",
    "",
    "{{outputContract}}",
    "",
    "## Read If Needed",
    "",
    "{{readIfNeeded}}",
    "",
    "## Token Budget Report",
    "",
    "{{tokenReport}}",
    ""
  ].join("\n")
};

const defaultCodexPrompts: Record<string, string> = {
  "prime.md": [
    "# BriefOps Codex Prime",
    "",
    "Use this before broad repo/history inspection in a fresh Codex task.",
    "",
    "Recommended command:",
    "",
    "```bash",
    "briefops prime --format codex --task \"<task>\" --max-tokens 800",
    "```",
    ""
  ].join("\n"),
  "mission.md": [
    "# BriefOps Codex Mission",
    "",
    "Use this prompt when Codex should execute a task with a clear completion promise and evidence gates.",
    "",
    "Recommended command:",
    "",
    "```bash",
    "briefops codex mission --worker <worker> --task \"<task>\" --save",
    "```",
    ""
  ].join("\n"),
  "plan.md": [
    "# BriefOps Codex Plan",
    "",
    "Use this prompt when Codex should produce a decision-complete plan before editing product code.",
    "",
    "Recommended command:",
    "",
    "```bash",
    "briefops codex plan --project <project> --idea \"<what to build>\" --save",
    "```",
    ""
  ].join("\n")
};

export async function requireWorkspace(cwd = process.cwd()): Promise<void> {
  const paths = workspacePaths(cwd);
  if (!(await pathExists(paths.root))) {
    throw new BriefOpsError(".briefops workspace not found. Run `briefops init` first.");
  }
}

export async function initWorkspace(cwd = process.cwd()): Promise<InitResult> {
  const paths = workspacePaths(cwd);
  const created: string[] = [];
  const existing: string[] = [];

  const directories = [
    paths.root,
    paths.skills,
    paths.projects,
    paths.memory,
    paths.memoryProposals,
    paths.workers,
    paths.workerSummaries,
    paths.logs,
    paths.handoffs,
    paths.briefs,
    paths.codex,
    paths.codexPrompts,
    paths.evals,
    paths.evalResults,
    paths.patches,
    paths.templates
  ];

  const defaults = new Map<string, string>();
  defaults.set(
    paths.config,
    [
      `version: ${workspaceSchemaVersion}`,
      `created_at: "${new Date().toISOString()}"`,
      "defaults: {}",
      "token_budgets:",
      "  prime: 800",
      "  resume: 3000",
      "memory_categories:",
      ...memoryCategories.map((category) => `  - ${category}`),
      ""
    ].join("\n")
  );
  for (const category of memoryCategories) {
    defaults.set(path.join(paths.memory, `${category}.yaml`), "items: []\n");
  }
  for (const [filename, template] of Object.entries(defaultBriefTemplates)) {
    defaults.set(path.join(paths.templates, filename), template);
  }
  for (const [filename, prompt] of Object.entries(defaultCodexPrompts)) {
    defaults.set(path.join(paths.codexPrompts, filename), prompt);
  }

  // Check the entire initialization plan before creating its first entry.
  for (const dir of [...directories, path.join(paths.root, ".locks")]) {
    await inspectManagedPath(dir, "directory");
  }
  for (const file of defaults.keys()) {
    await inspectManagedPath(file, "file");
  }

  for (const dirPath of directories) {
    if (await pathExists(dirPath)) {
      existing.push(dirPath);
    } else {
      await ensureDirectory(dirPath);
      created.push(dirPath);
    }
  }

  for (const [filePath, content] of defaults) {
    const fileCreated = await writeFileIfAbsent(filePath, content);
    (fileCreated ? created : existing).push(filePath);
  }

  await requireWorkspace(cwd);
  return { root: paths.root, created, existing };
}
