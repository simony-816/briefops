import { lstat, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { BriefOpsError } from "./errors.js";

export const toolFiles = {
  "claude-code": "CLAUDE.md",
  codex: "AGENTS.md",
  cursor: ".cursor/rules/briefops.mdc",
  antigravity: ".agents/rules/briefops.md"
} as const;
export type SetupTool = keyof typeof toolFiles;
export type SetupFile = { relativePath: string; content: string };
export type FilePlan = SetupFile & { action: "create" | "keep" | "conflict" };

export async function entryExists(file: string): Promise<boolean> {
  try {
    await lstat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

// The project root may itself be an alias. Never follow a link below it.
async function inspect(cwd: string, file: SetupFile): Promise<FilePlan["action"]> {
  const { relativePath, content } = file;
  if (!Object.values<string>(toolFiles).includes(relativePath)) {
    throw new BriefOpsError(`Unsupported setup path: ${relativePath}`);
  }
  let current = cwd;
  const parts = relativePath.split("/");
  for (const [i, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = await lstat(current).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!stat) return "create";
    if (stat.isSymbolicLink()) throw new BriefOpsError(`Refusing symlink in ${relativePath}.`);
    if (i < parts.length - 1) {
      if (!stat.isDirectory()) throw new BriefOpsError(`Expected a directory at ${current}.`);
    } else if (!stat.isFile() || stat.size !== Buffer.byteLength(content)) {
      return "conflict";
    }
  }
  return (await readFile(current)).equals(Buffer.from(content)) ? "keep" : "conflict";
}

export function planFiles(cwd: string, files: SetupFile[]): Promise<FilePlan[]> {
  return Promise.all(files.map(async file => ({ ...file, action: await inspect(cwd, file) })));
}

export function checkConflicts(files: FilePlan[]): void {
  const conflict = files.find(file => file.action === "conflict");
  if (conflict) throw new BriefOpsError(`Conflict at ${conflict.relativePath}. Preview with --dry-run and merge the instructions manually.`);
}

export async function applyFiles(cwd: string, files: FilePlan[]): Promise<void> {
  checkConflicts(files);
  const current = await planFiles(cwd, files);
  checkConflicts(current);
  if (current.some((file, i) => file.action !== files[i].action)) {
    throw new BriefOpsError("Instructions changed during setup. Review with --dry-run.");
  }

  const written: string[] = [];
  for (const file of current) {
    if (file.action === "keep") continue;
    const destination = path.join(cwd, file.relativePath);
    try {
      await mkdir(path.dirname(destination), { recursive: true });
      if (await inspect(cwd, file) !== "create") throw new BriefOpsError("Destination changed.");
      await writeFile(destination, file.content, { flag: "wx" });
      written.push(file.relativePath);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Write failed";
      throw new BriefOpsError(`Cannot install ${file.relativePath}. ${reason} Already created: ${written.join(", ") || "none"}.`);
    }
  }
}
