import { readFile, writeFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generateBrief } from "../src/core/brief.js";
import { getInboxSummary, type InboxOptions } from "../src/core/inbox.js";
import { addWorkLog, listWorkLogs } from "../src/core/log.js";
import { listMemory } from "../src/core/memory.js";
import { applyMemoryProposal, rejectMemoryProposal } from "../src/core/memoryProposal.js";
import { primeContext } from "../src/core/prime.js";
import { createProject } from "../src/core/project.js";
import { createSkill } from "../src/core/skill.js";
import { createWorker, refreshWorkerSummary, summarizeWorker } from "../src/core/worker.js";
import { finishWork, type FinishWorkOptions } from "../src/core/workflow.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

async function setup(cwd: string) {
  await initWorkspace(cwd);
  for (const name of ["alpha", "beta"]) await createProject({ cwd, name });
  await createSkill({ cwd, name: "checks" });
  for (const name of ["a", "b"]) await createWorker({ cwd, name, project: "alpha", skills: ["checks"] });
  const base = { cwd, worker: "a", project: "alpha", skill: "checks", task: "Resume", result: "OK" };
  const count = async (filter: InboxOptions = {}) => (await getInboxSummary({ cwd, ...filter })).openRisks;
  const finish = (fields: Partial<FinishWorkOptions> = {}) => {
    vi.setSystemTime(Date.now() + 1000);
    return finishWork({ ...base, ...fields });
  };
  const read = async (worker = "a", shared = false) => {
    const { content } = await primeContext({
      cwd, worker, task: "Resume", format: "json", mode: "plan", maxTokens: 1200,
      exportPolicy: shared ? "shared-only" : "local-private"
    });
    const value = JSON.parse(content);
    expect(value.status).toBe("ready");
    if (!shared) expect(value.openRisks).toEqual([]);
    return (value.memory ?? []).map((entry: { id: string }) => entry.id);
  };
  return { base, count, finish, read };
}

