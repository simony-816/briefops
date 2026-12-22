# BriefOps Codex Plugin

This is a skill-only Codex plugin bundle for BriefOps.

It does not run a hosted service and does not sync data. The skills call the local `briefops` CLI and local `.briefops/` workspace.
It does not publish to a marketplace and does not write to global Codex folders by default.

The BriefOps plugin is a local CLI helper. It does not require network access and does not publish to a marketplace. It may update directory-local `.briefops/` memory; use `--export-policy shared-only` before copying context outside the local workspace, and ask before applying skill patches.

Recommended local setup:

```bash
briefops bootstrap --quick
briefops prime --task "Start this task." --format codex
```

At the start of a fresh thread, the first check is the BriefOps environment gate:

```bash
command -v briefops
```

If `briefops` is not on `PATH`, stop and report `Status: setup-required`. Do not continue by silently skipping BriefOps. Verify the local CLI and plugin both report 3.0.0.

In a new directory, `briefops bootstrap --quick` selects worker `default` on project `local` with skill `general`. It preserves existing AGENTS.md guidance by default. For a custom profile, `briefops bootstrap` initializes `.briefops/`, installs `AGENTS.md` first-context guidance, writes local Codex prompt/plugin assets, keeps `.briefops/` ignored by default, and runs bounded privacy/stability checks.

The generated local plugin copy is written to:

```text
.briefops/codex/plugin/briefops
```

BriefOps plugin skills treat `.briefops/` memory as local repo state. Explicit confirmation is reserved for exporting private memory outside the workspace or applying skill patches.

Use `briefops-route-task` to supply the workflow ID understood in the current turn, in any language. In a workspace, `briefops prime --format json --type <id> --strict-budget --max-tokens 800` combines routing and scoped recall. Otherwise use `briefops harness route --type <id> --compact`. Carry the effective mode, export policy and action denials into any continuation. A text-only request returns `needs-intent`. No workflow grants permission to publish, deploy or share.

For repo-level harness guidance, generate router files:

```bash
briefops export agents-md
briefops export all
```

These exports route local harnesses back to `briefops prime`, `briefops finish`, and `briefops continue --pack`. They do not copy `.briefops` memory, logs, handoffs, or worker summaries.

Use shared-only exports for portable context:

```bash
briefops prime --task "Start this task." --format codex --export-policy shared-only
briefops pack resume --worker <worker> --task "Start this task." --export-policy shared-only
```

`shared-only` omits private memory, local project file details, raw work logs, open risks, local next steps, private worker lessons, private incidents, recent work history, and private metadata counts.
