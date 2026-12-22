import { promises as fs, type Stats } from "node:fs";
import path from "node:path";
import { BriefOpsError } from "./errors.js";

export const privateFileMode = 0o600;
export const privateDirectoryMode = 0o700;

// Trust the user-selected project location (including aliases like /tmp).
// Refuse links from .briefops itself through the final component, even when
// dangling. No cache: writers must recheck the current directory tree.
function managedComponents(filePath: string): string[] | undefined {
  const absolute = path.isAbsolute(filePath) ? filePath : process.cwd() + path.sep + filePath;
  const root = path.parse(absolute).root;
  const parts = absolute.slice(root.length).split(path.sep === "\\" ? /[\\/]/ : "/");
  const start = parts.findIndex((component) => component.toLowerCase() === ".briefops");
  if (start < 0) return undefined;
  if (parts.includes("..", start)) {
    throw new BriefOpsError("Parent traversal is not allowed in managed .briefops paths.");
  }
  const base = path.join(root, ...parts.slice(0, start + 1));
  return [base, ...parts.slice(start + 1).filter((name) => name && name !== ".")];
}

export function isManagedPath(filePath: string): boolean {
  return managedComponents(filePath) !== undefined;
}

export async function inspectManagedPath(
  filePath: string,
  expected?: "directory" | "file"
): Promise<{ managed: false } | { managed: true; stat?: Stats }> {
  const components = managedComponents(filePath);
  if (!components) return { managed: false };

  let current = components[0];
  for (const [i, component] of components.entries()) {
    if (i > 0) current = path.join(current, component);
    let stat: Stats;
    try {
      stat = await fs.lstat(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { managed: true };
      throw error;
    }
    if (stat.isSymbolicLink()) {
      throw new BriefOpsError(`Refusing symlink in managed .briefops path: ${current}`);
    }
    const leaf = i === components.length - 1;
    if ((i === 0 || !leaf || expected === "directory") && !stat.isDirectory()) {
      throw new BriefOpsError(`Expected managed directory: ${current}`);
    }
    if (leaf) {
      if (expected === "file" && !stat.isFile()) {
        throw new BriefOpsError(`Expected managed file: ${current}`);
      }
      return { managed: true, stat };
    }
  }
  throw new BriefOpsError("Invalid managed path.");
}