describe("risk snapshots and durable incidents", () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
  afterEach(() => { vi.useRealTimers(); });

  it("counts each newest project/worker snapshot after filtering, including empty snapshots", () =>
    withTempDir(async cwd => {
      const { finish, count } = await setup(cwd);
      await finish({ openRisks: ["X"] });
      await finish({ worker: "b" });
      expect(await count()).toBe(1);
      expect(await count({ project: "alpha" })).toBe(1);
      expect(await count({ skill: "checks" })).toBe(1);
      expect(await count({ worker: "b" })).toBe(0);
      await finish({ worker: "b", openRisks: ["X", "Y"] });
      expect(await count()).toBe(3);
      await finish({ project: "beta", openRisks: ["X"] });
      expect(await count()).toBe(4);
      expect(await count({ worker: "a" })).toBe(1);
      await finish();
      expect(await count()).toBe(3);
      expect(await count({ project: "alpha" })).toBe(2);
      expect(await count({ project: "beta" })).toBe(1);
    }));

  it("does not truncate quiet or unassigned scopes to the newest twenty rows", () =>
    withTempDir(async cwd => {
      const { base, finish, count } = await setup(cwd);
      await addWorkLog({ ...base, worker: undefined, openRisks: ["unassigned"] });
      await finish({ openRisks: ["quiet"] });
      for (let i = 0; i < 21; i++) await finish({ worker: "b" });
      expect(await listWorkLogs({ cwd, limit: 100 })).toHaveLength(23);
      expect(await count()).toBe(2);
      expect(await count({ worker: "a" })).toBe(1);
    }));

  it("retains a duplicate approved incident without re-opening a risk or changing its source", () =>
    withTempDir(async cwd => {
      const { finish, read } = await setup(cwd);
      const first = await finish({ openRisks: ["X"] });
      const [item] = await listMemory({ cwd });
      expect(await finish({ incidents: ["X"] })).toMatchObject({
        memoryProposalStatus: "applied", memoryCreated: 0, memorySkipped: 1
      });
      expect(await read()).toEqual([item.id]);
      await finish();
      expect(await read()).toEqual([item.id]);
      expect(await read("a", true)).toEqual([]);
      expect(await listMemory({ cwd })).toEqual([item]);
      expect(item.source).toBe(first.logId);
    }));

  it("requires applied evidence for the same normalized incident, even in a summary", () =>
    withTempDir(async cwd => {
      const { finish, read } = await setup(cwd);
      await finish({ openRisks: ["Café", "Y"] });
      const draft = await finish({ capture: "summary", incidents: [" CAFE\u0301 "] });
      expect(await read()).toEqual([]);
      await applyMemoryProposal({ cwd, id: draft.memoryProposalId! });
      const selected = (await listMemory({ cwd })).find(item => item.content === "Café");
      expect(await read()).toEqual([selected!.id]);
    }));

  it("does not restore a risk via drafts, unrelated approvals, raw logs or ignored fields", () =>
    withTempDir(async cwd => {
      const { base, finish, read } = await setup(cwd);
      await finish({ openRisks: ["error X"] });
      const draft = await finish({ memoryReview: true, incidents: ["error X"] });
      expect(await read()).toEqual([]);
      await rejectMemoryProposal({ cwd, id: draft.memoryProposalId! });
      await finish({ noMemoryProposal: true, incidents: ["error X"] });
      await finish({ importance: "trivial", incidents: ["error X"] });
      await addWorkLog({ ...base, incidents: ["error X"] });
      await finish({ result: "error X", applyInferredMemory: true });
      await finish({ incidents: ["Y"] });
      const [other] = (await listMemory({ cwd })).filter(item => item.content === "Y");
      expect(await read()).toEqual([other.id]);
    }));

  it("does not borrow history from a worker with the same skill, even before the first log", () =>
    withTempDir(async cwd => {
      const { finish } = await setup(cwd);
      await finish({ result: "A_RESULT", openRisks: ["A_RISK"], nextSteps: ["A_STEP"] });
      const brief = () => generateBrief({ cwd, project: "alpha", worker: "b", task: "Resume", budget: 3500 });
      const recent = await summarizeWorker(cwd, "b");
      const first = await brief();
      const summary = await refreshWorkerSummary({ cwd, name: "b" });
      for (const text of [recent, first.content, summary.content, (await brief()).content]) {
        expect(text).not.toMatch(/A_RESULT|A_RISK|A_STEP/);
      }
    }));

  it("omits old risks, old steps and pending summary fields from uncached history", () =>
    withTempDir(async cwd => {
      const { finish } = await setup(cwd);
      await finish({ openRisks: ["OLD_RISK"], nextSteps: ["OLD_STEP"] });
      await finish({ capture: "summary", result: "CURRENT_RESULT", incidents: ["DRAFT_INCIDENT"],
        decisions: ["DRAFT_DECISION"], nextSteps: ["CURRENT_STEP"] });
      const brief = await generateBrief({ cwd, project: "alpha", worker: "a", task: "Resume", budget: 3500 });
      for (const text of [await summarizeWorker(cwd, "a"), brief.content]) {
        expect(text).toContain("CURRENT_RESULT");
        expect(text).toContain("CURRENT_STEP");
        expect(text).not.toMatch(/OLD_RISK|OLD_STEP|DRAFT_/);
      }
    }));

  it("builds new briefs from current logs without overwriting an older saved summary", () =>
    withTempDir(async cwd => {
      const { finish } = await setup(cwd);
      await finish({ openRisks: ["OLD_RISK"], nextSteps: ["OLD_STEP"] });
      const saved = await refreshWorkerSummary({ cwd, name: "a" });
      expect(saved.content).toContain("OLD_RISK");
      await finish({ result: "CURRENT_RESULT" });
      const brief = await generateBrief({ cwd, project: "alpha", worker: "a", task: "Resume", budget: 3500 });
      expect(brief.content).not.toMatch(/OLD_RISK|OLD_STEP/);
      expect(brief.content).toContain("CURRENT_RESULT");
      expect(await readFile(saved.path, "utf8")).toEqual(saved.content);
    }));

  it("keeps the active risk local to its owner without turning it into another worker's incident", () =>
    withTempDir(async cwd => {
      const { finish, count, read } = await setup(cwd);
      await finish({ openRisks: ["X"] });
      await finish({ worker: "b" });
      expect(await count({ worker: "a" })).toBe(1);
      expect(await read("b")).toEqual([]);
      const current = await primeContext({ cwd, worker: "a", format: "json", mode: "plan" });
      expect(JSON.parse(current.content).openRisks).toEqual(["X"]);
    }));

  it("does not turn an unverified proposal into verified evidence through deduplication", () =>
    withTempDir(async cwd => {
      const { finish, read } = await setup(cwd);
      await finish({ openRisks: ["X"] });
      const draft = await finish({ memoryReview: true, incidents: ["X"] });
      const yaml = await readFile(draft.memoryProposalPath!, "utf8");
      expect(yaml).toContain("confidence: verified");
      await writeFile(draft.memoryProposalPath!, yaml.replace("confidence: verified", "confidence: unverified"));
      await applyMemoryProposal({ cwd, id: draft.memoryProposalId! });
      expect(await read()).toEqual([]);
    }));

  it("keeps approval scoped by project, skill and worker, even when deduplication reuses one ID", () =>
    withTempDir(async cwd => {
      const { finish, read } = await setup(cwd);
      await finish({ openRisks: ["X"] });
      const [item] = await listMemory({ cwd });
      await finish();
      await finish({ worker: "b" });
      expect(await read("b")).toEqual([]);
      await finish({ worker: "b", incidents: ["X"] });
      expect(await read("b")).toEqual([item.id]);
      expect(await read()).toEqual([]);
      await finish({ project: "beta", incidents: ["X"] });
      await finish({ skill: "another", incidents: ["X"] });
      expect(await read()).not.toContain(item.id);
    }));
});
