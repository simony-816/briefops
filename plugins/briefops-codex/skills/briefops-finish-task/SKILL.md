---
name: briefops-finish-task
description: Use when finishing a Codex task to record the outcome, update directory-local durable memory, and prepare the next thread
---

# BriefOps Finish Task

The BriefOps plugin is a local CLI helper. It does not require network access and does not publish to a marketplace.

Once per session, check `command -v briefops` and `briefops --version` (expected 3.0.0). If missing or mismatched, report `Status: setup-required`. Do not continue by silently skipping BriefOps. Do not download a CLI or replace the local build automatically.

BriefOps may update directory-local `.briefops/` memory. Use `--export-policy shared-only` before copying context outside the local workspace, and ask before applying skill patches.

Use BriefOps at the end of meaningful work so future Codex threads do not spend tokens rediscovering the same decisions, risks, and lessons.

Run a scoped finish command with the actual result and any durable candidates:

```bash
briefops finish --worker <worker> --task "<task>" --result "<result>" --lesson "<lesson>" --next-step "<next step>"
```

Use explicit `--lesson`, `--decision`, `--incident` and `--open-risk` fields in the original language. Keep stable IDs across changes of language. Preserve `--mode`, `--deny` and `--export-policy` in the suggested continuation. Never store secrets or personal data.

Check the saved project and worker. Include every remaining risk and next step in the new record. Omit `--next-step` when no action was agreed. Earlier records remain available for audit.

Explicit durable fields can become local memory. Do not approve free-text inferences automatically. Honor `--no-memory-proposal` and `--memory-review`.
