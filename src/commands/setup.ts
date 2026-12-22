import { InvalidArgumentError, type Command } from "commander";
import { applySetup, planSetup } from "../core/setup.js";
import { toolFiles, type SetupTool } from "../core/setupFiles.js";

const toolHints: Record<SetupTool, string> = {
  codex: "Check AGENTS.md in a new Codex session.",
  "claude-code": "Check CLAUDE.md in a new Claude Code session.",
  cursor: "Check the BriefOps rule in Cursor project rules.",
  antigravity: "In Antigravity IDE, use @ to select the BriefOps rule. For CLI use reviewed Markdown."
};

function selectTool(value: string, previous?: SetupTool): SetupTool {
  if (previous !== undefined) throw new InvalidArgumentError("Choose only one tool per setup.");
  if (!Object.hasOwn(toolFiles, value)) throw new InvalidArgumentError(`Choose one of ${Object.keys(toolFiles).join(", ")}.`);
  return value as SetupTool;
}

export function registerSetupCommand(program: Command): void {
  program.command("setup")
    .description("Prepare a local workspace without changing your editor by default.")
    .option("--tool <name>", `Add optional instructions for ${Object.keys(toolFiles).join(", ")}.`, selectTool)
    .option("--dry-run", "Preview workspace and instruction changes without writing files.")
    .action(async (options: { tool?: SetupTool; dryRun?: boolean }) => {
      const plan = await planSetup({ cwd: process.cwd(), tool: options.tool });
      for (const warning of plan.warnings) console.warn(`Warning: ${warning}`);
      if (options.dryRun) {
        console.log(`Preview (no writes)\n${plan.profile} .briefops/\n${plan.gitignore} .gitignore`);
        for (const file of plan.files) {
          console.log(`${file.action} ${file.relativePath}\n\n${file.content}`);
        }
        return;
      }
      const result = await applySetup(plan);
      for (const file of result.created) console.log(`Prepared ${file}`);
      for (const file of result.kept) console.log(`Kept ${file}`);
      for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
      console.log("BriefOps workspace ready (project local, worker default, skill general).");
      if (plan.tool) console.log(toolHints[plan.tool]);
      console.log('Record a result: briefops finish --task "Your task" --result "What changed"');
      console.log("Review locally before sharing: briefops prime --format markdown");
    });
}
