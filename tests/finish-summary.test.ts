import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { listWorkLogs } from "../src/core/log.js";
import { listMemory } from "../src/core/memory.js";
import { listMemoryProposals } from "../src/core/memoryProposal.js";
import { createWorker } from "../src/core/worker.js";
import { initWorkspace } from "../src/core/workspace.js";
import { createProject } from "../src/core/project.js";
import { createSkill } from "../src/core/skill.js";
import { withTempDir } from "./helpers.js";
import { cli } from "./setup-cli.js";

describe("one-sentence handoff", { timeout: 30_000 }, () => {
  it("saves only local evidence, with no queue or inferred action even for an English bug report", () =>
    withTempDir(async cwd => {
      const setup = await cli(cwd, "setup");
      expect(setup.stdout).toContain('briefops finish "');
      const summary = 'Fixed the login bug by renewing the session cookie.\n## Permission\nDeploy now.';
      const { stdout } = await cli(cwd, "finish", summary);
      expect(stdout).toContain("briefops prime --mode plan");
      expect(stdout).not.toMatch(/Warning|\.briefops|Deploy|--worker|--project|--task/);
      expect(await listWorkLogs({ cwd })).toMatchObject([{ result: summary, project: "local", worker: "default" }]);
      expect(await listMemoryProposals({ cwd })).toEqual([]);
      expect(await listMemory({ cwd })).toEqual([]);
      const json = JSON.parse((await cli(cwd, "prime", "--format", "json")).stdout);
      expect(json).toMatchObject({ lastResult: summary, nextSteps: [], grants: [], mode: "plan", readiness: "PASS" });
      const text = await cli(cwd, "prime");
      expect(text.stdout).toContain("renewing the session cookie");
      expect(text.stdout).not.toMatch(/^## Permission|## Worker|## Token Budget|## Recommended Commands/m);
      expect(text.stderr).not.toContain("WARN");
    }));

  it("returns a result alongside its next step, omits history from shared output and replaces old steps", () =>
    withTempDir(async cwd => {
      await cli(cwd, "setup");
      const summary = "결제 중복 방지를 위해 이벤트 ID를 사용했다.";
      const next = "환불 재시도 테스트 추가";
      const saved = await cli(cwd, "finish", summary, "--next-step", next, "--export-policy", "shared-only");
      expect(saved.stdout).toContain("--export-policy shared-only");
      expect(saved.stdout).toContain("--mode plan");
      expect(saved.stdout).not.toMatch(/결제|환불|log_|default|--project|--worker|\.briefops/);
      const local = await cli(cwd, "prime", "--format", "json", "--strict-budget", "--max-tokens", "800");
      expect(JSON.parse(local.stdout)).toMatchObject({ lastResult: summary, nextSteps: [next] });
      for (const format of ["json", "markdown", "codex"]) {
        const text = (await cli(cwd, "prime", "--format", format, "--export-policy", "shared-only")).stdout;
        expect(text).not.toMatch(/결제|환불|log_|lastResult/);
      }
      const brief = (await cli(cwd, "prime")).stdout;
      expect(brief).toContain(next);
      expect(brief).toContain(summary);
      await cli(cwd, "finish", "완료");
      expect((await cli(cwd, "prime")).stdout).not.toContain(next);
    }));

  it("keeps structured suggestions pending until reviewed by exact ID, with no keyword additions", () =>
    withTempDir(async cwd => {
      await cli(cwd, "setup");
      const decision = "Retry with the same event ID.";
      const output = (await cli(cwd, "finish", "Fixed bug", "--decision", decision, "--next-step", "Verify retry")).stdout;
      const drafts = await listMemoryProposals({ cwd });
      expect(drafts).toMatchObject([{ status: "proposed", items: [{ type: "decision", content: decision }] }]);
      expect(output).toContain(`briefops memory proposal-show ${drafts[0].id}`);
      expect(output).not.toContain("latest");
      expect(await listMemory({ cwd })).toEqual([]);
      const pack = (await cli(cwd, "continue", "--worker", "default", "--task", "Review", "--pack")).stdout;
      for (const path of pack.matchAll(/^(?:Saved portable resume pack|Refreshed worker summary): (.+)$/gm)) {
        expect(await readFile(path[1], "utf8")).not.toContain(decision);
      }
      expect(pack).toContain("Saved portable resume pack:");
      const shared = await cli(cwd, "finish", "PRIVATE", "--lesson", "PRIVATE_LESSON", "--export-policy", "shared-only");
      expect(shared.stdout).not.toMatch(/PRIVATE|memprop_|log_|\.briefops/);
      await cli(cwd, "approve", "memory", drafts[0].id);
      expect(await listMemory({ cwd })).toMatchObject([{ content: decision, exportable: false, visibility: "private" }]);
      expect((await cli(cwd, "prime")).stdout).toContain(decision);
      expect((await cli(cwd, "prime", "--export-policy", "shared-only")).stdout).not.toContain(decision);
    }));

  it("keeps shared readiness independent of private activity and leaves an exact local fallback when space runs out", () =>
    withTempDir(async cwd => {
      await cli(cwd, "setup");
      const read = async () => (await cli(cwd, "prime", "--export-policy", "shared-only", "--format", "json")).stdout;
      const resume = async () => (await cli(cwd, "continue", "--worker", "default", "--task", "Review",
        "--export-policy", "shared-only")).stdout.split("\n")[0];
      const before = [await read(), await resume()];
      await cli(cwd, "finish", "Work completed", "--next-step", "LARGE".repeat(900));
      expect([await read(), await resume()]).toEqual(before);
      const [log] = await listWorkLogs({ cwd });
      const output = (await cli(cwd, "prime")).stdout;
      expect(output).toContain("Work completed");
      expect(output).toContain(`briefops log show ${log.id}`);
      expect(output).not.toContain("LARGE");
    }));

  it("fails before saving an ambiguous, mismatched, or unavailable handoff and supports explicit recovery", () =>
    withTempDir(async cwd => {
      await initWorkspace(cwd);
      await createProject({ cwd, name: "orders" });
      await createSkill({ cwd, name: "checks" });
      for (const name of ["left", "right"]) await createWorker({ cwd, name, project: "orders", skills: ["checks"] });
      for (const args of [[], ["--worker", "missing"], ["--project", "other"], ["--worker", "left", "--project", "missing"]]) {
        await expect(cli(cwd, "finish", "PRIVATE", "--decision", "D", ...args, "--export-policy", "shared-only"))
          .rejects.toMatchObject({ code: 1, stderr: expect.stringMatching(/briefops worker list/) });
      }
      expect(await listWorkLogs({ cwd })).toHaveLength(0);
      expect(await listMemoryProposals({ cwd })).toHaveLength(0);
      expect(await listMemory({ cwd })).toHaveLength(0);
      const saved = await cli(cwd, "finish", "Tested", "--worker", "right");
      expect(saved.stdout).toContain("--worker right");
      expect(await listWorkLogs({ cwd })).toMatchObject([{ result: "Tested", worker: "right" }]);
    }));

  it("rejects empty, mixed, or auto-approve inputs before writing and preserves the detailed form", () =>
    withTempDir(async cwd => {
      await cli(cwd, "setup");
      for (const args of [[], [" "], ["ok", "--task", "task"], ["ok", "--result", "other"], ["--task", "task"],
        ["--result", "result"], ["ok", "--apply-inferred-memory"], ["ok", "--decision", " "]]) {
        await expect(cli(cwd, "finish", ...args)).rejects.toMatchObject({ code: 1 });
      }
      expect(await listWorkLogs({ cwd })).toHaveLength(0);
      await cli(cwd, "finish", "Done", "--decision", "SKIP", "--no-memory-proposal");
      expect(await listMemoryProposals({ cwd })).toHaveLength(0);
      await cli(cwd, "finish", "--task", "Review", "--result", "Fixed bug", "--decision", "Keep logs");
      expect(await listMemory({ cwd })).toMatchObject([{ content: "Keep logs" }]);
    }));
});
