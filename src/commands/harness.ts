import type { Command } from "commander";
import {
  compactHarnessRoute,
  harnessRoutes,
  renderHarnessRoute,
  routeHarnessTask
} from "../core/harness.js";
import { collectRepeated, printTable } from "./shared.js";

export function registerHarnessCommands(program: Command): void {
  const harness = program
    .command("harness")
    .description("Route tasks through the BriefOps Master Harness workflow.");

  harness
    .command("route")
    .description("Return a workflow from the host agent’s structured intent. No actions are executed.")
    .option("--task <task>", "Optional opaque description in any language.")
    .option("--type <type>", "Workflow ID from harness matrix.")
    .option("--state <state>", "ready|unknown|stale|blocked|conflict")
    .option("--project <project>", "Scoped project ID.")
    .option("--worker <worker>", "Scoped worker ID.")
    .option("--mode <mode>", "plan|execute|loop")
    .option("--deny <actions>", "Restrict write,publish,deploy,share. Repeatable.", collectRepeated)
    .option("--export-policy <policy>", "local-private|shared-only")
    .option("--compact", "Return only the machine-readable decision, without task text.")
    .option("--json", "Print machine-readable JSON.")
    .action((options: Record<string, unknown>) => {
      const result = routeHarnessTask({
        task: options.task as string | undefined,
        state: options.state as string | undefined,
        project: options.project as string | undefined,
        worker: options.worker as string | undefined,
        mode: options.mode as string | undefined,
        deny: options.deny as string[] | undefined,
        exportPolicy: options.exportPolicy as string | undefined,
        taskType: options.type as string | undefined
      });

      if (options.compact) {
        console.log(JSON.stringify(compactHarnessRoute(result)));
        return;
      }
      if (options.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }

      console.log(renderHarnessRoute(result));
    });

  harness
    .command("matrix")
    .description("Print the Master Harness routing matrix.")
    .option("--json", "Print machine-readable JSON.")
    .action((options: Record<string, unknown>) => {
      const routes = harnessRoutes();
      if (options.json) {
        console.log(JSON.stringify(routes, null, 2));
        return;
      }

      printTable([
        [
          "ID",
          "Task Type",
          "Spec",
          "Plan",
          "Goal Ledger",
          "Findings",
          "Verification",
          "Memory Update"
        ],
        ...routes.map((route) => [
          route.taskType,
          route.label,
          route.spec,
          route.plan,
          route.goalLedger,
          route.findings,
          route.verification,
          route.memoryUpdate
        ])
      ]);
    });
}
