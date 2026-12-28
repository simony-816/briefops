import { writeFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/cli.js";
import { readBriefOpsConfig, setDefaultWorker, writeBriefOpsConfig } from "../src/core/config.js";
import { readWorkLog } from "../src/core/log.js";
import { listMemory } from "../src/core/memory.js";
import { listMemoryProposals } from "../src/core/memoryProposal.js";
import { primeContext } from "../src/core/prime.js";
import { createProject } from "../src/core/project.js";
import { createSkill } from "../src/core/skill.js";
import { readTextFile, writeYamlFile } from "../src/core/storage.js";
import { createWorker } from "../src/core/worker.js";
import { finishWork } from "../src/core/workflow.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

const change = { task: "결제 오류 검토", result: "기존 검사 통과", nextSteps: ["중복 결제 확인"] };

async function setup(cwd: string) {
  await initWorkspace(cwd);
  await createProject({ cwd, name: "orders" });
  await createSkill({ cwd, name: "qa" });
  return createWorker({ cwd, name: "review", project: "orders", skills: ["qa"] });
}

async function runFinish(cwd: string, ...args: string[]) {
  const dir = vi.spyOn(process, "cwd").mockReturnValue(cwd);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await buildProgram().exitOverride().parseAsync([
      "finish", "--task", change.task, "--result", change.result, "--next-step", change.nextSteps[0],
      ...args
    ], { from: "user" });
    return output.mock.calls.map(([line]) => String(line)).join("\n");
  } finally {
    output.mockRestore();
    dir.mockRestore();
  }
}

