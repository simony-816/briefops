# Persistent Worker

A BriefOps worker is not roleplay. It is a durable bundle of:

- default project
- default skills
- style constraints
- recent work history
- active lessons
- known failure patterns
- judgment rules

Use `briefops worker refresh-summary <worker>` to compile this into `.briefops/workers/summaries/<worker>.summary.md`.

`briefops worker summary <worker>` shows the saved report when available. Refresh it after a change. Without a saved report it shows the worker's recent history.

New briefs use current history even when a saved report exists. A worker with no logs starts with an empty history, including when another worker shares its skills. Only the newest matching record supplies open risks and next steps. Approved project memory can still be selected across workers.
