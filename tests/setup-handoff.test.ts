import { describe, expect, it } from "vitest";
import { withTempDir } from "./helpers.js";
import { cli } from "./setup-cli.js";

describe("handoff after setup", { timeout: 30_000 }, () => {
  it.each([
    ["결제 작업 이어가기", "재시도마다 시각이 달라지므로 이벤트 ID로 중복을 판별한다.", "환불 재시도 테스트 추가", "이벤트 ID", "환불 재시도"],
    ["Continue the checkout task", "Use event IDs because timestamps change on a retry.", "Add a replay test for refunds.", "event IDs", "replay test"]
  ])("recovers an unprompted decision in a fresh process for %s", (task, decision, next, key, action) =>
    withTempDir(async cwd => {
      await cli(cwd, "setup");
      const read = async (...options: string[]) => (await cli(cwd, "prime", "--task", task, ...options)).stdout;
      const empty = await read();
      expect(empty).not.toContain(decision);
      expect(empty).not.toContain(next);
      await cli(cwd, "finish", "--task", "Payments", "--result", "Tested", "--decision", decision, "--next-step", next);
      const local = await read();
      expect(local).toContain(decision);
      expect(local).toContain(next);
      await cli(cwd, "memory", "add", "--project", "local", "--type", "facts",
        "--content", "PUBLIC_FIXTURE", "--visibility", "shared", "--exportable");
      for (const format of ["markdown", "codex", "json"]) {
        const shared = await read("--format", format, "--export-policy", "shared-only");
        if (format === "json") expect(JSON.parse(shared).status).toBe("ready");
        else expect(shared).toContain("Status: ready");
        expect(shared).toContain("PUBLIC_FIXTURE");
        expect(shared).not.toContain(key);
        expect(shared).not.toContain(action);
        expect(shared).not.toContain(decision);
        expect(shared).not.toContain(next);
      }
    }));

  it("resumes the selected worker after other workers with the same skill finish", () =>
    withTempDir(async cwd => {
      await cli(cwd, "setup");
      await cli(cwd, "finish", "--skill", "general", "--task", "Earlier", "--result", "PAST", "--next-step", "STALE");
      const latest = await cli(cwd, "finish", "--skill", "general", "--task", "Own", "--result", "OWN_RESULT");
      const logId = latest.stdout.match(/Added work log: (\S+)/)?.[1];
      expect(logId).toBeTruthy();
      await cli(cwd, "project", "create", "elsewhere");
      for (const project of ["local", "elsewhere"]) {
        const worker = "other-" + project;
        await cli(cwd, "worker", "create", worker, "--project", project, "--skills", "general");
        await cli(cwd, "finish", "--project", project, "--worker", worker, "--skill", "general", "--task", "Test",
          "--result", "OTHER_RESULT", "--next-step", "OTHER_STEP");
      }
      const { stdout } = await cli(cwd, "prime", "--format", "json", "--mode", "plan");
      expect(JSON.parse(stdout)).toMatchObject({ logId, worker: "default", project: "local", lastResult: "OWN_RESULT", nextSteps: [] });
      expect(stdout).not.toMatch(/OTHER_|PAST|STALE/);
    }));
});
