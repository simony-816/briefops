import type { Command } from "commander";
import { normalizeExportPolicy } from "../core/exportPolicy.js";
import { primeContext, type PrimeContextOptions } from "../core/prime.js";
import { collectRepeated, parsePositiveInt } from "./shared.js";

function normalizeFormat(value?: string): PrimeContextOptions["format"] {
  const format = (value ?? "markdown").trim().toLowerCase();
  if (format === "markdown" || format === "codex" || format === "json") {
    return format;
  }

  throw new Error(`Invalid prime format: ${value}`);
}

export async function runPrimeCommand(
  options: Record<string, unknown>,
  overrides: Partial<PrimeContextOptions> = {}
): Promise<void> {
  const format = overrides.format ?? normalizeFormat(options.format as string | undefined);
  const result = await primeContext({
    worker: options.worker as string | undefined,
    project: options.project as string | undefined,
    task: options.task as string | undefined,
    taskType: options.type as string | undefined,
    state: options.state as string | undefined,
    mode: options.mode as string | undefined,
    deny: options.deny as string[] | undefined,
    strictBudget: Boolean(options.strictBudget),
    maxTokens: options.maxTokens as number | undefined,
    format,
    exportPolicy:
      overrides.exportPolicy ??
      normalizeExportPolicy(options.exportPolicy as string | undefined)
  });

  console.log(result.content);
  if (format === "json") return;
  console.error(`Estimated tokens: ${result.tokens}`);
  if (result.warnings.length > 0) {
    console.error("Warnings:");
    for (const warning of result.warnings) {
      console.error(`- ${warning}`);
    }
  }
}

export function registerPrimeCommand(program: Command): void {
  program
    .command("prime")
    .description("Print compact BriefOps context for starting a fresh AI coding thread.")
    .option("--worker <worker>", "Worker profile name.")
    .option("--project <project>", "Project name.")
    .option("--task <task>", "Current task.")
    .option("--max-tokens <tokens>", "Prime context token budget.", parsePositiveInt, 800)
    .option("--format <format>", "markdown|codex|json", "markdown")
    .option("--type <id>", "Include the host-selected workflow in JSON.")
    .option("--state <state>", "ready|unknown|blocked|conflict|stale for the requested workflow.")
    .option("--deny <actions>", "Restrict write,publish,deploy,share.", collectRepeated)
    .option("--mode <mode>", "plan|execute|loop")
    .option("--strict-budget", "Bound JSON output including newline by UTF-8 byte count.")
    .option("--export-policy <policy>", "local-private|shared-only", "local-private")
    .action(async (options: Record<string, unknown>) => {
      await runPrimeCommand(options);
    });
}
