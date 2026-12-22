import { promises as fs } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { briefopsVersion } from "../src/version.js";

describe("BriefOps version", () => {
  it("matches package.json", async () => {
    const packageJson = JSON.parse(
      await fs.readFile(path.join(process.cwd(), "package.json"), "utf8")
    ) as { version: string };

    expect(briefopsVersion).toBe(packageJson.version);
    const lock = JSON.parse(await fs.readFile(path.join(process.cwd(), "package-lock.json"), "utf8"));
    expect(lock.version).toBe(packageJson.version);
    expect(lock.packages[""].version).toBe(packageJson.version);
  });
  it("keeps the bundled Codex plugin on the same release version", async () => {
    const manifest = JSON.parse(
      await fs.readFile(
        path.join(process.cwd(), "plugins/briefops-codex/.codex-plugin/plugin.json"),
        "utf8"
      )
    ) as { version: string };
    const packageJson = JSON.parse(
      await fs.readFile(path.join(process.cwd(), "package.json"), "utf8")
    ) as { version: string };

    expect(manifest.version).toBe(packageJson.version);
  });
});
