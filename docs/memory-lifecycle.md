# Memory Lifecycle

BriefOps separates immediate work continuity from durable memory.

Work logs are written first. They can feed the next local handoff or resume immediately, so a fresh AI coding thread can continue from recent results, lessons, decisions, risks, incidents, and next steps without waiting for a review step.

Durable memory is the curated directory-local layer. It is used for reusable lessons, decisions, facts, incidents, and constraints that should survive beyond the immediate handoff.

Default flow for explicit durable fields:

```text
finish -> work log -> memory proposal audit file -> local memory
```

Review-mode flow:

```text
finish --memory-review -> work log -> pending memory proposal -> apply/reject locally
```

Commands:

```bash
briefops memory propose-from-log latest
briefops memory proposal-list
briefops memory proposal-show <proposal-id>
briefops memory proposal-apply <proposal-id>
briefops memory proposal-reject <proposal-id>
```

Use `--lesson`, `--decision`, `--incident` and `--open-risk` for explicit entries. A result, next step or prefixed note can also suggest an unverified entry. Inferred entries stay pending unless explicitly applied. Use `--memory-review` to review all candidates or `--no-memory-proposal` to record only the work log.

Proposal generation and application are local file-backed operations protected by workspace locks. BriefOps asks for explicit direction before skill patches or sharing private memory outside the local workspace.
