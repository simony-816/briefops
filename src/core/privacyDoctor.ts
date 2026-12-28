import { execFile } from "node:child_process";
import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { listMemory } from "./memory.js";
import { pathExists, readTextFile, writeTextFile } from "./storage.js";
import { requireWorkspace } from "./workspace.js";

export type PrivacyDoctorStatus = "ok" | "warn" | "fail";

export type PrivacyDoctorCheck = {
  name: string;
  status: PrivacyDoctorStatus;
  detail: string;
};

export type PrivacyDoctorResult = {
  ok: boolean;
  checks: PrivacyDoctorCheck[];
};

function check(name: string, status: PrivacyDoctorStatus, detail: string): PrivacyDoctorCheck {
  return { name, status, detail };
}

const secretPatterns = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bghp_[A-Za-z0-9_]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*\S+/i
];

const run = promisify(execFile);

// Git can report "not a repository" even when a damaged .git directory exists.
async function outsideRepository(cwd: string): Promise<boolean> {
  let dir = await realpath(cwd);
  while (true) {
    try {
      await lstat(path.join(dir, ".git"));
      return false;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return true;
    dir = parent;
  }
}

export async function gitProtection(cwd: string): Promise<"tracked" | "ignored" | "exposed" | "outside" | "unknown"> {
  // A Git hook or an outer process may have selected a different repository or index.
  if (["GIT_DIR", "GIT_COMMON_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"].some((key) => process.env[key])) {
    return "unknown";
  }
  const env = { ...process.env, LC_ALL: "C", GIT_OPTIONAL_LOCKS: "0" };
  const git = (...args: string[]) =>
    run("git", ["-c", "core.fsmonitor=false", ...args], { cwd, env, timeout: 5000 });
  try {
    // An ignore rule cannot protect data already in the index.
    const { stdout } = await git("ls-files", "--cached", "-z", "--", ".briefops");
    if (stdout.length > 0) return "tracked";
  } catch (error) {
    const failure = error as { code?: number; stderr?: string };
    // On macOS the Git launcher can print Xcode warnings before Git's own diagnostic.
    const diagnostic = failure.stderr?.trimEnd().split(/\r?\n/).at(-1);
    if (failure.code === 128 && diagnostic?.startsWith("fatal: not a git repository (or any")) {
      return (await outsideRepository(cwd)) ? "outside" : "unknown";
    }
    return "unknown";
  }

  try {
    await git("check-ignore", "--no-index", "--quiet", "--", ".briefops/");
    return "ignored";
  } catch (error) {
    return (error as { code?: number }).code === 1 ? "exposed" : "unknown";
  }
}

// Outside a repository we can only report whether a local rule is present.
export function hasLocalRule(raw: string): boolean {
  const rule = raw.split(/\r?\n/).reverse().find((line) => /^!?\/?\.briefops\/? *$/.test(line));
  return Boolean(rule && !rule.startsWith("!"));
}

async function gitignoreStatus(cwd: string): Promise<PrivacyDoctorCheck> {
  const protection = await gitProtection(cwd);
  switch (protection) {
    case "tracked":
      return check("Gitignore", "fail", ".briefops contains tracked data. Review the Git index before sharing.");
    case "ignored":
      return check("Gitignore", "ok", ".briefops is untracked and ignored by Git.");
    case "exposed":
      return check("Gitignore", "warn", ".briefops is not ignored by Git.");
    case "unknown":
      return check("Gitignore", "warn", "Git protection unverified. Check Git availability and index health.");
    case "outside": {
      const file = path.join(cwd, ".gitignore");
      return (await pathExists(file)) && hasLocalRule(await readTextFile(file))
        ? check("Gitignore", "ok", "Local rule present. Outside a Git repository, no index was checked.")
        : check("Gitignore", "warn", "Outside a Git repository. Add `.briefops/` before public use.");
    }
  }
}

export async function fixBriefOpsGitignore(cwd = process.cwd()): Promise<string> {
  const gitignorePath = path.join(cwd, ".gitignore");
  const existing = await pathExists(gitignorePath) ? await readTextFile(gitignorePath) : "";
  if (!hasLocalRule(existing) || (await gitProtection(cwd)) === "exposed") {
    const newline = existing.includes("\r\n") ? "\r\n" : "\n";
    const separator = existing && !existing.endsWith("\n") ? newline : "";
    await writeTextFile(gitignorePath, `${existing}${separator}.briefops/${newline}`, { force: true });
  }
  return gitignorePath;
}

export async function runPrivacyDoctor(options: {
  cwd?: string;
} = {}): Promise<PrivacyDoctorResult> {
  const cwd = options.cwd ?? process.cwd();
  await requireWorkspace(cwd);

  const memory = await listMemory({ cwd });
  const privateExportable = memory.filter((item) => item.visibility === "private" && item.exportable);
  const secretLike = memory.filter((item) =>
    secretPatterns.some((pattern) => pattern.test(item.content))
  );

  const checks: PrivacyDoctorCheck[] = [
    await gitignoreStatus(cwd),
    privateExportable.length > 0
      ? check("Private exportable memory", "warn", `${privateExportable.length} private item(s) are exportable.`)
      : check("Private exportable memory", "ok", "No private exportable memory."),
    secretLike.length > 0
      ? check("Secret-like local memory", "warn", `${secretLike.length} memory item(s) look like secrets.`)
      : check("Secret-like local memory", "ok", "No secret-like memory found.")
  ];

  return {
    ok: checks.every((item) => item.status !== "fail"),
    checks
  };
}
