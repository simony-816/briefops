import { promises as fs } from "node:fs";
import path from "node:path";
import { BriefOpsError } from "./errors.js";
import { inspectManagedPath, privateFileMode } from "./managedPath.js";
import { normalizeName, workspacePaths } from "./paths.js";
import { ensureDirectory, pathExists, readTextFile } from "./storage.js";
import { requireWorkspace } from "./workspace.js";

export type WorkspaceLockOptions = {
  cwd?: string;
  name: string;
  timeoutMs?: number;
  staleMs?: number;
};

const defaultTimeoutMs = 1000;
const defaultStaleMs = 30 * 60 * 1000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function lockPath(cwd: string, name: string): string {
  return path.join(workspacePaths(cwd).root, ".locks", `${normalizeName(name)}.lock`);
}

function lockDir(cwd: string): string {
  return path.join(workspacePaths(cwd).root, ".locks");
}

export async function isStaleLockFile(filePath: string, staleMs: number): Promise<boolean> {
  if (!(await pathExists(filePath))) {
    return false;
  }

  try {
    const raw = await readTextFile(filePath);
    const createdAt = raw.match(/^created_at: (.+)$/m)?.[1]?.trim();
    const created = createdAt ? Date.parse(createdAt) : Number.NaN;
    if (!Number.isNaN(created)) {
      return Date.now() - created > staleMs;
    }
  } catch {
    // Fall back to mtime below. A competing writer may have created the lock
    // before its metadata is readable, and fresh malformed locks must not be
    // removed while still active.
  }

  const target = await inspectManagedPath(filePath, "file");
  const stat = target.managed ? target.stat : await fs.lstat(filePath);
  return Boolean(stat && Date.now() - stat.mtimeMs > staleMs);
}

async function removeLock(filePath: string): Promise<void> {
  await inspectManagedPath(filePath, "file");
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function acquireLock(options: Required<WorkspaceLockOptions>): Promise<string> {
  await requireWorkspace(options.cwd);
  const filePath = lockPath(options.cwd, options.name);
  await ensureDirectory(path.dirname(filePath));
  const start = Date.now();

  while (true) {
    try {
      await inspectManagedPath(filePath, "file");
      const handle = await fs.open(filePath, "wx", privateFileMode);
      try {
        await handle.writeFile(
          [
            `name: ${normalizeName(options.name)}`,
            `pid: ${process.pid}`,
            `created_at: ${new Date().toISOString()}`,
            ""
          ].join("\n"),
          "utf8"
        );
      } finally {
        await handle.close();
      }
      return filePath;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }
      if (await isStaleLockFile(filePath, options.staleMs)) {
        await removeLock(filePath);
        continue;
      }
      if (Date.now() - start >= options.timeoutMs) {
        throw new BriefOpsError(
          `BriefOps workspace lock is already held: ${normalizeName(options.name)}`
        );
      }
      await delay(10);
    }
  }
}

export async function withWorkspaceLock<T>(
  options: WorkspaceLockOptions,
  callback: () => Promise<T>
): Promise<T> {
  const cwd = options.cwd ?? process.cwd();
  const lockFile = await acquireLock({
    cwd,
    name: options.name,
    timeoutMs: options.timeoutMs ?? defaultTimeoutMs,
    staleMs: options.staleMs ?? defaultStaleMs
  });

  try {
    return await callback();
  } finally {
    await removeLock(lockFile);
  }
}

export async function cleanStaleLocks(options: {
  cwd?: string;
  staleMs?: number;
} = {}): Promise<string[]> {
  const cwd = options.cwd ?? process.cwd();
  await requireWorkspace(cwd);
  const dirPath = lockDir(cwd);
  if (!(await pathExists(dirPath))) {
    return [];
  }

  const removed: string[] = [];
  const entries = await fs.readdir(dirPath);
  for (const entry of entries.filter((item) => item.endsWith(".lock"))) {
    const filePath = path.join(dirPath, entry);
    if (await isStaleLockFile(filePath, options.staleMs ?? defaultStaleMs)) {
      await removeLock(filePath);
      removed.push(filePath);
    }
  }

  return removed;
}
