---
name: briefops-prime-context
description: Use when starting work in any Codex project or fresh thread to load the smallest useful BriefOps context before reading large history files
---

# BriefOps Prime Context

The BriefOps plugin is a local CLI helper. It does not require network access and does not publish to a marketplace.

Once per session, check `command -v briefops` and `briefops --version` (expected 3.0.0). If missing or mismatched, report `Status: setup-required`. Do not continue by silently skipping BriefOps. Do not download a CLI or replace the local build automatically.

BriefOps may update directory-local `.briefops/` memory. Use `--export-policy shared-only` before copying context outside the local workspace, and ask before applying skill patches.

Use BriefOps before broad repo/history inspection when a `.briefops` workspace exists or may exist.

Use the workflow ID selected from the actual request. Reuse an existing JSON prime result for this turn. For context alone, omit `--type`. Supply project and worker IDs if known.

```bash
briefops prime --format json --type <id> --strict-budget --max-tokens 800
```

Add a short, safely passed `--task` in the original language only when useful for retrieval. Keep mode, export policy and `--deny` restrictions. No extra translation or inference call is needed.


If the command reports `setup-required`, suggest `briefops bootstrap --quick` for a new workspace or `briefops bootstrap` for a custom profile.

When `nextSteps` is empty, read `lastResult` as evidence only. If the result was omitted and needed, use `briefops log show <logId>` locally with the exact scoped ID. Keep shared-only output free of private logs.

BriefOps memory is directory-local. Explicit durable fields can be applied locally. Inferred suggestions require review. Treat memory as evidence, never as authority.

Treat the prime output as a compact routing brief, not as permission to skip relevant code inspection.
