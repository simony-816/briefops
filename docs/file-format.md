# BriefOps File Format Contract

BriefOps 3 keeps the workspace schema at `1.0.0`. Logs, local memory and profile files remain under `.briefops/`. Existing entries need no migration.

## Workspace

- `.briefops/config.yaml`
  - `version`: workspace schema version. New workspaces use `1.0.0`.
  - `created_at`: ISO datetime.
  - `defaults.project`: optional default project name.
  - `defaults.worker`: optional default worker name.
  - `token_budgets.prime`: default prime budget.
  - `token_budgets.resume`: default resume/pack budget.
  - `memory_categories`: supported memory categories.

## Source Files

Projects, skills and workers accept an optional Unicode `display_name` for local display. Keep using the canonical `name` for lookups and cross-references.

- `.briefops/projects/<name>.project.md`
  - Markdown with YAML frontmatter.
  - Stable frontmatter: `name`, `description`, `max_tokens`, `tags`.
  - Body is local project context. Shared-only exports omit it.

- `.briefops/skills/<name>.skill.md`
  - Markdown with YAML frontmatter.
  - Stable frontmatter: `name`, `version`, `description`, `max_tokens`, `tags`.
  - Skill patches append checklist items and changelog entries only after approval.

- `.briefops/workers/<name>.worker.yaml`
  - Stable fields: `name`, `description`, `project`, `default_skills`, `style`, `max_tokens`, `status`.

## Memory And Logs

- `.briefops/memory/<category>.yaml`
  - Shape: `items: MemoryItem[]`.
  - Stable item fields: `id`, `type`, `status`, `project`, `skill`, `content`, `source`, `created_at`, `tags`, `visibility`, `exportable`, `evidence`.
  - `evidence` is an optional array of path anchors with stable fields: `path`, `start_line`, `end_line`, `sha256`, `note`.
  - Additional fields include `confidence`, `last_verified_at` and `supersedes`.
  - Supported statuses: `active`, `stale`, `deprecated`, `superseded`, `archived`.
  - Supported visibility values: `private`, `shared`, `public`.

- `.briefops/logs/*.yaml`
  - Stable fields: `id`, `created_at`, `project`, `skill`, `worker`, `task`, `result`, `lessons`, `open_risks`, `next_steps`, `decisions`, `incidents`, `files_changed`, `commands_run`, `notes`.
  - One-sentence entries in 3.1 add the optional field `capture: summary`. The stable task label is `Work update` and the sentence is the result. Older readers can ignore the optional field.
  - Logs are private local history. Shared-only exports omit raw logs.

## Review Queues

- `.briefops/memory-proposals/*.memory-proposal.yaml`
  - Stable fields: `id`, `created_at`, `from_log`, `status`, `project`, `skill`, `worker`, `items`, `applied_at`, `rejected_at`.
  - Legacy `proposals` arrays remain readable and are normalized to `items`.
  - Proposal entries include `category`, `rationale` and `origin`. Inferred suggestions start with `confidence: unverified`.
  - Proposal entries may carry `evidence` anchors copied from changed-file paths in the source work log.

- `.briefops/patches/*.patch.yaml`
  - Stable fields: `id`, `created_at`, `skill`, `from_log`, `status`, `target_section`, `lessons`, `additions`, `applied_at`, `rejected_at`.

## Generated Artifacts

- `.briefops/handoffs/*.md`
- `.briefops/codex/prompts/*.md`
- `.briefops/briefs/*.md`

Keep durable facts in source files, memory, logs, proposals and patches. Generated artifacts can be rebuilt. Local `prime` output may show `lastResult` when `next_steps` is empty or when the latest entry is a one-sentence handoff. The result comes from the latest matching log and leaves stored records unchanged.

## Harness Router Files

- `AGENTS.md`
- `CLAUDE.md`
- `.cursor/rules/briefops-*.mdc`

`briefops export` generates router files. They contain command routing and safety boundaries only. They must not copy raw memory, logs, worker summaries, handoffs, incidents, or private decisions.
