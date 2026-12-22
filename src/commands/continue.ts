import path from "node:path";
import type { Command } from "commander";
import { normalizeExportPolicy } from "../core/exportPolicy.js";
import { continueWork } from "../core/workflow.js";
import { collectRepeated, parsePositiveInt } from "./shared.js";

export function registerContinueCommand(program: Command): void {
  program
    .command("continue")
    .description("Continue work: check continuity, refresh worker, generate handoff, and save a Codex resume prompt.")
    .option("--project <project>", "Project name. Defaults to the worker project.")
    .requiredOption("--worker <worker>", "Worker profile name.")
    .requiredOption("--task <task>", "Next task.")
    .option("--budget <tokens>", "Resume token budget.", parsePositiveInt, 3000)
    .option("--export-policy <policy>", "local-private|shared-only", "local-private")
    .option("--mode <mode>", "loop|execute|plan", "loop")
    .option("--completion-promise <text>", "Concrete completion promise.")
    .option("--output <path>", "Write the resume prompt to a specific path.")
    .option("--force", "Overwrite an existing explicit output file.")
    .option("--pack", "Also save a self-contained portable resume pack.")
    .option("--deny <actions>", "Deny write, publish, deploy or share for the receiving agent. Repeat or comma-separate.", collectRepeated)
    .action(async (options: Record<string, unknown>) => {
      const result = await continueWork({
        project: options.project as string | undefined,
        worker: options.worker as string,
        deny: options.deny as string[] | undefined,
        task: options.task as string,
        budget: options.budget as number,
        exportPolicy: normalizeExportPolicy(options.exportPolicy as string | undefined),
        mode: options.mode as string | undefined,
        completionPromise: options.completionPromise as string | undefined,
        outputPath: options.output
          ? path.resolve(process.cwd(), options.output as string)
          : undefined,
        force: Boolean(options.force),
        pack: Boolean(options.pack)
      });

      console.log(`Continuity readiness: ${result.readiness}`);
      if (result.warnings.length > 0) {
        console.log("");
        console.log("Warnings:");
        for (const warning of result.warnings) {
          console.log(`- ${warning}`);
        }
      }
      if (result.pendingMemoryProposals > 0) {
        console.log("");
        console.log("Pending local memory proposals found.");
        console.log("They do not block continuing.");
        console.log("");
        console.log("Inspect:");
        console.log("briefops memory proposal-list --status proposed");
        console.log("briefops memory proposal-show latest");
        if (result.mode !== "plan") {
          console.log("");
          console.log("Apply locally:");
          console.log("briefops memory proposal-apply latest");
          console.log("");
          console.log("Reject:");
          console.log("briefops memory proposal-reject latest");
        }
      }
      console.log("");
      if (result.workerSummaryPath) {
        console.log(`Refreshed worker summary: ${result.workerSummaryPath}`);
      }
      if (result.handoffPath) {
        console.log(`Saved handoff: ${result.handoffPath}`);
      }
      if (result.resumePath) {
        console.log(`Saved Codex resume: ${result.resumePath}`);
      }
      if (result.packPath) {
        console.log(`Saved portable resume pack: ${result.packPath}`);
      }
    });
}
