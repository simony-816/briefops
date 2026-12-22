---
name: briefops-finish-task
description: Use when finishing a Codex task to record the outcome, update directory-local durable memory, and prepare the next thread
---

# BriefOps Finish Task

The BriefOps plugin is a local CLI helper. It does not require network access and does not publish to a marketplace.

Once per session, check `command -v briefops` and `briefops --version` (expected 3.1.0). If missing or mismatched, report `Status: setup-required`. Do not continue by silently skipping BriefOps. Do not download a CLI or replace the local build automatically.

BriefOps may update directory-local `.briefops/` memory. Use `--export-policy shared-only` before copying context outside the local workspace, and ask before applying skill patches.

Record work only when asked. Draft one factual sentence from the verified outcome. Use the user's wording or get confirmation before saving your draft.

```bash
briefops finish "<confirmed outcome>" --export-policy shared-only --mode plan
```

Pass the sentence as a single argument. Keep the original language. Never store secrets or personal data. Respect all existing restrictions. If selection is unclear, stop and ask which profile to use.

Include any agreed `--next-step` and still-open `--open-risk` in the latest snapshot. A sentence alone saves private history. Add `--decision`, `--lesson` or `--incident` only when requested. These fields and risks create review drafts. Never approve your own draft.

Use `--task` and `--result` for detailed logs only when explicitly requested. This form applies explicit durable fields by default. Use `--memory-review` for proposed entries. Honor `--no-memory-proposal` and preserve `--mode`, `--deny` and `--export-policy`.
