import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { bootstrapWorkspace } from "../src/core/bootstrap.js";
import { finishWork } from "../src/core/workflow.js";
import { withTempDir } from "./helpers.js";
import { cli } from "./setup-cli.js";

const saved = {
  task: "PRIVATE_TASK",
  result: "PRIVATE_RESULT",
  exportPolicy: "shared-only" as const,
  deny: ["deploy"]
};

describe("shared finish recommendations", { timeout: 30_000 }, () => {
  it.each([undefined, "default"])("plans without revealing whether a local action exists (worker %s)", worker =>
    withTempDir(async cwd => {
      await bootstrapWorkspace({ cwd, quick: true, codex: false, plugin: false, doctor: false, fixGitignore: false });
      const options = { ...saved, cwd, worker };
      const { nextCommand } = await finishWork(options);
      const hidden = await finishWork({
        ...options, nextSteps: ["PRIVATE_ACTION"], continueTask: "  ", mode: "execute"
      });
      expect(nextCommand).toContain("--mode plan");
      expect(hidden.nextCommand).toBe(nextCommand);
      expect(nextCommand).not.toMatch(/PRIVATE_|--project/);
      // Replay the generated review command, keeping its final quoted task as one argument.
      const [, flags, task] = nextCommand.match(/^briefops (.+) --task "([^"]+)"$/)!;
      const args = flags.split(" ");
      if (!worker) {
        const { stdout } = await cli(cwd, ...args, "--task", task);
        expect(JSON.parse(stdout)).toMatchObject({
          mode: "plan", exportPolicy: "shared-only", deny: ["write", "publish", "deploy", "share"], grants: []
        });
        expect(stdout).not.toMatch(/PRIVATE_|"worker"|"project"/);
      } else {
        const { stdout } = await cli(cwd, ...args, "--task", task, "--pack");
        const pack = await readFile(stdout.match(/^Saved portable resume pack: (.+)$/m)![1], "utf8");
        expect(pack).toContain("Plan only.");
        expect(pack).toContain("Denied actions: write, publish, deploy, share.");
        expect(pack).not.toMatch(/PRIVATE_|bounded loop|Execute only/);
      }
    }));

  it("keeps the caller's mode and denials for an explicit shared task", () =>
    withTempDir(async cwd => {
      await bootstrapWorkspace({ cwd, quick: true, codex: false, plugin: false, doctor: false, fixGitignore: false });
      const options = { ...saved, cwd, worker: "default", continueTask: "Check totals", mode: "execute" };
      expect((await finishWork(options)).nextCommand).toContain('--mode execute --deny deploy --task "Check totals"');
      expect((await finishWork({ ...options, deny: ["write"] })).nextCommand)
        .toContain('--mode plan --deny write,publish,deploy,share --task "Check totals"');
    }));
});
