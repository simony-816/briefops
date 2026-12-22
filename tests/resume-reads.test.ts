import { describe, expect, it, vi } from "vitest";
import { withResumeReads, readLogsOnce } from "../src/core/resumeReads.js";
import { initWorkspace } from "../src/core/workspace.js";
import { addWorkLog, listWorkLogs } from "../src/core/log.js";
import { addMemory, listMemory, taskKeywords } from "../src/core/memory.js";
import { withTempDir } from "./helpers.js";

describe("CLI resume reads", () => {
  it("shares parallel reads only within the same workspace and invocation", async () => {
    const load = vi.fn(async () => []);
    await withResumeReads(async () => {
      await Promise.all([readLogsOnce("a", load), readLogsOnce("a", load)]);
      await readLogsOnce("b", load);
      expect(load).toHaveBeenCalledTimes(2);
    });
    await withResumeReads(() => readLogsOnce("a", load));
    expect(load).toHaveBeenCalledTimes(3);
    await readLogsOnce("a", load);
    await readLogsOnce("a", load);
    expect(load).toHaveBeenCalledTimes(5);
  });

  it("re-filters every view and sees subsequent changes on a fresh command", async () => {
    await withTempDir(async cwd => {
      for (const project of ["alpha", "beta"]) {
        if (project === "alpha") await initWorkspace(cwd);
        await addWorkLog({cwd, project, task: project, result: "verified"});
        await addMemory({cwd, type: "decisions", project, content: project});
      }
      await withResumeReads(async () => {
        for (const project of ["beta", "alpha"]) {
          const logs = await listWorkLogs({cwd, project, limit: 1});
          expect(logs.map(l => l.task)).toEqual([project]);
          expect((await listMemory({cwd, project})).map(m => m.content)).toEqual([project]);
        }
      });
      await addWorkLog({cwd, project: "beta", task: "latest", result: "updated"});
      await addMemory({cwd, type: "decisions", project: "beta", content: "latest"});
      await withResumeReads(async () => {
        expect(await listWorkLogs({cwd, project: "beta"})).toHaveLength(2);
        expect(await listMemory({cwd, project: "beta"})).toHaveLength(2);
      });
    });
  });

  it("keeps short terms across writing systems", () => {
    expect([...taskKeywords("배포 실패 롤백 인증 오류 API documentation")]).toEqual(
      ["배포", "실패", "롤백", "인증", "오류", "api", "documentation"]);
  });
});
