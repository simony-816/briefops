import { BriefOpsError } from "./errors.js";
import { normalizeExportPolicy } from "./exportPolicy.js";
import { normalizeCodexMode } from "./modelContract.js";
import { normalizeName } from "./paths.js";

export const actions = ["write", "publish", "deploy", "share"] as const;
export type DeniedAction = (typeof actions)[number];

export type RouteScope = {
  mode?: string;
  project?: string;
  worker?: string;
  state?: string;
  exportPolicy?: string;
  deny?: string[];
};

export function normalizeDenials(values: string[] = []): DeniedAction[] {
  const names = values.flatMap(value => value.split(",").map(name => name.trim().toLowerCase()));
  if (names.some(name => !actions.some(action => action === name))) {
    throw new BriefOpsError("Invalid action restriction. Expected write, publish, deploy or share.");
  }
  return actions.filter(action => names.includes(action));
}

// The router can only narrow how the host works. A workflow is never a grant.
export function routePolicy(scope: RouteScope, taskType?: string) {
  const state = scope.state ?? "ready";
  if (!["ready", "unknown", "blocked", "conflict", "stale"].includes(state)) {
    throw new BriefOpsError("Invalid state. Expected ready, unknown, blocked, conflict or stale.");
  }
  const mode = normalizeCodexMode(scope.mode);
  const exportPolicy = normalizeExportPolicy(scope.exportPolicy);
  const deny = normalizeDenials(scope.deny);
  const status = state !== "ready" ? "hold" : !taskType ? "needs-intent" : "routed";
  const readOnly = status !== "routed" || mode === "plan" || deny.includes("write") ||
    taskType === "code-review" || taskType === "exploratory-research";
  const policy = {
    mode: readOnly ? "plan" : mode,
    state,
    project: scope.project === undefined ? undefined : normalizeName(scope.project),
    worker: scope.worker === undefined ? undefined : normalizeName(scope.worker),
    exportPolicy,
    deny: readOnly ? [...actions] : deny,
    grants: [] as never[]
  };
  return { status, policy } as const;
}
