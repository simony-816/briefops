import type { Command } from "commander";
import { applySetup, planSetup } from "../core/setup.js";

export function registerSetupCommand(program: Command): void {
  program.command("setup")
    .description("Prepare a local workspace without changing your editor by default.")
    .option("--dry-run", "Preview workspace and instruction changes without writing files.")
    .action(async (options: { dryRun?: boolean }) => {
      const plan = await planSetup({ cwd: process.cwd() });
      if (options.dryRun) {
        console.log(`Preview (no writes)\n${plan.profile} .briefops/\n${plan.gitignore} .gitignore`);
        return;
      }
      const result = await applySetup(plan);
      for (const file of result.created) console.log(`Prepared ${file}`);
      for (const file of result.kept) console.log(`Kept ${file}`);
      for (const warning of result.warnings) console.warn(`Warning: ${warning}`);
      console.log("BriefOps workspace ready (project local, worker default, skill general).");
      console.log('Record a result: briefops finish --task "Your task" --result "What changed"');
      console.log("Review locally before sharing: briefops prime --format markdown");
    });
}
