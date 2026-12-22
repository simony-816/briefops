import { writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { initWorkspace } from "../src/core/workspace.js";
import { finishWork } from "../src/core/workflow.js";
import { listMemory } from "../src/core/memory.js";
import { listMemoryProposals, readMemoryProposal } from "../src/core/memoryProposal.js";
import { withTempDir } from "./helpers.js";

describe("finish memory follows structured fields", () => {
  it.each([
    ["Found a failing test and an error", "Must verify deployment", "Require a review"],
    ["오류 발생", "배포 확인 필요", "검토 필요"],
    ["出现错误", "检查发布", "需要审查"],
    ["فشل الاختبار", "تحقق من النشر", "تلزم المراجعة"]
  ])("applies only explicit fields for %s", async (result, nextStep, decision) => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const finished = await finishWork({
        cwd, task: "A", result, nextSteps: [nextStep], notes: "decision: other",
        decisions: [decision], incidents: ["B"], lessons: ["C"], openRisks: ["D"]
      });
      expect(finished.memoryProposalStatus).toBe("applied");
      expect(finished.memoryCreated).toBe(4);
      const items = await listMemory({ cwd });
      expect(items).toHaveLength(4);
      expect(items.map((item) => [item.type, item.content])).toEqual(expect.arrayContaining([
        ["decision", decision], ["incident", "B"], ["lesson", "C"], ["incident", "D"]
      ]));
      for (const item of items) {
        expect(item).toMatchObject({
          confidence: "verified", source: finished.logId, visibility: "private", exportable: false
        });
      }
    });
  });

  it("uses the current saved log without rescanning unrelated history", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      await writeFile(path.join(cwd, ".briefops/logs", "older.yaml"), "invalid: [");
      const result = await finishWork({ cwd, task: "A", result: "OK", lessons: ["新規"] });
      expect(result.memoryProposalStatus).toBe("applied");
      expect((await listMemory({ cwd }))[0]).toMatchObject({ source: result.logId, content: "新規" });
    });
  });

  it("treats free-form legacy prefixes as unverified suggestions", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const finished = await finishWork({
        cwd, task: "A", result: "OK", notes: "decision: 確認が必要\nfact: 확인"
      });
      expect(finished.memoryProposalStatus).toBe("proposed");
      expect(await listMemory({ cwd })).toHaveLength(0);
      const proposal = await readMemoryProposal(cwd, finished.memoryProposalId!);
      expect(proposal.items.map((item) => [item.type, item.origin, item.confidence])).toEqual([
        ["decision", "inferred", "unverified"], ["fact", "inferred", "unverified"]
      ]);
      expect(finished.warnings.join(" ")).not.toContain("by --memory-review");
    });
  });

  it("proposes any incident-marked result without silently verifying it", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const finished = await finishWork({ cwd, task: "A", result: "通信障害", importance: "incident" });
      expect(finished.memoryProposalStatus).toBe("proposed");
      const proposal = await readMemoryProposal(cwd, finished.memoryProposalId!);
      expect(proposal.items).toMatchObject([
        { type: "incident", content: "通信障害", confidence: "unverified", origin: "inferred" }
      ]);
      expect(await listMemory({ cwd })).toHaveLength(0);
    });
  });

  it("gives opt-out and review priority over applying inferred entries", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const common = { cwd, task: "A", result: "Found a bug", decisions: ["計画"], applyInferredMemory: true };
      await finishWork({ ...common, noMemoryProposal: true });
      expect(await listMemoryProposals({ cwd })).toHaveLength(0);
      const reviewed = await finishWork({ ...common, memoryReview: true });
      expect(reviewed.memoryProposalStatus).toBe("proposed");
      expect(await listMemory({ cwd })).toHaveLength(0);
      const applied = await finishWork(common);
      expect(applied.memoryCreated).toBe(2);
      expect((await listMemory({ cwd, type: "incidents" }))[0].confidence).toBe("unverified");
    });
  });
});
