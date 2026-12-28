import { AsyncLocalStorage } from "node:async_hooks";
import type { WorkLog } from "../schemas/log.js";
import type { MemoryProposal } from "../schemas/memoryProposal.js";
import type { MemoryFile } from "../schemas/memory.js";

// Per CLI invocation only. These commands read history and may write derived
// artifacts, but never change source logs or memory. Do not cache rendered text,
// filtered results, or data across invocations or in a memory-writing command.
type Reads = {
  proposals: Map<string, Promise<MemoryProposal[]>>;
  logs: Map<string, Promise<WorkLog[]>>;
  memory: Map<string, Promise<MemoryFile>>;
};
const reads = new AsyncLocalStorage<Reads>();

export function withResumeReads<T>(run: () => Promise<T>): Promise<T> {
  return reads.run({ logs: new Map(), memory: new Map(), proposals: new Map() }, run);
}

function once<T>(cache: Map<string, Promise<T>> | undefined, key: string, load: () => Promise<T>): Promise<T> {
  if (!cache) return load();
  const hit = cache.get(key);
  if (hit) return hit;
  const data = load();
  cache.set(key, data);
  return data;
}

export function readLogsOnce(dir: string, load: () => Promise<WorkLog[]>): Promise<WorkLog[]> {
  return once(reads.getStore()?.logs, dir, load);
}

export function readMemoryOnce(file: string, load: () => Promise<MemoryFile>): Promise<MemoryFile> {
  return once(reads.getStore()?.memory, file, load);
}

export function readProposalsOnce(dir: string, load: () => Promise<MemoryProposal[]>): Promise<MemoryProposal[]> {
  return once(reads.getStore()?.proposals, dir, load);
}
