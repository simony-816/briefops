#!/usr/bin/env node
import { Command } from "commander";
import { registerHarnessCommands } from "./commands/harness.js";
import { BriefOpsError } from "./core/errors.js";

// Routing needs no workspace, storage, YAML or schema initialization.
async function start(argv: string[]): Promise<void> {
  if (argv[2] === "harness") {
    const program = new Command().name("briefops");
    registerHarnessCommands(program);
    await program.parseAsync(argv);
    return;
  }
  const { main } = await import("./cli.js");
  await main(argv);
}

start(process.argv).catch((error: unknown) => {
  if (error instanceof BriefOpsError) {
    console.error(`Error: ${error.message}`);
  } else if (error instanceof Error) {
    console.error(error.message);
  } else {
    console.error(String(error));
  }

  process.exitCode = 1;
});
