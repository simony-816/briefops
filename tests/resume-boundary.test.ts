import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/cli.js";
import { generateBrief } from "../src/core/brief.js";
import { generateCodexResume } from "../src/core/codex.js";
import { generateHandoff } from "../src/core/handoff.js";
import { listWorkLogs } from "../src/core/log.js";
import { addMemory, listMemory } from "../src/core/memory.js";
import { listMemoryProposals } from "../src/core/memoryProposal.js";
import { primeContext } from "../src/core/prime.js";
import { createProject } from "../src/core/project.js";
import { createSkill } from "../src/core/skill.js";
import { createWorker, readWorkerSummary } from "../src/core/worker.js";
import { continueWork, finishWork } from "../src/core/workflow.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

const worker = "reviewer";
const task = "Review changes";

async function seed(cwd: string) {
  await initWorkspace(cwd);
  await createProject({cwd, name: "alpha"});
  await createProject({cwd, name: "beta"});
  await createSkill({cwd, name: "internal-skill"});
  await createWorker({
    cwd, name: worker, project: "alpha", skills: ["internal-skill"],
    description: "INTERNAL_DESCRIPTION", style: ["INTERNAL_STYLE"]
  });
}

async function runCli(cwd: string, args: string[]) {
  const dir = vi.spyOn(process, "cwd").mockReturnValue(cwd);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await buildProgram().exitOverride().parseAsync(args, {from: "user"});
    return output.mock.calls.map(([line]) => String(line)).join("\n");
  } finally {
    output.mockRestore();
    dir.mockRestore();
  }
}

