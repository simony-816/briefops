import { promises as fs, type Stats } from "node:fs";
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

// A finish can take nested memory locks. Let active writes reach their own
// finally blocks before restoring the CLI's normal signal exit status.
const signals = ["SIGINT", "SIGTERM"] as const;
let protectedWrites = 0;
let interrupted: NodeJS.Signals | undefined;

function deferExit(signal: NodeJS.Signals): void {
  if (interrupted) return;
  interrupted = signal;
  console.error("Interrupted. Waiting for active writes to finish. Check saved work before retrying.");
}

function protectWrites(): void {
  if (++protectedWrites !== 1) return;
  for (const signal of signals) {
    if (!process.listenerCount(signal)) process.on(signal, deferExit);
  }
}

function restoreSignals(): void {
  if (--protectedWrites !== 0) return;
  for (const signal of signals) process.off(signal, deferExit);
  const signal = interrupted;
  interrupted = undefined;
  if (signal) process.kill(process.pid, signal);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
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

async function removeLock(filePath: string, expected: Stats): Promise<boolean> {
  // The original owner or a stale-lock cleaner may have been overtaken.
  // Never release a different file observed at the same path.
  const current = await inspectManagedPath(filePath, "file");
  if (!current.managed || !current.stat) return false;
  const { dev, ino, ctimeMs, size } = current.stat;
  if (dev !== expected.dev || ino !== expected.ino || ctimeMs !== expected.ctimeMs || size !== expected.size) {
    return false;
  }
  try {
    await fs.unlink(filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return false;
  }
}

async function removeStaleLock(filePath: string, staleMs: number): Promise<boolean> {
  const before = await inspectManagedPath(filePath, "file");
  if (!before.managed || !before.stat || !(await isStaleLockFile(filePath, staleMs))) return false;
  return removeLock(filePath, before.stat);
}

async function tryAcquireLock(filePath: string, name: string): Promise<Stats | undefined> {
  const handle = await fs.open(filePath, "wx", privateFileMode).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "EEXIST") throw error;
    return undefined;
  });
  if (!handle) return undefined;
  let owned: Stats | undefined;
  try {
    await handle.writeFile(
      `name: ${name}\npid: ${process.pid}\ncreated_at: ${new Date().toISOString()}\n`,
      "utf8"
    );
    owned = await handle.stat();
    await handle.close();
    return owned;
  } catch (error) {
    // A partial write can leave a fresh lock. Identify it from our descriptor
    // before closing and preserve the original error even if cleanup fails.
    if (!owned) {
      owned = await handle.stat().catch(() => undefined);
      await handle.close().catch(() => undefined);
    }
    if (owned) await removeLock(filePath, owned).catch(() => undefined);
    throw error;
  }
}

export async function withWorkspaceLock<T>(
  options: WorkspaceLockOptions,
  callback: () => Promise<T>
): Promise<T> {
  const cwd = options.cwd ?? process.cwd();
  await requireWorkspace(cwd);
  const name = normalizeName(options.name);
  const filePath = path.join(lockDir(cwd), `${name}.lock`);
  await ensureDirectory(path.dirname(filePath));
  const start = Date.now();

  // Keep one handler across retries. A queued signal can be lost when the
  // listener is removed and reinstalled between attempts on a busy lock.
  const nested = protectedWrites > 0;
  protectWrites();
  try {
    while (true) {
      await inspectManagedPath(filePath, "file");
      if (interrupted && !nested) throw new BriefOpsError("Interrupted while waiting for a workspace lock.");
      const lock = await tryAcquireLock(filePath, name);
      if (lock) {
        try {
          return await callback();
        } finally {
          await removeLock(filePath, lock);
        }
      }
      if (await removeStaleLock(filePath, options.staleMs ?? defaultStaleMs)) continue;
      if (Date.now() - start >= (options.timeoutMs ?? defaultTimeoutMs)) {
        throw new BriefOpsError(`BriefOps workspace lock is already held: ${name}`);
      }
      await delay(10);
    }
  } finally {
    restoreSignals();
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
    if (await removeStaleLock(filePath, options.staleMs ?? defaultStaleMs)) {
      removed.push(filePath);
    }
  }

  return removed;
}
