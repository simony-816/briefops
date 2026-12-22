# BriefOps 3.0.0 Compatibility Policy

BriefOps follows semantic versioning for the public CLI and local file formats.

## Upgrading from 2.x

**Update automated callers before upgrading.** The host selects the workflow from the current request. In version 3, `briefops harness route --task "Review this PR" --json` returns `status: "needs-intent"` and `route: null`. Use a workflow ID from the matrix.

```bash
briefops harness matrix
briefops harness route --type code-review --task "Review this PR" --json
```

Read the route only when `status` is `routed`. A `hold` indicates an unresolved state. Compact output omits the task text and returns `taskType`, policy and verification details. Preserve the effective mode, denied actions and export policy across handoffs. A workflow never grants permission to act. For local context without a workflow, use `briefops prime --format json` without `--type`.

- **Existing workspaces** keep their schema, logs and memory. Use the matching 3.0.0 CLI and Codex plugin. Review any local edits before refreshing generated guidance. `bootstrap --quick` is for new workspaces.
- **Worker selection** uses the selected active worker or the sole active worker when no default exists. Pass both `--project` and `--worker` for a different project. Use `briefops log add` to write an unscoped log without automatic selection.
- **Local context** can include `lastResult` when the newest matching entry has no next step. Treat it as evidence only. For long results, use the exact `logId` for a local lookup. Shared-only output excludes these fields.
- **Memory** uses explicit durable fields by default. Review inferred suggestions before applying them. Older clients cannot enforce the new restrictions.

## Stable In 3.x

- Public commands documented in `README.md`.
- `.briefops/` source file formats documented in `docs/file-format.md`.
- `shared-only` and `local-private` export policy names.
- Directory-local memory promotion from `finish`, plus reviewable memory proposal and skill patch flows.
- Workspace lock behavior for local write operations.
- Harness router export targets: `agents-md`, `claude-md`, `cursor-rules`, and `all`.
- Master Harness routing commands: `briefops harness route` and `briefops harness matrix`.
- Read-only continuity observability through `briefops obs continuity`.
- Strict local release-readiness aggregation through `briefops doctor --strict`.
- Optional memory evidence anchors with safe defaults for older memory files.
- Runtime readiness warnings for local plugin and prompt drift.
- Evaluation commands that fail with a nonzero exit status when any case fails.

## Compatible Changes

Minor and patch releases may:

- Add optional fields with safe defaults.
- Add new commands or flags.
- Add new generated artifact sections.
- Improve deterministic selection, trimming, and warnings.
- Add new doctor checks that warn without rewriting user data.

## Breaking Changes

Breaking changes require a new major version. Examples:

- Removing or renaming stable CLI commands or flags.
- Changing required fields in documented `.briefops/` source formats.
- Changing `shared-only` so it includes private local content or private metadata counts.
- Auto-applying skill patches or exporting private memory outside the workspace.
- Requiring a hosted service, network dependency, agent runtime, MCP server, vector database, or cloud sync.

## Workspace Version Support

New workspaces write `version: 1.0.0` in `.briefops/config.yaml`.

BriefOps 3.0.0 keeps the workspace schema at `1.0.0` and can read legacy `0.x` workspace configs on a best-effort compatibility basis. Future unsupported workspace schema major versions fail with an explicit upgrade error instead of silently reading incompatible data.

## Migration Policy

BriefOps does not rewrite workspace data during normal reads. Commands that mutate user data are explicit, local, file-backed, and protected by workspace locks.

If a future release needs a migration, it must provide:

- a documented command or manual procedure,
- dry-run or inspection guidance,
- no automatic skill patch application,
- tests covering old fixtures.
