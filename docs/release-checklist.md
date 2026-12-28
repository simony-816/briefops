# Release Checklist

Before publishing BriefOps:

```bash
npm run build
npm test
npm audit --audit-level=moderate
npm pack --dry-run
npm run verify:release
briefops --help
npm whoami
npm view briefops versions --json
```

`npm audit --audit-level=moderate` is included in `npm run verify:release`. It contacts the npm registry and sends dependency/audit metadata, so run it only from an environment where that network disclosure is acceptable.

Run the manual smoke test in a separate shell with the candidate CLI first on PATH. Return to the source repository before preparing tags.

```bash
tmpdir="$(mktemp -d)"
cd "$tmpdir"
briefops init
briefops codex install
briefops codex plugin install
briefops skill create risk-review
briefops project create atlas-q
briefops worker create quant-reviewer --project atlas-q --skills risk-review
briefops worker use quant-reviewer
briefops export agents-md --force
briefops export claude-md --force
briefops export cursor-rules --force
briefops prime --task "Start this task." --format codex --max-tokens 800
briefops compare context --worker quant-reviewer --task "Start this task."
briefops obs continuity --worker quant-reviewer --task "Start this task." --json
briefops doctor --stability
briefops doctor --security
briefops doctor --security --fix-stale-locks
briefops doctor --privacy --fix-gitignore
briefops doctor --privacy
briefops doctor --strict --json
briefops harness route --type code-review --compact
briefops harness matrix
briefops finish --worker quant-reviewer --project atlas-q --skill risk-review --task "Review work" --result "Found unresolved risk." --lesson "Check unresolved risk before finishing." --importance durable
briefops finish --worker quant-reviewer --project atlas-q --skill risk-review --task "Review pending memory path" --result "Created review proposal." --decision "Use review mode only when a pending queue is explicitly desired." --memory-review
briefops memory proposal-apply latest
briefops finish --worker quant-reviewer --task "Fix typo" --result "Fixed typo." --importance trivial
briefops memory hygiene
briefops memory prune --dry-run
```

Confirm:

- `briefops --version`, `package.json`, and the bundled Codex plugin manifest all report the same version.
- `docs/file-format.md`, `docs/compatibility.md`, and `docs/privacy-model.md` describe the 3.x public behavior and current workspace file contract.
- The target package version is not already present in `npm view briefops versions --json`.
- npm authentication has read-write access to the `briefops` package.
- `briefops harness route --type code-review --json` returns the workflow depth, artifacts, exit criteria, and final-response contract for the task. Text alone returns `needs-intent` with a null route.
- `briefops obs continuity` reports compression, continuity, queues, and memory hygiene counts without dumping private memory.
- Harness exports are routers, not memory dumps.
- `shared-only` exports omit private memory, local project file details, raw work logs, open risks, local next steps, private worker history, and private metadata counts.
- A sentence alone creates a private log with no inferred proposals. Add a decision to a summary and verify zero active items until the exact proposal is approved. A detailed `finish --task ... --result ...` applies explicit memory by default. Skill patches still require explicit direction.
- Run `npm test -- tests/risk-continuity.test.ts`. Check multi-worker inbox totals, fresh briefs after risk closure, and recall of an applied incident with the same text as an earlier risk. Pending and rejected proposals must stay out of selected memory.
- Confirm ambiguous one-sentence saves fail before logging, and private activity cannot change shared-only readiness. Interrupt a disposable write and check the log and lock before retrying.
- `finish --importance trivial` and `finish --no-memory-proposal` avoid durable memory proposals.
- `memory hygiene` and `memory prune --dry-run` do not mutate memory.
- Memory items and proposals can carry optional evidence anchors without breaking older memory files.
- Proposal generation and application are local file-backed operations protected by workspace locks.
- `doctor --stability` is read-only, bounds detailed examples, and does not add diagnostics to generated prompt artifacts.
- `doctor --security --fix-stale-locks` removes stale locks only.
- `doctor --strict --json` reports `releaseReady: false` when any release-readiness warning or failure remains.
- Explicit output paths do not overwrite without `--force`.
- Generated Codex plugin files do not overwrite local changes without `--force`.
- `.briefops/` is ignored or intentionally curated.
- `npm pack --dry-run` includes assets/readme, docs, examples, plugins, dist, README, LICENSE, SECURITY, CONTRIBUTING, CODE_OF_CONDUCT, and CHANGELOG.

## Editor verification

Use disposable projects and synthetic data. Run the README example against a clean install of the packed CLI. Check that an empty project receives no editor files and that a fresh process recalls the saved outcome only in local output. Repeat with an explicit next step and verify both fields. Verify shared output includes an exportable test fact.

For each editor, record the app version and whether it discovers the instructions, respects opt-in use, and offers a Markdown fallback when the CLI is unavailable. A generated file alone does not establish that an editor loaded it.

| Editor | Setup option | Manual check |
| --- | --- | --- |
| Claude Code | `--tool claude-code` | Verify `CLAUDE.md` in a new session. |
| Codex | `--tool codex` | Verify `AGENTS.md` without a required plugin. |
| Cursor | `--tool cursor` | Check that the new rule is optional. |
| Antigravity IDE | `--tool antigravity` | Confirm rule discovery, explicit @ activation and an unaffected unrelated chat. Check existing `AGENTS.md` and `GEMINI.md` for overlap. |

Request a shared handoff and verify no private test marker appears. Review local output separately, paste an approved excerpt in a second tool and ask it to explain the decision. Record the actual answer and the next action. Limit published claims to tested behavior. Keep Markdown instructions if the editor path is unavailable.

## Prepare the exact artifact

Run `npm pack` from the verified source tree. Install the resulting tarball in a clean directory. Check the installed CLI and plugin versions, run the smoke test above, then run `npm publish ./briefops-3.1.0.tgz --dry-run` from the artifact directory. Record the SHA-256 digest.

## Maintainer publication

Confirm the remote, release commit and tag, check registry access and recheck the version immediately before publishing. Attach the tested tarball and its checksum to the corresponding GitHub release. Publish the same tarball to npm using the intended distribution tag. Check the resulting registry version and integrity against the local package.
