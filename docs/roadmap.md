# Roadmap

## 3.1 setup and handoffs

**Keep your tools. Keep your context.** Developers working in a single editor can use the [three-command workflow](../README.md#start-here) without installing an agent runtime.

- `briefops setup` prepares the starter profile. No editor or plugin is required.
- `setup --tool` adds a single project instruction file for Claude Code, Codex, Cursor or Antigravity IDE. Preview changes with `--dry-run`.
- `export antigravity-rules` prepares a manual IDE rule independently. The CLI path uses reviewed Markdown.
- [Editor verification](release-checklist.md#editor-verification) covers manual discovery and activation separately from automated file generation and CLI checks.

See the [original implementation plan in Korean](superpowers/plans/2026-12-22-briefops-3-1-onboarding.md) for scope and trade-offs. Existing workspaces retain schema `1.0.0` and the original `bootstrap` and `export all` behavior.

## Later

- Measure the time and accuracy of resuming work against handwritten Markdown and each tool's built-in features. Publish the test conditions with the results.
- Improve isolation between workers that share a skill and check how often older risks resurface.
- Evaluate additional ways to resume across tools, richer continuity tests, shared memory bundles and signed artifacts.
- Explore persistent workflow records and Spec Kit detection after the single-tool setup is reliable.

## Shipped

- **3.0.0** added quick setup, explicit workflow selection, restrictions across handoffs, recovery of the last local result and compact JSON with an optional byte ceiling.
- **2.1.x** added evidence references, continuity reports, local release checks and workflow routing.
- **1.0** introduced local instructions, memory hygiene, context comparison, privacy controls and file format documentation.

See the [changelog](../CHANGELOG.md) for release details.

## Out of scope

BriefOps remains a local CLI. The roadmap excludes agent execution, hosted services, cloud sync, LLM API calls, vector databases, a web dashboard, required marketplaces and automatic approval of inferred suggestions or skill patches.
