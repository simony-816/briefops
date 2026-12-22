import * as fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { withTempDir } from "./helpers.js";
import { cli } from "./setup-cli.js";

const tools = [
  ["antigravity", ".agents/rules/briefops.md", "markdown"],
  ["codex", "AGENTS.md", "codex"],
  ["claude-code", "CLAUDE.md", "markdown"],
  ["cursor", ".cursor/rules/briefops.mdc", "markdown"]
];

describe("selected setup instructions", { timeout: 30_000 }, () => {
  it.each(tools)("creates only the selected %s instructions", (tool, relative, format) =>
    withTempDir(async cwd => {
      const args = ["setup", "--tool", tool];
      const preview = (await cli(cwd, ...args, "--dry-run")).stdout;
      expect(preview).toContain(relative);
      expect(await fs.readdir(cwd)).toEqual([]);
      expect((await cli(cwd, ...args)).stdout).toContain(relative);
      expect((await fs.readdir(cwd)).sort()).toEqual([".briefops", ".gitignore", relative.split("/")[0]].sort());
      const target = path.join(cwd, relative);
      const content = await fs.readFile(target, "utf8");
      expect(preview).toContain(content.trim());
      expect(content).toContain(`briefops prime --format ${format} --mode plan --export-policy shared-only`);
      expect(content).toContain("briefops finish --export-policy shared-only --mode plan");
      expect(content).toContain("one factual sentence");
      expect(content).toContain("Never approve drafts yourself");
      expect(content).not.toContain("stop and report");
      if (tool === "cursor") expect(content).toContain("alwaysApply: false");
      if (tool === "antigravity") expect((await cli(cwd, "export", "antigravity-rules", "--stdout")).stdout).toBe(content);
      const before = await fs.stat(target);
      await cli(cwd, ...args);
      expect((await fs.stat(target)).mtimeMs).toBe(before.mtimeMs);
    }));

  it("adds another tool without replacing user guidance or private history", () =>
    withTempDir(async cwd => {
      await cli(cwd, "setup", "--tool", "codex");
      const guide = path.join(cwd, "AGENTS.md");
      await fs.writeFile(guide, "PRIVATE_TEAM_TEXT");
      await cli(cwd, "finish", "--task", "Test", "--result", "PRIVATE_RESULT");
      const result = await cli(cwd, "setup", "--tool", "antigravity");
      expect(result.stderr).toContain("AGENTS.md");
      expect(await fs.readFile(guide, "utf8")).toBe("PRIVATE_TEAM_TEXT");
      expect((await cli(cwd, "prime", "--format", "json")).stdout).toContain("PRIVATE_RESULT");
      expect(await fs.readFile(path.join(cwd, tools[0][1]), "utf8")).not.toContain("PRIVATE");
    }));

  it.each([["claude-code", "CLAUDE.md"], ["cursor", ".cursor/rules/briefops-prime.mdc"]])(
    "detects a %s conflict before creating the workspace", (tool, relative) => withTempDir(async cwd => {
      const target = path.join(cwd, relative);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, "TEAM_SECRET");
      const preview = await cli(cwd, "setup", "--tool", tool, "--dry-run");
      expect(preview.stdout).toContain("conflict");
      expect(preview.stdout).not.toContain("TEAM_SECRET");
      await expect(cli(cwd, "setup", "--tool", tool)).rejects.toMatchObject({ code: 1 });
      expect(await fs.readdir(cwd)).toEqual([relative.split("/")[0]]);
      expect(await fs.readFile(target, "utf8")).toBe("TEAM_SECRET");
    })
  );

  it("rejects unknown or repeated tool choices before writing", () => withTempDir(async cwd => {
    for (const flags of [["constructor"], ["other"], ["codex", "--tool", "claude-code"]]) {
      await expect(cli(cwd, "setup", "--tool", ...flags)).rejects.toMatchObject({ code: 1 });
    }
    expect(await fs.readdir(cwd)).toEqual([]);
  }));
});

it("detects legacy Cursor guidance added between planning and applying", () => withTempDir(async cwd => {
  const { planSetup, applySetup } = await import("../src/core/setup.js");
  const plan = await planSetup({ cwd, tool: "cursor" });
  await fs.mkdir(path.join(cwd, ".cursor/rules"), { recursive: true });
  await fs.writeFile(path.join(cwd, ".cursor/rules/briefops-prime.mdc"), "Change after preview");
  await expect(applySetup(plan)).rejects.toThrow();
  expect(await fs.readdir(cwd)).toEqual([".cursor"]);
}));
