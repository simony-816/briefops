import { readFile } from "node:fs/promises";
import { describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/cli.js";
import { primeContext } from "../src/core/prime.js";
import { createProject, readProject } from "../src/core/project.js";
import { readSkill } from "../src/core/skill.js";
import { readWorker } from "../src/core/worker.js";
import { continueWork } from "../src/core/workflow.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

async function cli(cwd: string, ...args: string[]) {
  const dir = vi.spyOn(process, "cwd").mockReturnValue(cwd);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await buildProgram().exitOverride().parseAsync(args, { from: "user" });
    return output.mock.calls.map(([line]) => String(line)).join("\n");
  } finally {
    output.mockRestore();
    dir.mockRestore();
  }
}

describe("local display names", () => {
  it("keeps multilingual labels local and uses the original IDs to look up and share work", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      const labels = ["배포 준비", "技術レビュー", "مراجع الفريق"];
      await cli(cwd, "project", "create", "alpha", "--display-name", labels[0]);
      await cli(cwd, "skill", "create", "review", "--display-name", labels[1]);
      await cli(cwd, "worker", "create", "tester", "--display-name", labels[2],
        "--project", "alpha", "--skills", "review");

      for (const [kind, id, label] of [
        ["project", "alpha", labels[0]],
        ["skill", "review", labels[1]],
        ["worker", "tester", labels[2]]
      ]) {
        const list = await cli(cwd, kind, "list");
        expect(list).toContain(id);
        expect(list).toContain(label);
        expect(await cli(cwd, kind, "show", id)).toContain(label);
      }
      expect((await readProject(cwd, "alpha")).data.display_name).toBe(labels[0]);
      expect((await readSkill(cwd, "review")).data.display_name).toBe(labels[1]);
      expect(await readWorker(cwd, "tester")).toMatchObject({
        display_name: labels[2], name: "tester", project: "alpha", default_skills: ["review"]
      });
      await expect(readProject(cwd, labels[0])).rejects.toThrow("Invalid name");
      const shared = { cwd, worker: "tester", task: "검토", exportPolicy: "shared-only" as const };
      const prime = await primeContext(shared);
      expect(prime.content).toContain("alpha");
      const run = await continueWork({ ...shared, pack: true });
      const outputs = await Promise.all([run.handoffPath, run.resumePath, run.packPath].map(
        file => readFile(file!, "utf8")
      ));
      for (const out of [prime.content, ...outputs]) {
        for (const label of labels) expect(out).not.toContain(label);
      }
    });
  });

  it("preserves unlabeled files, duplicate labels and exact Unicode text without treating labels as IDs", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      await createProject({ cwd, name: "legacy" });
      expect((await readProject(cwd, "legacy")).raw).not.toContain("display_name");
      expect(await cli(cwd, "project", "list")).not.toContain("Display name");
      const displayName = "Équipe: 👩‍💻 / टीम".normalize("NFD");
      for (const name of ["alpha", "beta"]) {
        await createProject({ cwd, name, displayName });
        const doc = await readProject(cwd, name);
        expect(doc.data).toMatchObject({ name, display_name: displayName });
        expect(doc.body).not.toContain(displayName);
      }
    });
  });

  it("rejects empty labels, terminal controls and embedded line breaks", async () => {
    await withTempDir(async (cwd) => {
      await initWorkspace(cwd);
      for (const displayName of ["  ", "first\nsecond", "alpha\u2028beta", "name\x1b[31m", "bad\u202Ename"]) {
        await expect(createProject({ cwd, name: "unsafe", displayName })).rejects.toThrow(/display_name/);
      }
      await expect(readProject(cwd, "unsafe")).rejects.toThrow("Project not found");
    });
  });
});
