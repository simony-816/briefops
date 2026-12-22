import type { Command } from "commander";
import { normalizeExportPolicy } from "../core/exportPolicy.js";
import { finishWork, type FinishWorkResult } from "../core/workflow.js";
import { collectRepeated } from "./shared.js";

export function registerFinishCommand(program: Command): void {
  program
    .command("finish")
    .description("Save work, process local memory, and suggest how to review or continue.")
    .option("--project <project>", "Project name. Defaults to the selected worker project.")
    .option("--skill <skill>", "Skill name.")
    .option("--worker <worker>", "Worker profile name. Uses the default or sole active worker when the project matches.")
    .requiredOption("--task <task>", "Completed task description.")
    .requiredOption("--result <result>", "Work result.")
    .option("--lesson <lesson>", "Lesson learned. Can be repeated.", collectRepeated, [])
    .option("--open-risk <text>", "Unresolved risk. Can be repeated.", collectRepeated, [])
    .option("--next-step <text>", "Suggested next step. Can be repeated.", collectRepeated, [])
    .option("--decision <text>", "Decision made. Can be repeated.", collectRepeated, [])
    .option("--incident <text>", "Incident or failure pattern. Can be repeated.", collectRepeated, [])
    .option("--files <files>", "Comma-separated files changed.")
    .option("--commands <commands>", "Comma-separated commands run.")
    .option("--notes <notes>", "Additional notes.")
    .option("--importance <importance>", "trivial|normal|durable|incident", "normal")
    .option("--no-memory-proposal", "Skip memory proposal generation.")
    .option("--memory-review", "Leave durable memory as a pending review proposal instead of applying it locally.")
    .option("--apply-inferred-memory", "Also apply unverified suggestions from results, next steps and prefixed notes.")
    .option("--propose-skill-patch", "Also propose a skill patch from log lessons.")
    .option("--refresh-worker", "Refresh the worker summary after logging.")
    .option("--continue-task <task>", "Task text to use in the printed continue command.")
    .option("--export-policy <policy>", "Scope of the suggested continuation: local-private|shared-only.")
    .option("--mode <mode>", "loop|execute|plan")
    .option("--deny <actions>", "Deny write, publish, deploy or share for the receiving agent. Repeat or comma-separate.", collectRepeated)
    .action(async (options: Record<string, unknown>) => {
      const result = await finishWork({
        project: options.project as string | undefined,
        skill: options.skill as string | undefined,
        worker: options.worker as string | undefined,
        mode: options.mode as string | undefined,
        exportPolicy: options.exportPolicy === undefined ? undefined : normalizeExportPolicy(options.exportPolicy as string),
        deny: options.deny as string[] | undefined,
        task: options.task as string,
        result: options.result as string,
        lessons: options.lesson as string[] | undefined,
        openRisks: options.openRisk as string[] | undefined,
        nextSteps: options.nextStep as string[] | undefined,
        decisions: options.decision as string[] | undefined,
        incidents: options.incident as string[] | undefined,
        files: options.files as string | undefined,
        commands: options.commands as string | undefined,
        notes: options.notes as string | undefined,
        importance: options.importance as string | undefined,
        noMemoryProposal: options.memoryProposal === false,
        memoryReview: Boolean(options.memoryReview),
        applyInferredMemory: Boolean(options.applyInferredMemory),
        proposeSkillPatch: Boolean(options.proposeSkillPatch),
        refreshWorker: Boolean(options.refreshWorker),
        continueTask: options.continueTask as string | undefined
      });

      if (result.scope) {
        printLocalFinish(result);
      } else {
        console.log("Work log saved locally. Shared output omits local paths and metadata.");
      }
      if (result.warnings.length > 0) {
        console.log("");
        console.log("Warnings:");
        for (const warning of result.warnings) {
          console.log(`- ${warning}`);
        }
      }
      console.log("");
      console.log("Next command:");
      console.log(result.nextCommand);
    });
}

function printLocalFinish(result: FinishWorkResult): void {
  console.log(`Added work log: ${result.logId}`);
  console.log(result.logPath);
  console.log(`Saved scope: project ${result.scope?.project ?? "(none)"}, worker ${result.scope?.worker ?? "(none)"}`);
  if (result.memoryProposalId && result.memoryProposalPath) {
    if (result.memoryProposalStatus === "applied") {
      console.log(`Applied local memory: ${result.memoryProposalId}`);
      console.log(
        `Memory items: ${result.memoryCreated ?? 0} created, ${result.memorySkipped ?? 0} skipped`
      );
    } else {
      console.log(`Created memory review proposal: ${result.memoryProposalId}`);
    }
    console.log(result.memoryProposalPath);
  }
  if (result.skillPatchId && result.skillPatchPath) {
    console.log(`Created skill patch: ${result.skillPatchId}`);
    console.log(result.skillPatchPath);
  }
  if (result.workerSummaryPath) {
    console.log(`Refreshed worker summary: ${result.workerSummaryPath}`);
  }
}
