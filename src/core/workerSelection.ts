import { readBriefOpsConfig } from "./config.js";
import { workerFilePath } from "./paths.js";
import { pathExists } from "./storage.js";
import { listWorkers, readWorker } from "./worker.js";
import type { WorkerProfile } from "../schemas/worker.js";

// A missing, archived or reassigned default must not silently switch the user to another worker.
export async function selectImplicitWorker(cwd: string): Promise<{
  worker?: WorkerProfile;
  activeNames: string[];
  hasDefaults?: boolean;
}> {
  const { defaults } = await readBriefOpsConfig(cwd);
  const active = defaults.worker ? undefined : await listWorkers({ cwd, status: "active" });
  const name = defaults.worker ?? (active?.length === 1 ? active[0].name : undefined);
  if (name && await pathExists(workerFilePath(cwd, name))) {
    const worker = await readWorker(cwd, name);
    if (worker.status === "active" && worker.name === name &&
        (!defaults.project || defaults.project === worker.project)) {
      return { worker, activeNames: [] };
    }
  }
  const candidates = active ?? await listWorkers({ cwd, status: "active" });
  return { activeNames: candidates.map(profile => profile.name), hasDefaults: Boolean(defaults.worker || defaults.project) };
}
