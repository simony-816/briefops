import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { bootstrapWorkspace } from "../src/core/bootstrap.js";
import { readBriefOpsConfig, setDefaultWorker } from "../src/core/config.js";
import { projectFilePath, skillFilePath, workerFilePath, workspacePaths } from "../src/core/paths.js";
import { createProject } from "../src/core/project.js";
import { createWorker, readWorker } from "../src/core/worker.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

const run = promisify(execFile);
const cli = (cwd: string, ...args: string[]) => run(process.execPath, [
  "--import", path.resolve("node_modules/tsx/dist/loader.mjs"), path.resolve("src/index.ts"), ...args
], { cwd });

describe("bootstrap --quick", () => {
  it("prints a runnable finish, prime and resume example from a fresh CLI", async () => {
    await withTempDir(async (cwd) => {
      const { stdout } = await cli(cwd, "bootstrap", "--quick");
      expect(stdout).toContain("project local, worker default, skill general");
      const commands = stdout.split("\n").filter((line) => line.startsWith("- briefops "));
      expect(commands).toHaveLength(3);
      const results = [];
      for (const line of commands) {
        // Feed the displayed arguments to the CLI without invoking a shell.
        const args = Array.from(line.matchAll(/"([^"]*)"|(\S+)/g), (match) => match[1] ?? match[2]);
        results.push((await cli(cwd, ...args.slice(2))).stdout);
      }
      expect(results[0]).toContain("Added work log:");
      expect(results[1]).toContain("Status: ready");
      expect(results[1]).toContain("Check the first handoff.");
      expect(results[2]).toContain("Saved portable resume pack:");
    });
  }, 30_000);

  it("selects a working profile without optional integrations or sample logs", async () => {
    await withTempDir(async (cwd) => {
      const result = await bootstrapWorkspace({
        cwd, quick: true, codex: false, plugin: false, fixGitignore: false, doctor: false
      });
      expect(result.agentsPath).toBeUndefined();
      expect(result.gitignorePath).toBeUndefined();
      expect(result.pluginRoot).toBeUndefined();
      expect(result.stability).toBeUndefined();
      expect(result.privacy).toBeUndefined();
      expect((await readBriefOpsConfig(cwd)).defaults).toEqual({ project: "local", worker: "default" });
      expect(await readWorker(cwd, "default")).toMatchObject({ project: "local", default_skills: ["general"] });
      expect(await fs.readdir(workspacePaths(cwd).logs)).toEqual([]);
      expect(await fs.readdir(cwd)).toEqual([".briefops"]);
    });
  });

  it("preserves a working starter profile and local edits even on a forced repeat", async () => {
    await withTempDir(async (cwd) => {
      const first = await bootstrapWorkspace({ cwd, quick: true });
      const files = [
        workspacePaths(cwd).config, projectFilePath(cwd, "local"), skillFilePath(cwd, "general"),
        workerFilePath(cwd, "default"), path.join(workspacePaths(cwd).codexPrompts, "prime.md")
      ];
      for (const file of files) await fs.appendFile(file, "\n# Local edit\n");
      const before = await Promise.all(files.map((file) => fs.readFile(file, "utf8")));
      const second = await bootstrapWorkspace({ cwd, quick: true, force: true });
      expect(second.created).toEqual([]);
      expect(second.nextCommands).toEqual(first.nextCommands);
      expect(await Promise.all(files.map((file) => fs.readFile(file, "utf8")))).toEqual(before);
    });
  });

  it("keeps existing repository guidance on first use", async () => {
    await withTempDir(async (cwd) => {
      const agents = path.join(cwd, "AGENTS.md");
      await fs.writeFile(agents, "Team instructions\n");
      const result = await bootstrapWorkspace({ cwd, quick: true });
      expect(result.agentsPath).toBeUndefined();
      expect(result.warnings).toContain("Kept existing AGENTS.md. Codex guidance was skipped.");
      expect(await fs.readFile(agents, "utf8")).toBe("Team instructions\n");
      expect(result.stability?.ok).toBe(true);
      expect(result.privacy?.ok).toBe(true);
    });
  });

  it("leaves a selected worker and existing project untouched on conflict, even with --force", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const project = await createProject({ cwd, name: "local", description: "Existing project" });
      await createWorker({ cwd, name: "someone", project: "local" });
      await setDefaultWorker({ cwd, worker: "someone" });
      const config = await fs.readFile(workspacePaths(cwd).config, "utf8");
      await expect(bootstrapWorkspace({ cwd, quick: true, force: true })).rejects.toThrow(/worker list/);
      expect(await fs.readFile(workspacePaths(cwd).config, "utf8")).toBe(config);
      expect(await fs.readFile(project.path, "utf8")).toContain("Existing project");
      expect(await fs.readdir(workspacePaths(cwd).skills)).toEqual([]);
      expect(await fs.readdir(cwd)).toEqual([".briefops"]);
    });
  });

  it("rejects a partial starter without recreating or overwriting anything", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      await createWorker({ cwd, name: "default", project: "local", skills: ["general"] });
      await setDefaultWorker({ cwd, worker: "default" });
      await expect(bootstrapWorkspace({ cwd, quick: true })).rejects.toThrow("Project not found: local");
      expect(await fs.readdir(workspacePaths(cwd).projects)).toEqual([]);
      expect(await fs.readdir(workspacePaths(cwd).skills)).toEqual([]);
      expect(await fs.readdir(cwd)).toEqual([".briefops"]);
    });
  });
});
