import { execFileSync } from "node:child_process";
import * as fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readBriefOpsConfig } from "../src/core/config.js";
import { workspacePaths } from "../src/core/paths.js";
import { withTempDir } from "./helpers.js";
import { cli } from "./setup-cli.js";

describe("local setup", { timeout: 30_000 }, () => {
  it("previews with no writes and makes a tool-neutral profile with no sample logs", () =>
    withTempDir(async cwd => {
      const preview = await cli(cwd, "setup", "--dry-run");
      expect(preview.stdout).toContain(".gitignore");
      expect(await fs.readdir(cwd)).toEqual([]);
      const { stdout } = await cli(cwd, "setup");
      expect(stdout).toContain("briefops prime --format markdown");
      expect(stdout).not.toContain("--format codex");
      expect((await fs.readdir(cwd)).sort()).toEqual([".briefops", ".gitignore"]);
      expect((await readBriefOpsConfig(cwd)).defaults).toEqual({ project: "local", worker: "default" });
      expect(await fs.readdir(workspacePaths(cwd).logs)).toEqual([]);
      await expect(fs.stat(path.join(cwd, ".briefops/codex/plugin/briefops"))).rejects.toMatchObject({ code: "ENOENT" });
    }));

  it("preserves local edits and history, restoring only the missing ignore rule", () =>
    withTempDir(async cwd => {
      await cli(cwd, "setup");
      await cli(cwd, "finish", "--task", "Test", "--result", "Done");
      const paths = workspacePaths(cwd);
      const logs = await fs.readdir(paths.logs);
      const ignore = path.join(cwd, ".gitignore");
      await fs.appendFile(paths.config, "\n# my edit\n");
      await fs.writeFile(ignore, "cache/\r\nkeep");
      const before = await fs.readFile(paths.config, "utf8");
      await cli(cwd, "setup", "--dry-run");
      expect(await fs.readFile(ignore, "utf8")).toBe("cache/\r\nkeep");
      await cli(cwd, "setup");
      await cli(cwd, "setup");
      expect(await fs.readFile(ignore, "utf8")).toBe("cache/\r\nkeep\r\n.briefops/\r\n");
      expect(await fs.readFile(paths.config, "utf8")).toBe(before);
      expect(await fs.readdir(paths.logs)).toEqual(logs);
    }));

  it("refuses partial and non-starter workspaces before touching Git files", () =>
    withTempDir(async cwd => {
      const root = workspacePaths(cwd).root;
      await fs.mkdir(root);
      await expect(cli(cwd, "setup")).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("worker list") });
      await fs.writeFile(path.join(root, "config.yaml"), "defaults:\n  worker: personal\n");
      await expect(cli(cwd, "setup")).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("worker list") });
      expect(await fs.readdir(cwd)).toEqual([".briefops"]);
      expect(await fs.readdir(root)).toEqual(["config.yaml"]);
    }));

  it("rejects tracked workspace data before any change", () =>
    withTempDir(async cwd => {
      execFileSync("git", ["init", "-q"], { cwd });
      await cli(cwd, "setup");
      execFileSync("git", ["add", "-f", ".briefops/config.yaml"], { cwd });
      await fs.writeFile(path.join(cwd, ".gitignore"), "local/");
      await expect(cli(cwd, "setup")).rejects.toMatchObject({ code: 1, stderr: expect.stringMatching(/tracked/) });
      expect(await fs.readFile(path.join(cwd, ".gitignore"), "utf8")).toBe("local/");
    }));
});

describe("setup preflight", { timeout: 30_000 }, () => {
  it("rejects a damaged starter before editing ignore rules", () => withTempDir(async cwd => {
    await cli(cwd, "setup");
    const ignore = path.join(cwd, ".gitignore");
    await fs.writeFile(ignore, "keep\n");
    await fs.rename(workspacePaths(cwd).logs, path.join(cwd, "previous"));
    for (const args of [[], ["--dry-run"]]) {
      await expect(cli(cwd, "setup", ...args)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("doctor --stability") });
      expect(await fs.readFile(ignore, "utf8")).toBe("keep\n");
    }
  }));
  it("does not transcode a non-UTF8 ignore file", () => withTempDir(async cwd => {
    const ignore = path.join(cwd, ".gitignore");
    const original = Buffer.from([0xff, 0xfe, 65, 0]);
    await fs.writeFile(ignore, original);
    await expect(cli(cwd, "setup")).rejects.toMatchObject({ code: 1 });
    expect(await fs.readFile(ignore)).toEqual(original);
    expect(await fs.readdir(cwd)).toEqual([".gitignore"]);
  }));
});
