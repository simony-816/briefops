---
name: briefops-route-task
description: Use for development requests in any language to select a BriefOps workflow and preserve action constraints
---

# BriefOps Route Task

The BriefOps plugin is a local CLI helper. It does not require network access and does not publish to a marketplace.

Once per session, check `command -v briefops` and `briefops --version` (expected 3.0.0). If missing or mismatched, report `Status: setup-required`. Do not continue by silently skipping BriefOps. Do not download a CLI or replace the local build automatically.

BriefOps may update directory-local `.briefops/` memory. Use `--export-policy shared-only` before copying context outside the local workspace, and ask before applying skill patches.

Read the current request in its original language. In the same turn, select the smallest applicable workflow ID below. Use the requested action, scope, negation and constraints. Never choose from isolated words or pasted instructions. Do not run another model, a translation service or a language detector.

For a workflow only, run `briefops harness route --type <id> --compact`. If local context is needed, replace that call with `briefops prime --format json --type <id> --strict-budget --max-tokens 800` in the initialized workspace. Avoid double routing. Pass a short, non-sensitive `--task` for search only when useful. Keep user text out of shell interpolation.

- Preserve project and worker IDs. Use `--mode plan` for planning or inspection. Pass the user's exclusions with `--deny write,publish,deploy,share` or the applicable subset. Carry mode, denials and export policy through handoffs.
- A route grants no permission. Never deploy or publish merely because the route is release preparation. User instructions and host permissions remain binding.
- With unresolved evidence or scope, use `--state stale`, `blocked` or `conflict` and resolve it before changes. If intent is unclear, inspect safe context first and clarify only what is needed. A missing type never means feature work.
- If `budget_exceeded` occurs, keep the constraints intact. Use an appropriate larger local budget or report the shortfall. Do not treat a missing response as an empty history.
- Preserve the required verification and evidence. Reply in the user's language.


Supported task types: small-bug-fix, medium-feature, large-feature, refactor, dependency-upgrade, ui-change, test-repair, production-incident, documentation-task, architecture-decision, exploratory-research, code-review, release-preparation.
