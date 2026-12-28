import path from "node:path";
import { installCodexPack } from "./codex.js";
import { installCodexPlugin } from "./codexPlugin.js";
import { readBriefOpsConfig, setDefaultWorker } from "./config.js";
import { BriefOpsError } from "./errors.js";
import { workspacePaths } from "./paths.js";
import { fixBriefOpsGitignore, runPrivacyDoctor, type PrivacyDoctorResult } from "./privacyDoctor.js";
import { createProject, readProject } from "./project.js";
import { createSkill, readSkill } from "./skill.js";
import { runStabilityDoctor, type StabilityDoctorResult } from "./stabilityDoctor.js";
import { pathExists } from "./storage.js";
import { createWorker, readWorker } from "./worker.js";
import { initWorkspace } from "./workspace.js";

export type BootstrapOptions = {
  cwd?: string;
  quick?: boolean;
  force?: boolean;
  codex?: boolean;
  plugin?: boolean;
  fixGitignore?: boolean;
  doctor?: boolean;
};

const quickCommands = [
  'briefops finish --task "Set up BriefOps" --result "Selected the default worker." --next-step "Check the first handoff." --mode plan',
  'briefops prime --format codex --task "Resume the current task." --mode plan',
  'briefops continue --worker default --pack --mode plan --task "Check the first handoff."'
];

// Only a new workspace may receive starter files. On a repeat, validate the
// selected profile before touching integrations, config, or work history.
export async function reuseQuickProfile(cwd: string): Promise<boolean> {
  if (!(await pathExists(workspacePaths(cwd).root))) return false;
  const { defaults } = await readBriefOpsConfig(cwd);
  if (defaults.project === "local" && defaults.worker === "default") {
    const worker = await readWorker(cwd, "default");
    if (
      worker.name === "default" && worker.status === "active" && worker.project === "local" &&
      worker.default_skills.includes("general") &&
      (await readProject(cwd, "local")).data.name === "local" &&
      (await readSkill(cwd, "general")).data.name === "general"
    ) {
      return true;
    }
  }
  throw new BriefOpsError(
    "This workspace already has its own setup. Run `briefops worker list` to inspect it or `briefops bootstrap` without --quick."
  );
}

async function installQuickProfile(cwd: string): Promise<string[]> {
  const skill = await createSkill({
    cwd, name: "general", description: "Check the latest result, open risks, and next step before continuing."
  });
  const project = await createProject({
    cwd, name: "local", description: "Work in the current directory."
  });
  const { path: workerPath, worker } = await createWorker({
    cwd, name: "default", project: project.name, skills: [skill.name]
  });
  await setDefaultWorker({ cwd, worker: worker.name });
  return [skill.path, project.path, workerPath];
}

export type BootstrapResult = {
  root: string;
  created: string[];
  existing: string[];
  agentsPath?: string;
  promptDir?: string;
  pluginRoot?: string;
  pluginFiles: string[];
  gitignorePath?: string;
  stability?: StabilityDoctorResult;
  privacy?: PrivacyDoctorResult;
  nextCommands: string[];
  warnings: string[];
};

function warningDetails(result?: StabilityDoctorResult | PrivacyDoctorResult): string[] {
  return result
    ? result.checks
        .filter((check) => check.status !== "ok")
        .map((check) => `${check.name}: ${check.detail}`)
    : [];
}

export async function bootstrapWorkspace(options: BootstrapOptions = {}): Promise<BootstrapResult> {
  const cwd = options.cwd ?? process.cwd();
  const reuse = options.quick && await reuseQuickProfile(cwd);
  const keepAgents = options.quick && !reuse && options.codex !== false &&
    !options.force && await pathExists(path.join(cwd, "AGENTS.md"));
  const shouldInstallCodex = !reuse && !keepAgents && (options.codex ?? true);
  const shouldInstallPlugin = !reuse && (options.plugin ?? true);
  const shouldFixGitignore = !reuse && (options.fixGitignore ?? true);
  const shouldRunDoctor = options.doctor ?? true;

  const root = workspacePaths(cwd).root;
  const init = reuse ? { root, created: [], existing: [root] } : await initWorkspace(cwd);
  if (options.quick && !reuse) {
    if (init.existing.length > 0) {
      throw new BriefOpsError("Workspace changed during quick setup. Run `briefops worker list` to check the current setup.");
    }
    init.created.push(...(await installQuickProfile(cwd)));
  }
  const codex = shouldInstallCodex
    ? await installCodexPack({
        cwd,
        force: options.force
      })
    : undefined;
  const plugin = shouldInstallPlugin
    ? await installCodexPlugin({
        cwd,
        force: options.force
      })
    : undefined;
  const gitignorePath = shouldFixGitignore ? await fixBriefOpsGitignore(cwd) : undefined;
  const stability = shouldRunDoctor
    ? await runStabilityDoctor({
        cwd,
        maxExamples: 5
      })
    : undefined;
  const privacy = shouldRunDoctor
    ? await runPrivacyDoctor({
        cwd
      })
    : undefined;
  const warnings = [
    ...(keepAgents ? ["Kept existing AGENTS.md. Codex guidance was skipped."] : []),
    ...(reuse ? ["Kept the existing quick setup. Use `briefops bootstrap` to update integrations."] : []),
    ...warningDetails(stability),
    ...warningDetails(privacy)
  ];

  return {
    root: init.root,
    created: init.created,
    existing: init.existing,
    agentsPath: codex?.agentsPath,
    promptDir: codex?.promptDir,
    pluginRoot: plugin?.root,
    pluginFiles: plugin?.files ?? [],
    gitignorePath,
    stability,
    privacy,
    nextCommands: options.quick ? [...quickCommands] : [
      "briefops skill create <skill> --description \"<working protocol>\"",
      "briefops project create <project> --description \"<repo constraints>\"",
      "briefops worker create <worker> --project <project> --skills \"<skill>\"",
      "briefops worker use <worker>",
      "briefops prime --format codex --task \"<current task>\" --max-tokens 800"
    ],
    warnings
  };
}
