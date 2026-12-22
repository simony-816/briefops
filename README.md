# BriefOps

[![npm version](https://img.shields.io/npm/v/briefops?color=16866b)](https://www.npmjs.com/package/briefops)
[![CI](https://github.com/simony-816/briefops/actions/workflows/ci.yml/badge.svg)](https://github.com/simony-816/briefops/actions/workflows/ci.yml)
[![MIT license](https://img.shields.io/badge/license-MIT-5865b5)](LICENSE)

**Keep your tools. Keep your context.**

BriefOps is an open-source CLI that helps you pick up where you left off in **Claude Code, Codex, Cursor, Antigravity** or any coding tool that accepts Markdown. Save decisions and next steps in your project. Bring the relevant ones into a fresh chat.

Keep using your editor and agent. BriefOps runs locally and needs no API key, server or agent orchestrator.

[Try a handoff](#start-here) · [Choose your tool](#choose-your-tool) · [CLI guide](docs/cli-guide.md) · [Upgrade from 2.x](#upgrading-from-2x)

## Start here

Use Node.js 20 or newer and npm. The examples use BriefOps 3.1.0. If your version is 3.0.0, use `briefops bootstrap --quick --no-codex --no-plugin` in place of `briefops setup` and follow the Markdown path.

```bash
npm install -g briefops@3
briefops --version
```

Suppose you fixed duplicate charges yesterday. Today, a fresh chat needs to know why you chose event IDs over timestamps and which test is still missing. Try the handoff in Bash or Zsh. The example uses a temporary directory and leaves your project alone.

```bash
(
  set -e
  demo=$(mktemp -d)
  cd "$demo"
  briefops setup

  briefops finish --task "Handle duplicate payment webhooks" \
    --result "Replaying a payment now creates one charge." \
    --lesson "A retry can arrive with a different timestamp." \
    --decision "Deduplicate payment webhooks by event ID." \
    --open-risk "Refunds may still be processed twice." \
    --next-step "Add a replay test for refunds."

  briefops prime --task "Test refund webhooks"
)
```

Look for these lines in the Markdown output. The new task mentions neither the event ID nor the timestamp.

```text
- Add a replay test for refunds.
...
- [decision] Deduplicate payment webhooks by event ID. (project: local)
...
- [lesson] A retry can arrive with a different timestamp. (project: local)
```

Review the output and paste the relevant lines into a fresh chat. Try asking *“Which identifier should the refund test use, and why?”* BriefOps only knows what you record. It does not read your chat history.

## Use it in your project

In a project without a BriefOps workspace, run this once in the project root.

```bash
briefops setup
```

This creates `.briefops/`, selects a default profile and adds a Git ignore rule if needed. It leaves your editor instructions alone. Run `briefops setup --dry-run` first to preview changes. If you already use a custom profile, keep it and check `briefops worker list`.

1. **Before closing a session**, run `briefops finish` with your own `--task` and `--result`. Add a `--decision` or `--lesson` worth keeping. Include any remaining risks and next steps in the latest entry.
2. **In the next session**, run `briefops prime --task "Describe your next task"` from the same directory. Review the Markdown before sharing it with your agent. When you leave out the next step, a local brief can show the last result instead.
3. **For a longer handoff**, run `briefops continue --worker default --task "Review the refund tests" --pack` with your own task. It saves a Markdown file you can inspect and attach.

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

- **Local use.** The default `prime` output can contain private decisions, risks and follow-ups. Explicit lessons and decisions normally enter local memory immediately. Use `finish --memory-review` to review them first.
- **Sharing.** Run `briefops prime --export-policy shared-only` to omit private history and local next steps. Only memory marked both shared and exportable is eligible. Review any task text and identifiers you supplied.
- **Before committing.** Run `briefops doctor --privacy` and check your Git changes. An ignore rule cannot protect files already tracked by Git. See the [privacy model](docs/privacy-model.md).

## Upgrading from 2.x

Existing workspaces keep their files and schema. If your automation calls `briefops harness route`, select a workflow with `--type` from `briefops harness matrix`. Task text alone returns `needs-intent`. See the [migration guide](docs/compatibility.md) and [release notes](CHANGELOG.md).

## Documentation

- [Quickstart](docs/quickstart.md) · [5-minute Codex walkthrough](docs/cli-guide.md#5-minute-codex-quickstart) · [Command reference](docs/cli-guide.md#command-reference) · [Troubleshooting](docs/cli-guide.md#troubleshooting)
- [How it works](docs/concept.md) · [Use cases](docs/use-cases.md) · [Repository workflows](docs/repository-maintenance-workflows.md) · [Memory lifecycle](docs/memory-lifecycle.md)
- [File formats](docs/file-format.md) · [Token estimates](docs/token-budget.md) · [Workflow routing](docs/master-harness.md) · [Roadmap](docs/roadmap.md)
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [MIT license](LICENSE)
