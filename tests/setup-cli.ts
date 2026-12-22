import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
export function cli(cwd: string, ...args: string[]) {
  return run(process.execPath, [
    "--import", path.resolve("node_modules/tsx/dist/loader.mjs"), path.resolve("src/index.ts"), ...args
  ], { cwd });
}