describe("finish scope", () => {
  it("suggests a read-only prime when there is no action, without repeating completed work", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      const completed = { cwd, task: "COMPLETED_ACTION", result: "EVIDENCE_ONLY", nextSteps: ["  "] };
      const result = await finishWork({ ...completed, mode: "execute" });
      expect(result.nextCommand).toContain("briefops prime --format json --project orders --worker review");
      expect(result.nextCommand).toContain("--mode plan");
      expect(result.nextCommand).not.toMatch(/COMPLETED_ACTION|EVIDENCE_ONLY/);
      const followup = await primeContext({ cwd, format: "json", mode: "plan" });
      expect(JSON.parse(followup.content)).toMatchObject({
        lastResult: "EVIDENCE_ONLY", nextSteps: [], mode: "plan", deny: ["write", "publish", "deploy", "share"], grants: []
      });
      const explicit = await finishWork({ ...completed, continueTask: "Check totals" });
      expect(explicit.nextCommand).toContain("briefops continue");
      expect(explicit.nextCommand).toContain("Check totals");
    });
  });

  it("keeps explicitly scoped logs for unavailable workers without trying to refresh or resume them", async () => {
    await withTempDir(async cwd => {
      const { worker, path } = await setup(cwd);
      await writeYamlFile(path, { ...worker, status: "archived" });
      for (const name of ["review", "missing"]) {
        const result = await finishWork({ cwd, ...change, project: "orders", worker: name, refreshWorker: true });
        expect(result.workerSummaryPath).toBeUndefined();
        expect(result.nextCommand).toBe("briefops worker list");
        expect(await readWorkLog(cwd, result.logId)).toMatchObject({ worker: name, project: "orders" });
      }
    });
  });

  it("uses the selected worker for the log, memory, summary, prime and next command", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      await createWorker({ cwd, name: "other", project: "orders", skills: ["qa"] });
      await setDefaultWorker({ cwd, worker: "review" });
      const result = await finishWork({
        cwd, ...change, lessons: ["Keep retries idempotent"], refreshWorker: true, mode: "plan"
      });
      const scope = { project: "orders", worker: "review" };
      expect(await readWorkLog(cwd, result.logId)).toMatchObject(scope);
      expect(await listMemoryProposals({ cwd })).toMatchObject([scope]);
      expect(await readTextFile(result.workerSummaryPath!)).toContain(change.result);
      expect(result.nextCommand).toContain("--project orders --worker review --mode plan --deny write,publish,deploy,share");
      expect(result.nextCommand).toContain(change.nextSteps[0]);
      const prime = await primeContext({ cwd, format: "json" });
      expect(JSON.parse(prime.content)).toMatchObject({ ...scope, logId: result.logId, nextSteps: change.nextSteps });
    });
  });

  it("picks a sole active worker even with a matching explicit project and honors memory refusal", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      const result = await finishWork({
        cwd, ...change, project: "Orders", lessons: ["private"], noMemoryProposal: true
      });
      expect(await readWorkLog(cwd, result.logId)).toMatchObject({ worker: "review", project: "orders" });
      expect(await listMemoryProposals({ cwd })).toEqual([]);
      expect(await listMemory({ cwd })).toEqual([]);
      expect(await runFinish(cwd)).toContain("Saved scope: project orders, worker review");
    });
  });

  it("does not assign a different project's implicit worker, but honors both explicit IDs", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      await setDefaultWorker({ cwd, worker: "review" });
      await createProject({ cwd, name: "mail" });
      const result = await finishWork({ cwd, ...change, project: "mail" });
      const log = await readWorkLog(cwd, result.logId);
      expect(log.project).toBe("mail");
      expect(log.worker).toBeUndefined();
      expect(result.nextCommand).not.toContain("continue");
      expect(result.warnings.join(" ")).toContain("--worker");
      const explicit = await finishWork({ cwd, ...change, project: "mail", worker: "review" });
      expect(await readWorkLog(cwd, explicit.logId)).toMatchObject({ project: "mail", worker: "review" });
      const alternate = { cwd, project: "mail", format: "json" } as const;
      const held = JSON.parse((await primeContext(alternate)).content);
      expect(held).toMatchObject({ status: "attention-required", reason: "worker-selection", grants: [] });
      expect(held.logId).toBeUndefined();
      const selected = await primeContext({ ...alternate, worker: "review" });
      expect(JSON.parse(selected.content).logId).toBe(explicit.logId);
    });
  });

  it.each(["absent", "ambiguous", "stale", "archived", "reassigned"])(
    "keeps a log without suggesting a continuation for %s selection", async scenario => {
      await withTempDir(async cwd => {
        const { worker, path } = await setup(cwd);
        if (scenario === "absent" || scenario === "archived") {
          if (scenario === "archived") {
            await setDefaultWorker({ cwd, worker: "review" });
            await createWorker({ cwd, name: "other", project: "orders", skills: ["qa"] });
          }
          await writeYamlFile(path, { ...worker, status: "archived" });
        }
        if (scenario === "ambiguous") {
          await createWorker({ cwd, name: "other", project: "orders", skills: ["qa"] });
        }
        if (scenario === "stale" || scenario === "reassigned") {
          const config = await readBriefOpsConfig(cwd);
          const defaults = scenario === "stale" ? { worker: "deleted" } : { worker: "review", project: "old" };
          await writeBriefOpsConfig(cwd, { ...config, defaults });
        }
        const result = await finishWork({ cwd, ...change, refreshWorker: true });
        const log = await readWorkLog(cwd, result.logId);
        expect(log.project).toBeUndefined();
        expect(log.worker).toBeUndefined();
        expect(result.workerSummaryPath).toBeUndefined();
        expect(result.nextCommand).toBe("briefops worker list");
        expect(result.warnings.join(" ")).toContain("--worker");
        const held = await primeContext({ cwd, format: "json" });
        expect(JSON.parse(held.content)).toMatchObject({ status: "attention-required", reason: "worker-selection" });
        const shared = await primeContext({ cwd, exportPolicy: "shared-only" });
        expect(shared.content).not.toMatch(/- review\b|- other\b|No active workers found/);
      });
    }
  );

  it("does not read unrelated profiles when a worker was selected", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      await setDefaultWorker({ cwd, worker: "review" });
      const other = await createWorker({ cwd, name: "other" });
      await writeFile(other.path, "invalid: [");
      const result = await finishWork({ cwd, ...change });
      expect(result.scope).toEqual({ project: "orders", worker: "review" });
      expect(JSON.parse((await primeContext({ cwd, format: "json" })).content).logId).toBe(result.logId);
    });
  });

  it("keeps the detailed log without promoting unscoped memory across ambiguous profiles", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      await createWorker({ cwd, name: "other", project: "orders", skills: ["qa"] });
      const result = await finishWork({ cwd, ...change, decisions: ["PRIVATE"] });
      expect((await readWorkLog(cwd, result.logId)).decisions).toEqual(["PRIVATE"]);
      expect(result.warnings.join(" ")).toContain("Memory skipped");
      expect(await listMemory({ cwd })).toEqual([]);
      expect(await listMemoryProposals({ cwd })).toEqual([]);
    });
  });

  it("does not select an implicit profile whose project is absent", async () => {
    await withTempDir(async cwd => {
      await initWorkspace(cwd);
      await createWorker({ cwd, name: "review", project: "missing" });
      const result = await finishWork({ cwd, ...change });
      expect(result.nextCommand).toBe("briefops worker list");
      expect((await readWorkLog(cwd, result.logId)).worker).toBeUndefined();
    });
  });

  it("never promotes a stale profile's decision into global memory", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      const config = await readBriefOpsConfig(cwd);
      await writeBriefOpsConfig(cwd, { ...config, defaults: { worker: "missing", project: "elsewhere" } });
      const saved = await finishWork({ cwd, ...change, decisions: ["STALE_PROFILE"] });
      expect(saved.warnings.join(" ")).toContain("Memory skipped");
      expect(await listMemory({ cwd })).toEqual([]);
      expect(await listMemoryProposals({ cwd })).toEqual([]);
    });
  });

  it("saves the correct scope but offers inspection when no skills are assigned", async () => {
    await withTempDir(async cwd => {
      await initWorkspace(cwd);
      await createProject({ cwd, name: "orders" });
      await createWorker({ cwd, name: "review", project: "orders" });
      const result = await finishWork({ cwd, ...change });
      expect(result.nextCommand).toBe("briefops inspect continuity --project orders --worker review");
      expect(result.warnings.join(" ")).toContain("default skill");
      expect((await primeContext({ cwd })).content).toContain("no assigned skills");
      expect(await readWorkLog(cwd, result.logId)).toMatchObject({ project: "orders", worker: "review" });
    });
  });

  it("does not disclose inferred scope, paths or private tasks in shared-only output", async () => {
    await withTempDir(async cwd => {
      await setup(cwd);
      await setDefaultWorker({ cwd, worker: "review" });
      const output = await runFinish(cwd, "--export-policy", "shared-only", "--refresh-worker",
        "--decision", "private", "--deny", "deploy");
      expect(output).not.toMatch(/\borders\b|\breview\b|\.briefops|private|결제/);
      expect(output).toContain("briefops prime --format json --export-policy shared-only");
      expect(output).toContain("--deny deploy");
      expect(await readWorkLog(cwd, "latest")).toMatchObject({ worker: "review", project: "orders" });
      const explicitWorker = await runFinish(cwd, "--export-policy", "shared-only", "--worker", "review");
      expect(explicitWorker).toContain("briefops continue --worker review --export-policy shared-only");
      expect(explicitWorker).not.toContain("orders");
      const mismatch = await runFinish(cwd, "--export-policy", "shared-only", "--project", "unrelated");
      expect(mismatch).not.toContain("briefops prime");
      expect(mismatch).not.toContain("orders");
    });
  });
});
