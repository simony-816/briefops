# Changelog

## 3.1.0

### Keep your tools. Keep your context.

- Save a private handoff with `briefops finish "What changed"`. A sentence alone creates no memory drafts. Include `--next-step` to see both the result and the follow-up in a fresh `briefops prime`. Optional memory fields in this form require review.
- Stop an ambiguous one-sentence save before writing. Keep a detailed log when profile selection fails and avoid promoting its memory across projects. A shared recommendation without a public task now opens in plan mode.
- Let active CLI writes finish and release their locks on Ctrl+C or SIGTERM. Check the log before retrying. A forced kill or power loss can still leave a lock until expiry.
- Count open risks in `inbox` from each project's latest entry per worker. A busy worker can no longer hide another worker's unresolved risks.
- Keep applied incidents available for recall even when the same text was first recorded as a risk. New briefs use current worker history and exclude stale follow-ups and unapproved one-sentence drafts.
- Start with `briefops setup`. It creates a local profile and keeps your editor configuration intact. Preview changes with `--dry-run`.
- Choose one optional instruction file with `setup --tool claude-code`, `codex`, `cursor` or `antigravity`. Repeated setup keeps identical files and reports conflicts before writing. Existing custom profiles stay in place.
- Preview a manual Antigravity IDE rule with `briefops export antigravity-rules --stdout`. The generated instructions request a shared brief. Review private follow-ups locally before pasting them. Check discovery in your editor.
- Follow a payment retry example in the [README](README.md) or explore the [CLI guide](docs/cli-guide.md). Existing `bootstrap` and `export all` workflows keep their prior behavior. No data migration is required.

## 3.0.0 - 2026-12-22

### Upgrade from 2.x

- **Breaking change.** The harness now requires an explicit workflow ID to select a route. Use `briefops harness matrix` to list the 13 IDs and pass one with `--type`. With task text alone, `harness route --json` returns `needs-intent` and a null route. Check for `status: routed` before using it.
- Existing workspace files keep schema `1.0.0`. Review local customizations before refreshing the matching Codex plugin. See the [migration guide](docs/compatibility.md).

### Work across sessions

- Set up a project, worker and skill together with `briefops bootstrap --quick` in a new directory.
- Save work to the selected worker or the only eligible active worker. When the selection is ambiguous, `finish` keeps the log and explains how to select a worker.
- Resume from the latest matching record. If no next step was supplied, local `prime` shows the completed result as evidence when space allows. A follow-up without an action opens in plan mode.
- Keep Unicode display names local, search across writing systems and review inferred memory before applying it.
- Bound JSON output by UTF-8 bytes with `--strict-budget`, carry restrictions through handoffs and exclude private work logs from shared briefs.
- Harden managed file paths and update build dependencies while retaining Node.js 20 runtime support.

## 2.2.0 - 2026-07-12

- Add runtime readiness checks to strict doctor output so local plugin and prompt drift are visible before release.
- Make evaluation failures exit nonzero so release gates fail on failed eval cases.
- Preserve explicit Codex modes and neutral worker defaults in generated context.
- Isolate project-scoped memory, filter superseded memory, and mark generated context with model-facing authority and side-effect contracts.
- Document the model readiness hardening plan and release safety constraints for the 2.2.x line.

## 2.1.3 - 2026-07-05

- Add lightweight utility evaluation documentation and example eval logs.
- Refresh the npm lockfile after dependency update with zero reported audit vulnerabilities.

## 2.1.2 - 2026-07-01

- Add an explicit BriefOps environment gate to generated startup guidance so missing `briefops` on `PATH` becomes `Status: setup-required` instead of a silently skipped prime step.

## 2.1.1 - 2026-06-28

- Refresh the development dependency baseline for Node.js type definitions and Vitest lockfile resolution.
- Prepare the npm package version for the next patch publication after the GitHub-only `v2.1.0` tag.
- Clarify npm install, release readiness, and 2.1.x public documentation.

## 2.1.0 - 2026-06-22

- Add `briefops harness route` and `briefops harness matrix` as a Codex-first Master Harness routing MVP.
- Add a Codex `briefops-route-task` skill for workflow-depth classification before implementation.
- Add `briefops obs continuity` for compression, continuity, queue, and memory hygiene observability without dumping private memory.
- Add `briefops doctor --strict --json` as a local release-readiness gate across stability, security, privacy, and memory hygiene.
- Add optional evidence anchors to memory items and memory proposals.
- Harden lock stale detection so fresh in-progress lock files are not removed during concurrent writes.
- Update release readiness docs and patch the esbuild lockfile to clear npm audit findings.

## 2.0.0 - 2026-06-14

- Make `briefops finish` apply durable directory-local memory by default while retaining proposal files as an audit trail.
- Add `--memory-review` for explicit pending memory queues.
- Update Codex/plugin/router guidance to treat `.briefops/` memory as local repo state and reserve confirmation for external sharing or skill patches.

## 1.1.0 - 2026-06-10

- Add `briefops doctor --stability` for bounded read-only workspace integrity checks.
- Detect invalid workspace schemas, duplicate memory ids, broken references, managed-path symlinks, and orphaned review artifacts.
- Keep detailed stability diagnostics out of `prime`, handoff, resume, and pack context so local checks do not increase prompt volume.

## 1.0.2 - 2026-06-10

- Include work-log lessons in local handoff, Codex resume, and worker recent-work context before durable memory approval.
- Keep shared-only handoffs and resumes from exposing raw work-log lessons or other private continuity details.
- Clarify immediate handoff versus human-approved durable memory in docs.

## 1.0.1 - 2026-06-09

- Clarify supported security versions for 1.x and 0.2.x alpha.
- Polish repository discovery metadata, README badges, and npm package keywords.
- Upgrade Commander to 15.0.0.

## 1.0.0 - 2026-06-09

- Add local harness router exports for `AGENTS.md`, `CLAUDE.md`, Cursor rules, and `export all`.
- Add context budget inspection and raw-vs-prime context comparison.
- Add finish importance controls plus read-only memory hygiene and prune dry-run reports.
- Keep `briefops --version` in sync with package metadata through a shared version constant.
- Hide private continuity metadata counts from shared-only prime, handoff, resume, and pack flows.
- Protect memory proposal and skill patch generation with workspace locks.
- Document privacy doctor, stale-lock cleanup, and shared-only export boundaries.
- Document the 1.0 file format, compatibility, and privacy contracts.

## 0.2.1-alpha.0

- Add OSS trust documents.
- Add privacy doctor.
- Protect explicit output paths from accidental overwrite.
- Protect generated Codex plugin files from silent local-change overwrite.
- Add harness integration guidance.
- Add release readiness checks.

## 0.2.0-alpha.0

- Add Codex first-context workflow.
- Add local Codex plugin bundle generation.
- Add `briefops prime` and `briefops codex prime`.
- Add default worker selection with `briefops worker use`.
- Add persistent worker finish/continue flow.
- Add human-approved memory proposal flow.
- Add shared-only export policy.
- Add `doctor --security` and stale lock cleanup.
