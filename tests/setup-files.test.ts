import * as fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyFiles, planFiles } from "../src/core/setupFiles.js";
import { withTempDir } from "./helpers.js";
import { cli } from "./setup-cli.js";

const rule = { relativePath: ".agents/rules/briefops.md", content: "use BriefOps\n" };
const guide = { relativePath: "AGENTS.md", content: "optional\n" };

describe("instruction file safety", () => {
  it("plans without writing, creates once and detects a changed guide before any writes", () =>
    withTempDir(async cwd => {
      const files = await planFiles(cwd, [rule, guide]);
      expect(await fs.readdir(cwd)).toEqual([]);
      expect(files.map(f => f.action)).toEqual(["create", "create"]);
      await fs.writeFile(path.join(cwd, guide.relativePath), "team\n");
      const conflict = await planFiles(cwd, [rule, guide]);
      expect(conflict[1].action).toBe("conflict");
      await expect(applyFiles(cwd, conflict)).rejects.toThrow(/AGENTS\.md/);
      await expect(applyFiles(cwd, files)).rejects.toThrow();
      expect(await fs.readdir(cwd)).toEqual(["AGENTS.md"]);
      expect(await fs.readFile(path.join(cwd, guide.relativePath), "utf8")).toBe("team\n");
      await applyFiles(cwd, files.slice(0,1));
      expect((await planFiles(cwd, [rule]))[0].action).toBe("keep");
    }));

  it("refuses files appearing after preview, even with identical content", () =>
    withTempDir(async cwd => {
      const files = await planFiles(cwd, [guide]);
      await fs.writeFile(path.join(cwd, guide.relativePath), guide.content);
      await expect(applyFiles(cwd, files)).rejects.toThrow();
    }));

  it.each([".agents", ".agents/rules", ".agents/rules/briefops.md"])("rejects links at %s", part =>
    withTempDir(async cwd => {
      const files = await planFiles(cwd, [rule]);
      const link = path.join(cwd, part);
      await fs.mkdir(path.dirname(link), { recursive: true });
      const outside = path.join(cwd, "target");
      await fs.symlink(outside, link);
      await expect(planFiles(cwd, [rule])).rejects.toThrow(/symlink/);
      await fs.mkdir(outside);
      await expect(applyFiles(cwd, files)).rejects.toThrow(/symlink/);
      expect(await fs.readdir(outside)).toEqual([]);
    }));

  it("rejects unexpected paths", () => withTempDir(async cwd => {
    for (const relativePath of ["../AGENTS.md", "GEMINI.md", "/tmp/CLAUDE.md", ".agents/../AGENTS.md"]) {
      await expect(planFiles(cwd, [{ relativePath, content: "" }])).rejects.toThrow();
    }
  }));

  it("does not follow a dangling .gitignore link", () => withTempDir(async cwd => {
    await fs.symlink("missing", path.join(cwd, ".gitignore"));
    await expect(cli(cwd, "setup")).rejects.toMatchObject({ code: 1 });
    expect(await fs.readdir(cwd)).toEqual([".gitignore"]);
  }));
});
