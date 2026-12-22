import { describe, expect, it } from "vitest";
import { initWorkspace } from "../src/core/workspace.js";
import { createProject } from "../src/core/project.js";
import { createSkill } from "../src/core/skill.js";
import { createWorker } from "../src/core/worker.js";
import { primeContext } from "../src/core/prime.js";
import { addWorkLog } from "../src/core/log.js";
import { withTempDir } from "./helpers.js";

describe("compact resume", () => {
  it("puts current risk and next action ahead of boilerplate when space is tight", async () => {
    await withTempDir(async cwd => {
      await initWorkspace(cwd);
      await createProject({ cwd, name: "alpha" });
      await createSkill({ cwd, name: "review" });
      await createWorker({ cwd, name: "worker", project: "alpha", skills: ["review"] });
      await addWorkLog({
        cwd, worker: "worker", project: "alpha", task: "점검", result: "완료",
        openRisks: ["호환성 미확인"], nextSteps: ["Node 20 빌드 확인"]
      });
      const result = await primeContext({cwd, worker: "worker", task: "배포 검토", maxTokens: 200, format: "codex"});
      expect(result.content).toContain("호환성 미확인");
      expect(result.content).toContain("Node 20 빌드 확인");
      expect(result.tokens).toBeLessThanOrEqual(200);
    });
  });
});
