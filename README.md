# BriefOps

[![npm version](https://img.shields.io/npm/v/briefops?color=16866b)](https://www.npmjs.com/package/briefops)
[![CI](https://github.com/simony-816/briefops/actions/workflows/ci.yml/badge.svg)](https://github.com/simony-816/briefops/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-5865b5)](LICENSE)

**Keep your tools. Keep your context.**

BriefOps is an open-source CLI that helps you pick up where you left off in **Claude Code, Codex, Cursor, Antigravity** or any coding tool that accepts Markdown. Save decisions and next steps in your project. Bring the relevant ones into a fresh chat.

Keep using your editor and agent. BriefOps runs locally and needs no API key, server or agent orchestrator.

[Try a handoff](#start-here) · [Choose your tool](#choose-your-tool) · [CLI guide](docs/cli-guide.md) · [Upgrade from 2.x](#upgrading-from-2x)

## Start here

Use Node.js 20 or newer and npm. The one-sentence handoff requires BriefOps 3.1.0 or later.

```bash
npm install -g briefops@3
briefops --version
```

Suppose you fixed duplicate charges yesterday. Today you want a fresh chat to remember which identifier worked and why. Try this in Bash or Zsh. The example runs in a temporary directory.

```bash
(
  set -e
  demo=$(mktemp -d)
  cd "$demo"
  briefops setup
  briefops finish "Payment retries use the event ID because the timestamp can change."
  briefops prime
)
```

The next session can recover the outcome without a search query. Look for these lines in your terminal.

```text
# Private handoff
...
Last result (evidence only)
...
    "Payment retries use the event ID because the timestamp can change."
```

Review the excerpt before pasting it into a new chat. Try asking *“Which identifier should the refund test use, and why?”* BriefOps records only what you tell it. It does not read chat history.

## Use it in your project

In a project without a BriefOps workspace, run this once in the project root.

```bash
briefops setup
```

This creates `.briefops/`, selects a default profile and adds a Git ignore rule if needed. It leaves your editor instructions alone. Run `briefops setup --dry-run` first to preview changes. If you already use a custom profile, keep it and check `briefops worker list`.

**At the end of a session**, write one sentence. Your agent can draft it and let you confirm the wording. If a follow-up is already agreed, include it in the same command.

```bash
briefops finish "Payment retries use event IDs because timestamps can change." \
  --next-step "Add a replay test for refunds."
```

**When you return**, run `briefops prime`. A private handoff shows the result and the next action together. The newest entry replaces the current list of actions and risks, so repeat any that are still open. Earlier entries remain in `briefops log list`.

**When a decision should outlive the session**, add `--decision "..."` to the one-sentence command. Review the exact draft ID printed by the CLI before approving it. [How memory approval works](docs/memory-lifecycle.md)

## Choose your tool

The Markdown workflow above works on its own. For optional project instructions, choose **one** of these commands. Add `--dry-run` to see the proposed file and its content before writing.

| Tool | Command | File prepared by BriefOps |
| --- | --- | --- |
| Claude Code | `briefops setup --tool claude-code` | `CLAUDE.md` |
| Codex | `briefops setup --tool codex` | `AGENTS.md` |
| Cursor | `briefops setup --tool cursor` | `.cursor/rules/briefops.mdc` |
| Antigravity IDE | `briefops setup --tool antigravity` | `.agents/rules/briefops.md` with `trigger: manual` |

Setup keeps identical files and stops on conflicting guidance. If a team file already exists, use plain `briefops setup` and merge the parts you need from the preview yourself.

These commands prepare files. Check discovery in your editor before relying on them. For Antigravity IDE, try selecting the rule with `@`. Use reviewed Markdown in the Antigravity CLI. See [setup and verification](docs/integrations/harnesses.md) for details.

The new instructions use `shared-only` by default. For a private handoff, review `briefops prime` in your terminal and paste only what you choose.

## What stays local

BriefOps stores logs and memory as files in `.briefops/`. It makes no model calls. Pasting text into a chat sends it to that tool. Check the content first.

- **Local use.** The default `prime` output can contain private decisions, risks and follow-ups. A sentence alone creates no durable memory or review queue. The detailed `finish --task ... --result ...` form still saves explicit memory fields locally by default. Use `--memory-review` with that form to keep them pending.
- **Sharing.** Run `briefops prime --export-policy shared-only` to omit private history and local next steps. Only memory marked both shared and exportable is eligible. Review any task text and identifiers you supplied.
- **Before committing.** Run `briefops doctor --privacy` and check your Git changes. An ignore rule cannot protect files already tracked by Git. See the [privacy model](docs/privacy-model.md).

## Upgrading from 2.x

Existing workspaces keep their files and schema. If your automation calls `briefops harness route`, select a workflow with `--type` from `briefops harness matrix`. Task text alone returns `needs-intent`. See the [migration guide](docs/compatibility.md) and [release notes](CHANGELOG.md).

## Documentation

- [Quickstart](docs/quickstart.md) · [5-minute Codex walkthrough](docs/cli-guide.md#5-minute-codex-quickstart) · [Command reference](docs/cli-guide.md#command-reference) · [Troubleshooting](docs/cli-guide.md#troubleshooting)
- [Handoff comparison and limits](docs/evals/handoff-3-1.md) · [How it works](docs/concept.md) · [Use cases](docs/use-cases.md) · [Repository workflows](docs/repository-maintenance-workflows.md) · [Memory lifecycle](docs/memory-lifecycle.md)
- [File formats](docs/file-format.md) · [Token estimates](docs/token-budget.md) · [Workflow routing](docs/master-harness.md) · [Roadmap](docs/roadmap.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
