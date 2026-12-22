# Quickstart

## Install

For normal use:

```bash
npm install -g briefops@3
briefops --version
```

For repository development:

```bash
npm install
npm run build
npm test
```

## Start a new workspace with any coding tool

Run these commands in a new project with 3.1. BriefOps creates `.briefops/` and updates `.gitignore` if needed. No editor files are required.

```bash
briefops setup
briefops finish "Payment retries use event IDs because timestamps change."
briefops prime
```

Read the local outcome before pasting it. For a specific follow-up add `--next-step "Test refund retries."` when saving. A summary with that flag keeps both the result and the step in the private brief. Include any risks or actions that remain open each time.

A sentence alone creates no memory drafts. Optional `--decision`, `--lesson`, `--incident` and `--open-risk` fields create a draft for [review](memory-lifecycle.md). The command stops before saving if it cannot identify a usable profile. Run `briefops worker list` and choose one with `briefops worker use NAME`.

On 3.0, start with `briefops bootstrap --quick --no-codex --no-plugin` and record outcomes using `briefops finish --task "Review retries" --result "Payment retries use event IDs because timestamps change."`. See [tool integrations](integrations/harnesses.md) for optional instructions.

For an existing workspace, run `briefops worker list` and choose your worker. See the [migration guide](compatibility.md) when upgrading from 2.x.

## Optional project instructions in 3.1

With the default profile, preview just the integration you want. For example, to prepare an Antigravity IDE rule, run the preview first and inspect it.

```bash
briefops setup --tool antigravity --dry-run
briefops setup --tool antigravity
```

The second command writes a manual rule. Confirm it appears in your editor before using it. The other choices are `claude-code`, `codex` and `cursor`. If an existing file conflicts, keep it and copy selected instructions from the preview. The instructions request shared output. For private decisions, review `briefops prime` yourself.

## Custom Codex setup

For a new workspace that should include Codex support, use `briefops bootstrap --quick` without the two opt-out flags. This installs a local plugin bundle and adds guidance when `AGENTS.md` is absent. On a repeat, the quick command preserves the active starter profile and skips installation. Use the [Codex setup instructions](integrations/harnesses.md#codex-app-and-codex-cli) to add the integration later.

Start a fresh thread with the BriefOps environment gate:

```bash
command -v briefops >/dev/null 2>&1
```

If `briefops` is missing from `PATH`, report `Status: setup-required` and follow the installation steps above. For a custom profile, start in a separate directory and run the following commands.

```bash
briefops bootstrap
briefops skill create risk-review --description "Review risk and governance."
briefops project create atlas-q --description "Rule-based quantitative system."
briefops worker create quant-reviewer --project atlas-q --skills "risk-review" --style "skeptical,verify before completion"
briefops worker use quant-reviewer
briefops export all --worker quant-reviewer --dry-run
briefops memory add --type lessons --project atlas-q --skill risk-review --content "Always verify turnover warning threshold."
briefops prime --task "Continue rebalance review" --format codex --max-tokens 800
```

`briefops bootstrap` initializes `.briefops/`, installs `AGENTS.md` guidance that tells Codex to prime BriefOps first, writes local Codex prompt/plugin assets, keeps `.briefops/` ignored by default, and runs bounded privacy/stability checks.

`briefops codex plugin install` is still available as the manual local plugin path. It is deterministic, does not publish to a marketplace, and does not write to global Codex folders by default.

`briefops export all --dry-run` lists the target files without writing. Review them before exporting instructions for Codex, Claude Code, and Cursor. These files point harnesses at BriefOps commands and do not copy `.briefops` memory, logs, handoffs, or worker summaries.

## Persistent Worker Path

After work finishes, log the result and promote only useful lessons:

```bash
briefops finish --project atlas-q --skill risk-review --worker quant-reviewer --task "Review rebalance" --result "Found missing turnover warning check." --lesson "Always verify turnover warning threshold."
briefops continue --worker quant-reviewer --task "Continue rebalance review" --pack
```

`finish` applies explicit durable fields locally by default and keeps the proposal file as an audit trail. Inferred suggestions require review or explicit opt-in. Use `--memory-review` only when you explicitly want a pending local queue.

For small or exploratory work, keep durable memory clean:

```bash
briefops finish --task "Fix typo" --result "Fixed typo." --importance trivial
briefops finish --task "Try discarded approach" --result "Discarded." --no-memory-proposal
briefops memory hygiene
briefops memory prune --dry-run
```

## Shared-Only Export Path

```bash
briefops prime --task "Continue unresolved checks." --format codex --export-policy shared-only
briefops pack resume --worker quant-reviewer --task "Continue unresolved checks." --export-policy shared-only
```

`shared-only` omits private memory, local project file details, raw work logs, open risks, local next steps, private worker lessons, private incidents, recent work history, and private metadata counts.

`local-private` is intended for local terminal/Codex use only.

## Privacy Check

Before publishing a repository or sharing generated context, run:

```bash
briefops doctor --privacy
briefops doctor --privacy --fix-gitignore
briefops doctor --stability
```

`.briefops/` can contain private local work logs and memory. Keep it ignored unless you intentionally curated the contents for sharing.

`doctor --privacy` checks local memory sharing hazards, including `.briefops/` gitignore coverage, private/exportable memory, and secret-like memory strings.

`doctor --stability` is a read-only local integrity check for schema validity, duplicate memory ids, broken references, managed-path symlinks, and orphaned review artifacts. Its detailed output is bounded and is not added to `prime`, handoff, resume, or pack context.

## Context Budget Check

```bash
briefops inspect budget
briefops compare context --worker quant-reviewer --task "Continue rebalance review"
```

Use these before adding more always-loaded instructions. BriefOps works best when `prime` stays compact and full resume packs are generated only when needed.
