import { promises as fs } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanStaleLocks, withWorkspaceLock } from "../src/core/lock.js";
import { writeGeneratedOutput } from "../src/core/output.js";
import { workspacePaths } from "../src/core/paths.js";
import { listFilesBySuffix, readTextFile, writeTextFileAtomic } from "../src/core/storage.js";
import { initWorkspace, requireWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

describe("managed workspace storage", () => {
  it("keeps default outputs in the workspace and permits explicit external destinations", async () => {
    await withTempDir(async (cwd) => {
      const target = path.join(cwd, ".briefops-export", "brief.md");
      await expect(writeGeneratedOutput({ defaultPath: target, content: "x" }))
        .rejects.toThrow("must stay in .briefops");
      await writeGeneratedOutput({
        defaultPath: path.join(workspacePaths(cwd).briefs, "brief.md"),
        outputPath: target,
        content: "external"
      });
      expect(await readTextFile(target)).toBe("external");
      await expect(writeTextFileAtomic(workspacePaths(cwd).root + "/../brief.md", "x"))
        .rejects.toThrow("Parent traversal");
    });
  });

  it.skipIf(process.platform === "win32")("creates private directories, defaults, replaced files and locks", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const paths = workspacePaths(cwd);
      const target = path.join(paths.logs, "test.yaml");
      await writeTextFileAtomic(target, "first");
      await writeTextFileAtomic(target, "second");
      const locks = path.join(paths.root, ".locks");
      await withWorkspaceLock({ cwd, name: "test" }, async () => {
        for (const dir of [paths.root, paths.logs, paths.codexPrompts, locks]) {
          expect((await fs.stat(dir)).mode & 0o777).toBe(0o700);
        }
        for (const file of [paths.config, target, path.join(locks, "test.lock")]) {
          expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
        }
      });
      expect((await initWorkspace(cwd)).created).toEqual([]);
      expect(await readTextFile(target)).toBe("second");
    });
  });

  describe.skipIf(process.platform === "win32")("link refusal", () => {
    it("rejects a linked root even when its target is missing", async () => {
      await withTempDir(async (cwd) => {
        await fs.symlink("missing", workspacePaths(cwd).root);
        await expect(requireWorkspace(cwd)).rejects.toThrow(/symlink/);
        await expect(initWorkspace(cwd)).rejects.toThrow(/symlink/);
      });
    });

    it("preflights nested defaults before creating any workspace entries", async () => {
      await withTempDir(async (cwd) => {
        const paths = workspacePaths(cwd);
        await fs.mkdir(paths.codexPrompts, { recursive: true });
        await fs.symlink("missing", path.join(paths.codexPrompts, "plan.md"));
        await expect(initWorkspace(cwd)).rejects.toThrow(/symlink/);
        expect(await fs.readdir(paths.root)).toEqual(["codex"]);
      });
    });

    it("refuses linked parents for reads, listings and generated writes", async () => {
      await withTempDir(async (cwd) => {
        const paths = workspacePaths(cwd);
        await fs.mkdir(paths.root);
        await fs.mkdir(paths.logs);
        await fs.symlink("logs", paths.briefs);
        const target = path.join(paths.briefs, "brief.md");
        await expect(readTextFile(target)).rejects.toThrow(/symlink/);
        await expect(listFilesBySuffix(paths.briefs, ".md")).rejects.toThrow(/symlink/);
        await expect(writeGeneratedOutput({ defaultPath: target, content: "x" }))
          .rejects.toThrow(/symlink/);
        await expect(writeGeneratedOutput({ defaultPath: target, outputPath: target, force: true, content: "x" }))
          .rejects.toThrow(/symlink/);
        expect(await fs.readdir(paths.logs)).toEqual([]);
      });
    });

    it("refuses linked files and lock entries before opening or cleaning them", async () => {
      await withTempDir(async (cwd) => {
        await initWorkspace(cwd);
        const paths = workspacePaths(cwd);
        const target = path.join(paths.logs, "linked.yaml");
        await fs.symlink("../config.yaml", target);
        await expect(readTextFile(target)).rejects.toThrow(/symlink/);
        await expect(writeTextFileAtomic(target, "x")).rejects.toThrow(/symlink/);
        const locks = path.join(paths.root, ".locks");
        await fs.mkdir(locks);
        await fs.symlink("missing", path.join(locks, "test.lock"));
        await expect(withWorkspaceLock({ cwd, name: "test" }, async () => undefined))
          .rejects.toThrow(/symlink/);
        await expect(cleanStaleLocks({ cwd })).rejects.toThrow(/symlink/);
      });
    });
  });
});
