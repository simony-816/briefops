import * as fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import { estimateTokens } from "../src/core/tokens.js";
import { withTempDir } from "./helpers.js";
import { cli } from "./setup-cli.js";

const args = ["export", "antigravity-rules"];
const rule = ".agents/rules/briefops.md";

describe("Antigravity manual rule", { timeout: 30_000 }, () => {
  it("prints a static, bounded rule independently of local data", () => withTempDir(async cwd => {
    const { stdout } = await cli(cwd, ...args, "--stdout");
    expect(stdout.startsWith("---\n")).toBe(true);
    const meta = YAML.parse(stdout.split("---\n")[1]);
    expect(meta.trigger).toBe("manual");
    expect(meta.description).toContain("BriefOps");
    expect(estimateTokens(stdout)).toBeLessThanOrEqual(350);
    expect(stdout).toContain("briefops prime --format markdown --mode plan --export-policy shared-only");
    expect(stdout).not.toContain("--apply-inferred-memory");
    expect((await cli(cwd, "inspect", "budget")).stdout).toContain("Antigravity rule: target 350");
    expect((await cli(cwd, ...args, "--dry-run")).stdout).toContain(rule);
    expect(await fs.readdir(cwd)).toEqual([]);
    await cli(cwd, "setup");
    await cli(cwd, "finish", "--task", "PRIVATE_JOB", "--result", "PRIVATE_RESULT", "--decision", "PRIVATE_KEYWORD");
    expect((await cli(cwd, ...args, "--stdout")).stdout).toBe(stdout);
    await cli(cwd, ...args);
    await cli(cwd, ...args);
    expect(await fs.readFile(path.join(cwd, rule), "utf8")).toBe(stdout);
  }));

  it("does not replace team rules or accept unsafe flags", () => withTempDir(async cwd => {
    for (const flags of [["--dry-run", "--stdout"], ["--force"], ["--output", "GEMINI.md"]]) {
      await expect(cli(cwd, ...args, ...flags)).rejects.toMatchObject({ code: 1 });
    }
    expect(await fs.readdir(cwd)).toEqual([]);
    await fs.mkdir(path.join(cwd, ".agents/rules"), { recursive: true });
    await fs.writeFile(path.join(cwd, rule), "My team rule");
    await expect(cli(cwd, ...args)).rejects.toMatchObject({ code: 1 });
    expect(await fs.readFile(path.join(cwd, rule), "utf8")).toBe("My team rule");
  }));

  it("keeps the six legacy export all outputs unchanged", () => withTempDir(async cwd => {
    await cli(cwd, "export", "all");
    expect((await fs.readdir(cwd)).sort()).toEqual([".cursor", "AGENTS.md", "CLAUDE.md"]);
    expect(await fs.readdir(path.join(cwd, ".cursor/rules"))).toHaveLength(4);
  }));
});
