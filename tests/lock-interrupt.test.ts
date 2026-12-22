import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import { readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it, vi } from "vitest";
import { withWorkspaceLock } from "../src/core/lock.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

const run = promisify(execFile);
const loader = path.resolve("node_modules/tsx/dist/loader.mjs");
const lockModule = pathToFileURL(path.resolve("src/core/lock.ts")).href;

describe("workspace lock lifetime", { timeout: 30_000 }, () => {
  it.skipIf(process.platform === "win32").each(["SIGINT", "SIGTERM"])(
    "finishes nested writes and releases locks before exiting on %s",
    (signal) => withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const script = `
        import { withWorkspaceLock } from ${JSON.stringify(lockModule)};
        import { writeFile } from "node:fs/promises";
        import { setTimeout } from "node:timers/promises";
        await withWorkspaceLock({ name: "workflow" }, () =>
          withWorkspaceLock({ name: "memory" }, async () => {
            process.kill(process.pid, "${signal}");
            await setTimeout(100);
            await writeFile("completed", "ok");
          })
        );
      `;
      await expect(run(process.execPath, ["--import", loader, "--input-type=module", "-e", script], {
        cwd, timeout: 15_000
      })).rejects.toMatchObject({ signal, stderr: expect.stringMatching(/before retrying/) });
      expect(await readFile(path.join(cwd, "completed"), "utf8")).toBe("ok");
      expect(await readdir(path.join(cwd, ".briefops/.locks"))).toEqual([]);
      await expect(withWorkspaceLock({ cwd, name: "workflow", timeoutMs: 0 }, async () => "ok"))
        .resolves.toBe("ok");
    })
  );

  it.skipIf(process.platform === "win32")("leaves the active owner alone when an interrupted client was waiting", () =>
    withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      await withWorkspaceLock({ cwd, name: "workflow" }, async () => {
        const file = path.join(cwd, ".briefops/.locks/workflow.lock");
        const original = await readFile(file, "utf8");
        const script = `
          import { withWorkspaceLock } from ${JSON.stringify(lockModule)};
          // Reinstalling a listener on each retry can swallow a queued signal.
          let registrations = 0;
          process.on("newListener", name => {
            if (name === "SIGINT" && ++registrations > 1) throw new Error("signal handler churn");
          });
          setTimeout(() => process.kill(process.pid, "SIGINT"), 100);
          await withWorkspaceLock({ name: "workflow", timeoutMs: 2000 }, async () => process.exit(42));
        `;
        await expect(run(process.execPath, ["--import", loader, "--input-type=module", "-e", script], {
          cwd, timeout: 15_000
        })).rejects.toMatchObject({ signal: "SIGINT" });
        expect(await readFile(file, "utf8")).toBe(original);
      });
    }));

  it("leaves another owner's replacement in place when a write fails", () =>
    withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const file = path.join(cwd, ".briefops/.locks/workflow.lock");
      const replacement = "name: workflow\npid: 12345\n";
      await expect(withWorkspaceLock({ cwd, name: "workflow" }, async () => {
        await rename(file, file + ".old");
        await writeFile(file, replacement);
        throw new Error("aborted");
      })).rejects.toThrow("aborted");
      expect(await readFile(file, "utf8")).toBe(replacement);
    }));

  it.each(["partial", "replaced", "cleanup denied"])(
    "preserves the original lock metadata error and only cleans its own file (%s)",
    (scenario) => withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const file = path.join(cwd, ".briefops/.locks/workflow.lock");
      const failure = Object.assign(new Error("no space left"), { code: "ENOSPC" });
      const open = fs.open;
      const callback = vi.fn(async () => "unreachable");
      try {
        vi.spyOn(fs, "open").mockImplementation(async (...args) => {
          const handle = await open(...args);
          if (args[0] === file) {
            vi.spyOn(handle, "writeFile").mockImplementationOnce(async () => {
              await handle.write("partial");
              if (scenario === "replaced") {
                await rename(file, file + ".old");
                await writeFile(file, "another");
              }
              if (scenario === "cleanup denied") {
                vi.spyOn(fs, "unlink").mockRejectedValueOnce(new Error("access denied"));
              }
              throw failure;
            });
          }
          return handle;
        });
        await expect(withWorkspaceLock({ cwd, name: "workflow" }, callback)).rejects.toBe(failure);
      } finally {
        vi.restoreAllMocks();
      }
      expect(callback).not.toHaveBeenCalled();
      if (scenario === "partial") {
        await expect(withWorkspaceLock({ cwd, name: "workflow", timeoutMs: 0 }, async () => "ok"))
          .resolves.toBe("ok");
      } else {
        expect(await readFile(file, "utf8")).toBe(scenario === "replaced" ? "another" : "partial");
      }
    })
  );

  it("respects host signal handlers and restores listeners after errors and contention", () =>
    withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const host = () => {};
      process.on("SIGINT", host);
      try {
        const int = process.listeners("SIGINT");
        const term = process.listeners("SIGTERM");
        const options = { cwd, name: "workflow", timeoutMs: 0 };
        await expect(withWorkspaceLock(options, async () => {
          expect(process.listeners("SIGINT")).toEqual(int);
          await withWorkspaceLock(options, async () => "unreachable");
        })).rejects.toThrow("already held");
        expect(process.listeners("SIGINT")).toEqual(int);
        expect(process.listeners("SIGTERM")).toEqual(term);
      } finally {
        process.off("SIGINT", host);
      }
    }));
});
