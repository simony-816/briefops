import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/cli.js";
import { generateCodexMission, generateCodexResume } from "../src/core/codex.js";
import { generateHandoff, inspectSavedHandoff } from "../src/core/handoff.js";
import { listWorkLogs } from "../src/core/log.js";
import { createProject } from "../src/core/project.js";
import { createSkill } from "../src/core/skill.js";
import { createWorker } from "../src/core/worker.js";
import { continueWork, finishWork, packResume } from "../src/core/workflow.js";
import { initWorkspace } from "../src/core/workspace.js";
import { withTempDir } from "./helpers.js";

const worker = "tester";
const task = "更新内容を確認";
const allDenied = "Denied actions: write, publish, deploy, share.";

async function seed(cwd: string) {
  await initWorkspace(cwd);
  await createProject({ cwd, name: "alpha" });
  await createSkill({ cwd, name: "qa" });
  await createWorker({ cwd, name: worker, skills: ["qa"], project: "alpha", description: "PRIVATE_WORKER" });
}

async function cli(cwd: string, args: string[]) {
  const dir = vi.spyOn(process, "cwd").mockReturnValue(cwd);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await buildProgram().exitOverride().parseAsync(args, { from: "user" });
    return output.mock.calls.map(([line]) => String(line)).join("\n");
  } finally {
    err.mockRestore();
    output.mockRestore();
    dir.mockRestore();
  }
}

describe("receiving agent restrictions", () => {
  it("carries denials and plan mode through finish, continue, every saved artifact and the next command", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const input = { cwd, worker, task, mode: "execute", deny: ["write"] };
      const finished = await finishWork({ ...input, result: "OK" });
      const continued = await continueWork({ ...input, pack: true, budget: 250 });
      for (const cmd of [finished.nextCommand, continued.nextCommand]) {
        expect(cmd).toContain("--mode plan --deny write,publish,deploy,share");
        expect(cmd).not.toContain("--mode execute");
      }
      for (const target of [continued.handoffPath, continued.resumePath, continued.packPath]) {
        const body = await readFile(target!, "utf8");
        expect(body).toContain(allDenied);
        expect(body).toContain("Plan only.");
        expect(body).not.toMatch(/Execute only the current task|bounded loop|Paste it into Codex/);
      }
      const saved = await inspectSavedHandoff(cwd, "latest");
      expect(saved.metadata.deny).toEqual(["write", "publish", "deploy", "share"]);
      const resume = await generateCodexResume({ cwd, worker, task, fromHandoff: "latest", mode: "execute" });
      expect(resume.content).toContain("Plan only.");
      expect(resume.content).not.toContain("Execute only the current task");
    });
  });

  it("merges saved denials during shared-only regeneration without copying private content", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const local = await generateHandoff({ cwd, worker, task: "SECRET", save: true, deny: ["publish"] });
      const result = await generateCodexResume({
        cwd, worker, task, fromHandoff: local.id, exportPolicy: "shared-only", deny: ["deploy", "share"]
      });
      expect(result.content).toContain("Denied actions: publish, deploy, share.");
      expect(result.content).not.toMatch(/PRIVATE_WORKER|SECRET/);
      const shared = await generateHandoff({
        cwd, worker, task, exportPolicy: "shared-only", save: true, mode: "plan"
      });
      const reloaded = await generateCodexResume({ cwd, worker, task, fromHandoff: shared.id, mode: "execute" });
      expect(reloaded.content).toContain(allDenied);
      expect(reloaded.content).not.toMatch(/PRIVATE_WORKER|Execute only/);
    });
  });

  it("retains the saved mode and suppresses write recommendations on plan-only resumes", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const saved = await generateHandoff({ cwd, worker, task, save: true, mode: "execute", deny: ["deploy"] });
      const resume = await cli(cwd, ["codex", "resume", "--task", task, "--from-handoff", saved.id]);
      expect(resume).toContain("Execute only the current task");
      expect(resume).toContain("Denied actions: deploy.");
      await finishWork({ cwd, worker, task, result: "OK", lessons: ["pending"], memoryReview: true });
      const output = await cli(cwd, ["continue", "--worker", worker, "--task", task, "--deny", "write"]);
      expect(output).toContain("proposal-show latest");
      expect(output).not.toMatch(/proposal-(apply|reject)/);
    });
  });

  it("does not create outputs when restrictions are invalid, including corrupted saved denials", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const invalid = { cwd, worker, task, deny: ["publish", "unexpected"] };
      await expect(finishWork({ ...invalid, result: "ok" })).rejects.toThrow(/restriction/i);
      await expect(continueWork({ ...invalid, pack: true })).rejects.toThrow(/restriction/i);
      await expect(packResume(invalid)).rejects.toThrow(/restriction/i);
      expect(await listWorkLogs({ cwd })).toHaveLength(0);
      expect(await readdir(path.join(cwd, ".briefops/handoffs"))).toHaveLength(0);
      const saved = await generateHandoff({ cwd, worker, task, save: true, deny: ["publish"] });
      await writeFile(saved.savedPath!, saved.content.replace("publish", "unexpected"));
      await expect(generateCodexResume({ cwd, worker, task, fromHandoff: saved.id, save: true }))
        .rejects.toThrow(/Invalid frontmatter/);
    });
  });

  it("parses repeated options on the actual commands and keeps a denied mission plan-only", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const common = ["--worker", worker, "--task", task, "--mode", "execute",
        "--deny", "deploy,publish", "--deny", "SHARE,deploy"];
      const finished = await cli(cwd, ["finish", ...common, "--result", "ok"]);
      expect(finished).toContain("--deny publish,deploy,share");
      const commands = [
        ["handoff", "generate"], ["codex", "resume"], ["codex", "mission"]
      ];
      for (const cmd of commands) {
        const body = await cli(cwd, [...cmd, ...common]);
        expect(body).toContain("Denied actions: publish, deploy, share.");
      }
      for (const cmd of [["pack", "resume"], ["continue", "--pack"]]) {
        const output = await cli(cwd, [...cmd, ...common, "--deny", "write"]);
        const file = output.match(/^Saved portable resume pack: (.+)$/m)![1];
        const content = await readFile(file, "utf8");
        expect(content).toContain(allDenied);
        expect(content).toContain("Plan only.");
        expect(content).not.toContain("Execute only");
      }
      const mission = await generateCodexMission({ cwd, worker, task, mode: "execute", deny: ["write"] });
      expect(mission.content).toContain("Plan only.");
      expect(mission.content).not.toMatch(/Execute only|Deliver the requested change/);
    });
  });

  it("keeps legacy output compact when no denials are requested", async () => {
    await withTempDir(async cwd => {
      await seed(cwd);
      const handoff = await generateHandoff({ cwd, worker, task, save: true });
      const resumed = await generateCodexResume({ cwd, worker, task, fromHandoff: handoff.id });
      expect(handoff.content).not.toMatch(/Denied actions:|\ndeny:/);
      expect(resumed.content).not.toContain("Denied actions:");
      expect(resumed.content).toContain("bounded loop");
    });
  });
});
