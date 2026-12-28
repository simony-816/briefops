import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixBriefOpsGitignore, gitProtection, runPrivacyDoctor } from "../src/core/privacyDoctor.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

async function withRepo(test: (dir: string) => Promise<void>) {
  await withTempDir(async (dir) => {
    for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) {
      vi.stubEnv(name, undefined);
    }
    vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
    vi.stubEnv("GIT_CONFIG_GLOBAL", path.join(dir, "empty-gitconfig"));
    execFileSync("git", ["init", "--quiet", "--object-format=sha1"], { cwd: dir });
    await initWorkspace(dir);
    await writeFile(path.join(dir, ".gitignore"), ".briefops/\n");
    await test(dir);
  });
}

async function gitCheck(cwd: string) {
  const result = await runPrivacyDoctor({ cwd });
  return result.checks.find((item) => item.name === "Gitignore");
}

afterEach(() => { vi.unstubAllEnvs(); });

describe("Git privacy", () => {
  it.skipIf(process.platform === "win32")("handles Git launcher warnings without overlooking a damaged repository", async () => {
    await withTempDir(async (dir) => {
      for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) {
        vi.stubEnv(name, undefined);
      }
      const launcher = path.join(dir, "git");
      await writeFile(launcher, [
        "#!/bin/sh",
        "echo 'xcodebuild: warning: cache unavailable' >&2",
        "echo 'fatal: not a git repository (or any of the parent directories): .git' >&2",
        "exit 128"
      ].join("\n"), { mode: 0o755 });
      vi.stubEnv("PATH", dir);
      expect(await gitProtection(dir)).toBe("outside");
      await mkdir(path.join(dir, ".git"));
      expect(await gitProtection(dir)).toBe("unknown");
    });
  });

  it("checks the effective ignore rules, including rules outside .gitignore", async () => {
    await withRepo(async (dir) => {
      await writeFile(path.join(dir, ".gitignore"), "# local rules\n");
      await writeFile(path.join(dir, ".git/info/exclude"), "/.briefops/\n");
      expect(await gitCheck(dir)).toMatchObject({ status: "ok", detail: expect.stringMatching(/untracked/i) });
    });
  });

  it("detects a later exclusion override and repairs it without removing existing rules", async () => {
    await withRepo(async (dir) => {
      const original = ".briefops/\n!.briefops/\n";
      const file = path.join(dir, ".gitignore");
      await writeFile(file, original);
      expect(await gitCheck(dir)).toMatchObject({ status: "warn" });
      await fixBriefOpsGitignore(dir);
      await fixBriefOpsGitignore(dir);
      expect(await readFile(file, "utf8")).toBe(original + ".briefops/\n");
      expect(await gitCheck(dir)).toMatchObject({ status: "ok" });
    });
  });

  it("fails when the index already contains an ignored private path, without disclosing it", async () => {
    await withRepo(async (dir) => {
      // A minimal Git v2 index with one entry. No commits or changes to a real index.
      const file = ".briefops/private-fixture.txt";
      const index = Buffer.alloc(12 + Math.ceil((62 + file.length + 1) / 8) * 8);
      index.write("DIRC");
      index.writeUInt32BE(2, 4);
      index.writeUInt32BE(1, 8);
      index.writeUInt32BE(0o100644, 12 + 24);
      index.writeUInt16BE(file.length, 12 + 60);
      index.write(file, 12 + 62);
      const bytes = Buffer.concat([index, createHash("sha1").update(index).digest()]);
      const target = path.join(dir, ".git/index");
      await writeFile(target, bytes);
      const check = await gitCheck(dir);
      expect(check).toMatchObject({ status: "fail", detail: expect.stringMatching(/tracked/i) });
      expect(check?.detail).not.toContain(file);
      expect(await readFile(target)).toEqual(bytes);
    });
  });

  it("reports unverified protection when Git cannot run", async () => {
    await withRepo(async (dir) => {
      vi.stubEnv("PATH", dir);
      expect(await gitCheck(dir)).toMatchObject({ status: "warn", detail: expect.stringMatching(/unverified/i) });
    });
  });

  it("does not mistake a damaged repository for a non-Git workspace", async () => {
    await withRepo(async (dir) => {
      await unlink(path.join(dir, ".git/HEAD"));
      expect(await gitCheck(dir)).toMatchObject({ status: "warn", detail: expect.stringMatching(/unverified/i) });
    });
  });

  it("does not infer safety from a redirected Git index", async () => {
    await withRepo(async (dir) => {
      vi.stubEnv("GIT_INDEX_FILE", path.join(dir, "other-index"));
      expect(await gitCheck(dir)).toMatchObject({ status: "warn", detail: expect.stringMatching(/unverified/i) });
    });
  });

  it("does not fall back to a rule text check on a malformed Git index", async () => {
    await withRepo(async (dir) => {
      await writeFile(path.join(dir, ".git/index"), "malformed");
      expect(await gitCheck(dir)).toMatchObject({ status: "warn", detail: expect.stringMatching(/unverified/i) });
    });
  });
});
