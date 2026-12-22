import { describe, expect, it } from "vitest";
import { addMemory, addMemoryIfMissing, selectRelevantMemory, taskKeywords } from "../src/core/memory.js";
import { inspectMemoryHygiene } from "../src/core/memoryHygiene.js";
import { addWorkLog } from "../src/core/log.js";
import { generateHandoff } from "../src/core/handoff.js";
import { taskMatcher } from "../src/core/searchText.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

describe("language-independent retrieval", () => {
  it("keeps short terms, numbers and combining marks in canonical form", () => {
    const text = "API répAREr 장애 修复故障 障害復旧 إصلاح العطل सुधार पुनः ВОССТАНОВЛЕНИЕ ١٢ clé";
    expect([...taskKeywords(text.normalize("NFD"))]).toEqual(text.toLowerCase().split(" "));
    expect([...taskKeywords("UI_UI 継続-作業")]).toEqual(["ui", "継続", "作業"]);
  });

  it("keeps a bounded, weaker score for an attached particle and rejects interior noise", () => {
    const query = taskMatcher("배포를 준비");
    expect(query("배포").score).toBeGreaterThan(0);
    expect(query("배포").score).toBeLessThan(query("배포를").score);
    expect(taskMatcher("API")("rapid").score).toBe(0);
    expect(taskMatcher("foo bar baz qux five six")("foo bar baz qux five six").terms).toHaveLength(4);
  });

  it("ranks exact terms before embedded terms and ignores repeated fragments", async () => {
    await withTempDir(async cwd => {
      await initWorkspace(cwd);
      const add = (content: string) => addMemory({cwd, type: "lessons", content, project: "alpha"});
      await add("障害復旧");
      await add("本番の障害復旧を検証する".repeat(8));
      await add("別の話題");
      const result = await selectRelevantMemory({cwd, project: "alpha", task: "障害復旧", maxTokens: 400});
      expect(result.items.map(item => item.content)).toEqual([
        "障害復旧", "本番の障害復旧を検証する".repeat(8), "別の話題"
      ]);
      expect(result.selections[1].score).toBeGreaterThan(result.selections[2].score);
    });
  });

  it("matches short terms in an unspaced task against allowed memory only", async () => {
    await withTempDir(async cwd => {
      await initWorkspace(cwd);
      const shared = {cwd, project: "alpha", type: "lessons", visibility: "shared", exportable: true};
      await addMemory({...shared, content: "缓存策略"});
      await addMemory({...shared, content: "无关信息"});
      await addMemory({...shared, project: "beta", content: "检查缓存状态 其他"});
      await addMemory({...shared, visibility: "private", content: "检查缓存状态 私人"});
      const result = await selectRelevantMemory({
        cwd, project: "alpha", task: "检查缓存状态", exportPolicy: "shared-only", maxTokens: 300
      });
      expect(result.items.map(item => item.content)).toEqual(["缓存策略", "无关信息"]);
      expect(result.selections[0].score).toBeGreaterThan(result.selections[1].score);
    });
  });

  it("normalizes search copies and scopes duplicate warnings without changing stored text", async () => {
    await withTempDir(async cwd => {
      await initWorkspace(cwd);
      const opts = {cwd, type: "lessons", project: "alpha", content: "réparer 障害"};
      const original = opts.content.normalize("NFD");
      const first = await addMemory({...opts, content: original});
      const repeat = await addMemoryIfMissing(opts);
      expect(repeat.created).toBe(false);
      expect(repeat.item.content).toBe(original);
      const duplicate = await addMemory(opts);
      await addMemory({...opts, content: "réparer 機能"});
      await addMemory({...opts, project: "beta"});
      await addMemory({...opts, visibility: "shared", exportable: true});
      const report = await inspectMemoryHygiene({cwd});
      expect(report.duplicateLike).toHaveLength(1);
      expect(report.duplicateLike[0].ids.sort()).toEqual([first.id, duplicate.id].sort());
    });
  });

  it("uses the same no-space matching for handoff log selection", async () => {
    await withTempDir(async cwd => {
      await initWorkspace(cwd);
      await addWorkLog({cwd, task: "ระบบขัดข้อง", result: "พบสาเหตุแล้ว"});
      await new Promise(resolve => setTimeout(resolve, 5));
      for (let i = 0; i < 6; i++) {
        await addWorkLog({cwd, task: "unrelated " + i, result: "ok"});
      }
      const result = await generateHandoff({cwd, task: "ขัดข้อง", save: false});
      expect(result.content).toContain("พบสาเหตุแล้ว");
    });
  });
});