describe("resume boundaries", () => {
  it("honors the CLI opt-out even with an explicit durable decision", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      await runCli(cwd, ["finish", "--worker", worker, "--task", task, "--result", "done",
        "--decision", "DO_NOT_PROMOTE", "--no-memory-proposal"]);
      expect(await listWorkLogs({cwd})).toHaveLength(1);
      expect(await listMemoryProposals({cwd})).toHaveLength(0);
      expect(await listMemory({cwd})).toHaveLength(0);
    });
  });

  it("routes a worker-only finish to its project and carries the next step into prime", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const result = await finishWork({cwd, worker, task, result: "done", nextSteps: ["NEXT_ALPHA"]});
      expect(result.nextCommand).toContain("--project alpha");
      expect((await primeContext({cwd, worker, task})).content).toContain("NEXT_ALPHA");
    });
  });

  it("keeps explicit project overrides isolated across worker, brief, handoff, resume and pack", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      await finishWork({cwd, worker, project: "alpha", task, result: "ALPHA_LOG",
        lessons: ["ALPHA_LESSON"], refreshWorker: true});
      await finishWork({cwd, worker, project: "beta", task, result: "BETA_LOG",
        lessons: ["BETA_LESSON"]});
      const result = await continueWork({cwd, worker, project: "beta", task, pack: true});
      for (const file of [result.workerSummaryPath, result.handoffPath, result.resumePath, result.packPath]) {
        const content = await readFile(file!, "utf8");
        expect(content).not.toContain("ALPHA_");
        expect(content).toContain("BETA_LOG");
      }
      expect(await readWorkerSummary(cwd, worker)).not.toContain("BETA_");
      const brief = await generateBrief({cwd, worker, project: "beta", task, budget: 3000});
      expect(brief.content).not.toContain("ALPHA_");
      await expect(generateCodexResume({cwd, worker, project: "alpha", task, fromHandoff: "latest"}))
        .rejects.toThrow(/project/i);
    });
  });

  it("uses the same plan-only promise for both the local prompt and the portable pack", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const result = await continueWork({cwd, worker, task, pack: true, mode: "plan", completionPromise: "PLAN_READY"});
      for (const file of [result.resumePath, result.packPath]) {
        const content = await readFile(file!, "utf8");
        expect(content).toContain("Plan only.");
        expect(content).toContain("PLAN_READY");
        expect(content).not.toContain("bounded loop");
      }
    });
  });

  it("preserves shared scope in commands and omits private profile details, pending items and saved handoffs", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const project = "beta";
      await finishWork({cwd, worker, project, task, result: "INTERNAL_LOG",
        decisions: ["INTERNAL_DECISION"], memoryReview: true});
      await addMemory({cwd, project, type: "lessons", content: "PUBLIC_LESSON", visibility: "shared", exportable: true});
      const shared = {cwd, worker, project, task, exportPolicy: "shared-only" as const};
      const privateHandoff = await generateHandoff({cwd, worker, project, task: "INTERNAL_TASK", save: true});
      const prime = await primeContext({...shared, format: "codex", maxTokens: 1200});
      const resumed = await generateCodexResume({...shared, fromHandoff: privateHandoff.id});
      const commands = prime.content.split("\n").filter(line => /briefops (continue|prime) /.test(line));
      expect(commands.length).toBeGreaterThanOrEqual(2);
      for (const command of commands) {
        expect(command).toContain("--export-policy shared-only");
        expect(command).toContain("--project beta");
        expect(command).toContain("--worker reviewer");
      }
      expect(prime.content).not.toContain("proposal-apply");
      expect(prime.warnings.join(" ")).not.toMatch(/pending/i);
      const output = await runCli(cwd, ["continue", "--worker", worker, "--project", project, "--task", task,
        "--export-policy", "shared-only", "--pack", "--mode", "plan", "--completion-promise", "PLAN_READY"]);
      expect(output).not.toMatch(/pending|Refreshed worker summary/i);
      const paths = [...output.matchAll(/^Saved [^:]+: (.+)$/gm)].map(([,file]) => file);
      expect(paths).toHaveLength(3);
      for (const content of [prime.content, resumed.content, ...await Promise.all(paths.map(file => readFile(file, "utf8")))]) {
        expect(content).toContain("PUBLIC_LESSON");
        expect(content).not.toMatch(/INTERNAL_|internal-skill|alpha/);
      }
    });
  });

  it("keeps old snapshots in history without routing them through recap or promoted incidents", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      await finishWork({cwd, worker, task, result: "First result", incidents: ["DURABLE_INCIDENT"],
        openRisks: ["OLD_BLOCKER"], nextSteps: ["OLD_ACTION"]});
      await addMemory({cwd, project: "alpha", type: "incidents", content: "MANUAL_INCIDENT"});
      await finishWork({cwd, worker, task, result: "Second result",
        openRisks: ["NEW_BLOCKER"], nextSteps: ["NEW_ACTION"]});
      const result = await continueWork({cwd, worker, task, pack: true});
      const prime = await primeContext({cwd, worker, task});
      expect(prime.content).not.toMatch(/OLD_BLOCKER|OLD_ACTION/);
      for (const file of [result.workerSummaryPath, result.handoffPath, result.resumePath, result.packPath]) {
        const content = await readFile(file!, "utf8");
        expect(content).not.toMatch(/OLD_BLOCKER|OLD_ACTION/);
        expect(content).toContain("NEW_BLOCKER");
        expect(content).toContain("NEW_ACTION");
        expect(content).toContain("DURABLE_INCIDENT");
        expect(content).toContain("MANUAL_INCIDENT");
        expect(content).toContain("First result");
      }
      const logs = await listWorkLogs({cwd, worker});
      expect(logs[1].open_risks).toContain("OLD_BLOCKER");
      expect(logs[1].next_steps).toContain("OLD_ACTION");
      expect((await listMemory({cwd})).map(item => item.content)).toContain("OLD_BLOCKER");
    });
  });

  it("never reports ready for a missing project", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const prime = await primeContext({cwd, worker, task, project: "missing"});
      expect(prime.status).toBe("attention-required");
      expect(prime.content).not.toContain("Status: ready");
      expect(prime.content).not.toContain("briefops continue");
    });
  });
});
