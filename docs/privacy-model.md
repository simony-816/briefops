# BriefOps Privacy Model

BriefOps is local-first. It stores work history, memory, proposals, patches, generated prompts, and plugin assets under `.briefops/` in the current repository.

## Export Policies

`local-private` is for local terminal and local Codex/Claude/Cursor use. It may include private project details, local private memory, local work logs, risks, next steps, worker history, and metadata counts.

`shared-only` is for artifacts that may leave the local workspace. It includes only memory items marked `visibility: shared` and `exportable: true`.

Before sharing, review the task, completion promise and any supplied IDs. A named worker can also expose its canonical project ID. Shared-only `prime` hides automatically selected worker names and the private fields `logId`, `lastResult` and `lastResultOmitted`. Full routing JSON echoes supplied task text. Use `harness route --compact` to suppress it.

Shared-only omits:

- private memory,
- local project file details,
- raw work logs,
- open risks,
- local next steps,
- private worker lessons,
- private incidents,
- recent work history,
- private worker history,
- private metadata counts.

## Router Exports

`briefops export agents-md`, `briefops export claude-md`, `briefops export cursor-rules`, and `briefops export all` generate router files. Router files point AI harnesses to BriefOps commands. They do not copy `.briefops` memory, logs, worker summaries, handoffs, incidents, or private decisions.

## Local Memory And Explicit Boundaries

`briefops finish "Outcome"` creates a private work log. Optional durable fields in this form always require review before promotion. Shared-only readiness in `prime` and `continue` ignores private log activity.

The detailed `briefops finish --task ... --result ...` form applies explicit durable fields locally by default and keeps proposal files as an audit trail. Inferred suggestions require review or explicit opt-in. This updates files under the current repository's `.briefops/` workspace only.

Explicit direction is still required before applying skill patches or sharing private memory outside the local workspace. Use `--export-policy shared-only` for portable or committable context.

## Doctor Checks

`briefops doctor --privacy` checks local memory sharing hazards:

- `.briefops/` gitignore coverage,
- private memory marked exportable,
- secret-like local memory strings.

`briefops doctor --stability` checks local workspace integrity, including schema validity, duplicate memory ids, broken references, managed-path symlinks, and orphaned review artifacts. It is read-only, reports bounded examples, and does not add detailed doctor output to generated prompt artifacts.

During a locked CLI write, Ctrl+C or SIGTERM allows the operation to finish and release its locks before exit. Check `briefops log list` before retrying. Process kills and power loss can still leave a lock for up to 30 minutes.

`briefops doctor --security --fix-stale-locks` removes stale lock files only. It does not remove fresh locks or other workspace files.

`briefops doctor --strict --json` aggregates stability, security, privacy, memory hygiene and runtime readiness. It reports `releaseReady: false` when any warning or failure remains, so privacy warnings such as an unignored `.briefops/` workspace cannot silently pass a release gate.
