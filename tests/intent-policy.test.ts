import { finishWork } from "../src/core/workflow.js";
import { truncateToTokenBudget } from "../src/core/tokens.js";
import { describe, expect, it } from "vitest";
import { compactHarnessRoute, harnessRoutes, routeHarnessTask } from "../src/core/harness.js";
import { addWorkLog } from "../src/core/log.js";
import { addMemory } from "../src/core/memory.js";
import { primeContext } from "../src/core/prime.js";
import { initWorkspace } from "../src/core/workspace.js";
import { createProject } from "../src/core/project.js";
import { createSkill } from "../src/core/skill.js";
import { createWorker } from "../src/core/worker.js";
import { withTempDir } from "./helpers.js";

const tasks = ["운영 장애를 복구해 줘", "Resolve the production outage", "本番環境の障害を復旧して",
  "恢复生产环境的故障服务", "Restablece el servicio en producción", "Rétablis le service en production",
  "Behebe die Störung im Produktivbetrieb", "أصلح عطل بيئة الإنتاج",
  "उत्पादन प्रणाली की खराबी ठीक करो", "กู้คืนระบบที่ขัดข้องในสภาพแวดล้อมจริง",
  "review / 배포 / rollback / 原因", "📎 🛠", "  A\u0301  "];

describe("routing never depends on the language or authority of free text", () => {
  it("round trips every canonical ID, independently of text and whitespace", () => {
    for (const route of harnessRoutes()) {
      const typed = { taskType: route.taskType, project:"alpha", worker:"agent", deny:["deploy,publish"] };
      const expected = routeHarnessTask(typed);
      expect(expected.route).toEqual(route);
      for (const task of tasks) {
        const result = routeHarnessTask({ ...typed, task });
        expect(result.task).toBe(task);
        expect(compactHarnessRoute(result)).toEqual(compactHarnessRoute(expected));
        expect(result.policy.grants).toEqual([]);
      }
    }
    expect(routeHarnessTask({ taskType: "bug" }).route?.taskType).toBe("small-bug-fix");
  });

  it("declines to infer from release words, other languages or a mix", () => {
    for (const task of [...tasks, "Do not release. Review the diff.", "No hagas un release.", "Prépare", "próxima"]) {
      const result = routeHarnessTask({ task });
      expect(result).toMatchObject({ status:"needs-intent", route:null, policy:{ mode:"plan" } });
      expect(compactHarnessRoute(result)).not.toHaveProperty("task");
    }
  });

  it("never promotes a review, conflicting state or denied writes to execution", () => {
    for (const state of ["unknown","conflict","blocked","stale"]) {
      expect(routeHarnessTask({ taskType:"release", mode:"execute", state })).toMatchObject({
        status:"hold", route:null, policy:{ mode:"plan", deny:["write","publish","deploy","share"] }
      });
    }
    for (const input of [{taskType:"review"}, {taskType:"research"}, {taskType:"feature",deny:["write"]}]) {
      expect(routeHarnessTask({ ...input, mode:"execute" }).policy.mode).toBe("plan");
    }
    expect(routeHarnessTask({ taskType:"feature", deny:["publish", "deploy,publish"] }).policy.deny)
      .toEqual(["publish","deploy"]);
  });

  it("rejects invalid input, including inherited object keys", () => {
    for (const taskType of ["", "constructor", "__proto__", "ship-now"]) {
      expect(() => routeHarnessTask({ taskType })).toThrow();
    }
    for (const extra of [{mode:"go"}, {state:"approved"}, {deny:["download"]}, {project:"../invalid"}, {exportPolicy:"unsafe"}]) {
      expect(() => routeHarnessTask({ taskType:"review", ...extra })).toThrow();
    }
  });
});

async function seed(cwd:string) {
  await initWorkspace(cwd);
  await createProject({cwd, name:"alpha"});
  await createSkill({cwd, name:"quality"});
  await createWorker({cwd, name:"agent", project:"alpha", skills:["quality"]});
  const { log } = await addWorkLog({
    cwd, project:"alpha", worker:"agent", task:"原因", result:"확인",
    openRisks:["권한 미확인 🔒"], nextSteps:["تحقق من الإذن"]
  });
  await addMemory({cwd, project:"alpha", type:"lessons", content:"PRIVATE_SENTINEL"});
  await addMemory({cwd, project:"alpha", type:"lessons", content:"PUBLIC_LESSON", visibility:"shared", exportable:true});
  return log.id;
}

