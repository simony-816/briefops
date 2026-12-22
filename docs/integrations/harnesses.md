# Using BriefOps with your coding tool

The simplest setup is the same for every editor. Run `briefops` in the terminal, read the output and paste the parts you want into the next conversation. You can start with the [webhook example](../../README.md#start-here). You only need one coding tool.

## Choose what to install

In a directory without a BriefOps workspace, choose **one** setup command.

| Command | What changes |
| --- | --- |
| `briefops setup` (3.1) or `briefops bootstrap --quick --no-codex --no-plugin` (3.0) | Creates the local profile and workspace and adds an ignore rule if needed. Leaves the editor's instructions alone. |
| `briefops bootstrap --quick` | Also prepares the Codex plugin bundle and, when `AGENTS.md` is absent, Codex guidance and prompt files. Preserves an existing `AGENTS.md` by default. |

The starter profile uses project `local`, worker `default` and skill `general`. If you have a different profile, run `briefops worker list` and substitute your worker name below. Repeating quick setup with the same active profile skips integration installation. Use the individual commands below to add guidance later.

## A handoff without instruction files

When finishing a change, save the outcome and any outstanding work. When opening the next chat, run `prime` in that same directory.

```bash
briefops finish "Payment retries use the event ID because a retry can have a new timestamp." \
  --next-step "Test refund retries."
briefops prime
```

BriefOps 3.1 saves a private outcome and the agreed next action. With the optional instructions, ask your agent to draft a sentence and confirm the wording before it records work. The agent should use shared-only output, which omits the local entry. Review the private summary in your terminal and select the lines to pass on. The CLI does not monitor chats, install background hooks or call a model. For a longer handoff, see [portable resume packs](../cli-guide.md#portable-resume-pack).

## Optional setup in 3.1

Start with `briefops setup --tool NAME --dry-run`, substituting one of the choices below. Inspect the path and proposed text. Run again without `--dry-run` to write it. You can do this during initial setup or later on an existing starter profile.

| NAME | Destination | Check in a new conversation |
| --- | --- | --- |
| `claude-code` | `CLAUDE.md` | Check project instructions, then request a BriefOps handoff. |
| `codex` | `AGENTS.md` | Request a BriefOps handoff. This option uses Codex output and leaves plugins alone. |
| `cursor` | `.cursor/rules/briefops.mdc` | Check the optional project rule. It sets `alwaysApply: false`. |
| `antigravity` | `.agents/rules/briefops.md` | Select the manual rule in the IDE using `@`. |

The command checks the selected destination, skips identical content and refuses conflicting files and symlinks. The Cursor option also checks for existing full BriefOps exports. If the preview reports a conflict, keep the original file. Run plain `briefops setup` and merge selected lines from the preview yourself. Removing a generated instruction file leaves the local history intact. If you edited it, retain your own changes.

The lightweight instructions ask the agent to use a shared brief only when requested. If the CLI is unavailable, they offer a reviewed excerpt. They do not install hooks or capture chats. For a private handoff, choose the excerpts yourself. Generated files have been checked with the CLI. Verify discovery and behavior in your own editor version.

## Full 3.0 instruction exports

The full exports below retain the original 3.0 behavior, including the missing-CLI check. Use these as alternatives to the lighter setup files. The previews write nothing. To create a file, remove `--stdout` from **one** export after review. For a team file that already exists, merge the parts you want by hand. The default export refuses an existing destination. Avoid `--force` on team instructions.

- The files describe commands. They contain no saved log or memory contents. Review worker names, project names and any placeholders before use.
- The instructions use `shared-only` by default, so the generated workflow omits local decisions and next steps. To see those locally, run `prime` in your terminal and review the result before pasting. Task text and explicit identifiers can still appear in shared output.
- Generated instructions can tell an agent to stop if the CLI is missing. Check that teammates have the CLI before committing them. Keep `.briefops/` out of Git.

## Claude Code

Keep your project conventions in `CLAUDE.md`. Preview the instructions and pick the sections relevant to your workflow.

```bash
briefops export claude-md --worker default --stdout
```

For a full task brief, use `briefops brief generate --worker default --task "Review refund handling" --adapter claude-code`. For a short handoff, use `prime --format markdown`.

## Codex App and Codex CLI

```bash
briefops prime --task "Review refund handling" --format codex
briefops export agents-md --worker default --stdout
```

For a workspace initialized without Codex, `briefops codex install` prepares guidance and prompts. Check for an existing `AGENTS.md` before using this command. To prepare the optional plugin separately, run `briefops codex plugin install`. It writes a bundle to `.briefops/codex/plugin/briefops/`. Loading that bundle into Codex is a separate step. The command leaves global Codex folders alone. See the [plugin guide](../../plugins/briefops-codex/README.md).

## Cursor

Preview the four project rules for starting, finishing, reviewing memory and continuing work. Review their activation settings before installing them under `.cursor/rules/`.

```bash
briefops export cursor-rules --worker default --stdout
```

## Google Antigravity

For a single workspace rule without initializing a project, use this standalone export in 3.1.

```bash
briefops export antigravity-rules --stdout
briefops export antigravity-rules --dry-run
briefops export antigravity-rules
```

The first command prints the exact rule. The second previews its path and the third writes it. A BriefOps workspace is required to fetch context. The file matches `setup --tool antigravity`. Existing `export all` still writes only the original six files.

Open the project root in the IDE, check the rule list, and use an explicit `@` mention to request the rule. Also try an unrelated chat to check it stays inactive. Review existing `AGENTS.md` and `GEMINI.md` for instructions that may already apply. See [Google's rule discovery and activation guide](https://antigravity.google/docs/rules/). The Antigravity CLI does not support manual rule mentions. Use the [Markdown handoff](#a-handoff-without-instruction-files) there or with BriefOps 3.0.

## Other agents and harnesses

Keep orchestration in the tool you already use, including LazyCodex or OmO. The calling tool can capture `briefops prime --format json --mode plan` and use `finish` after meaningful work. Inspect the status before consuming the result. A saved task does not grant permission to act.

For shared artifacts, see [sharing controls](../privacy-model.md). For diagnostics, see the [CLI guide](../cli-guide.md#inspect-doctor-and-evals).