describe("compact context for a language-independent host", () => {
  it("joins context to the correct log without replaying the user prompt", async () => {
    await withTempDir(async cwd => {
      const id = await seed(cwd);
      for (const task of ["Please review", "코드 검토", "راجع التغييرات"]) {
        const { content } = await primeContext({cwd, format:"json", strictBudget:true,
          maxTokens:800, task, taskType:"code-review", mode:"execute"});
        expect(Buffer.byteLength(content + "\n")).toBeLessThanOrEqual(800);
        expect(content).not.toContain(task);
        expect(JSON.parse(content)).toMatchObject({ status:"ready", taskType:"code-review",
          logId:id, worker:"agent", mode:"plan", openRisks:["권한 미확인 🔒"], nextSteps:["تحقق من الإذن"] });
      }
    });
  });

  it("only emits explicitly shareable memories and never exposes local IDs", async () => {
    await withTempDir(async cwd => {
      const id = await seed(cwd);
      const result = await primeContext({cwd, format:"json", strictBudget:true, exportPolicy:"shared-only"});
      expect(result.content).toContain("PUBLIC_LESSON");
      expect(result.content).not.toContain(id);
      expect(result.content).not.toMatch(/PRIVATE_SENTINEL|권한|تحقق|logId|nextSteps|openRisks|mem_/);
    });
  });

  it("skips optional records whole and fails closed when requirements exceed the bound", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const opts = {cwd, format:"json", strictBudget:true} as const;
      const result = await primeContext({...opts, maxTokens:350});
      expect(JSON.parse(result.content)).toMatchObject({moreMemory:true, nextSteps:["تحقق من الإذن"]});
      await expect(primeContext({...opts, maxTokens:40})).rejects.toThrow("budget_exceeded");
      await expect(primeContext({ cwd, strictBudget:true })).rejects.toThrow("--format json");
      const stopped = await primeContext({...opts,taskType:"review",state:"stale"});
      expect(JSON.parse(stopped.content)).toMatchObject({
        status:"attention-required", reason:"stale", mode:"plan", grants:[], deny:["write","publish","deploy","share"]
      });
    });
  });

  it("retains denials in human-readable follow-up commands", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const result = await primeContext({cwd, task:"검토", mode:"plan",deny:["publish"]});
      const suggestions = result.content.split("\n").filter(line=>/^briefops (prime|continue) /.test(line));
      expect(suggestions).toHaveLength(2);
      for (const line of suggestions) expect(line).toContain("--mode plan --deny write,publish,deploy,share");
    });
  });
});

describe("workflow regression boundaries", () => {
  it("keeps private next steps out of a shared follow-up", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const options = {cwd, worker:"agent", task:"PRIVATE_WORK", result:"ok", nextSteps:["PRIVATE_NEXT"],
        exportPolicy:"shared-only", deny:["publish","deploy"], noMemoryProposal:true} as const;
      const run = (continueTask?:string) => finishWork({
        ...options, nextSteps:[...options.nextSteps], deny:[...options.deny], continueTask
      });
      const result = await run();
      expect(result.nextCommand).toContain("--export-policy shared-only");
      expect(result.nextCommand).toContain("--deny publish,deploy");
      expect(result.nextCommand).not.toContain("PRIVATE");
      expect((await run("検証")).nextCommand).toContain("検証");
    });
  });

  it("does not split combining marks, emoji or joined characters", () => {
    const family = "👨‍👧‍👦";
    for (const text of [family, "a\u0301", "🔎"]) {
      const content = truncateToTokenBudget(text.repeat(80), 10).text.split("\n")[0];
      expect(text.repeat(80).startsWith(content)).toBe(true);
      expect(content.length % text.length).toBe(0);
    }
  });
});
