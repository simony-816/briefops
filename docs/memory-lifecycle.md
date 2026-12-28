# Memory Lifecycle

BriefOps separates immediate work continuity from durable memory.

Work logs are written first. They can feed the next local handoff or resume immediately, so a fresh AI coding thread can continue from recent results, lessons, decisions, risks, incidents, and next steps without waiting for a review step.

Durable memory is the curated directory-local layer. It is used for reusable lessons, decisions, facts, incidents, and constraints that should survive beyond the immediate handoff.

## One-sentence handoffs in 3.1

```bash
briefops finish "The event ID stays the same across retries." --decision "Deduplicate by event ID."
```

A sentence alone creates a private log. A next step stays in that log. Neither creates a review queue, even if the text mentions a bug or an error. Adding a lesson, decision, incident or risk creates a pending proposal with only the supplied fields. An open risk also appears immediately in local handoff context as an unresolved risk.

Inspect the ID from the local receipt. Approve only the entries you recognize. If you disagree, reject the proposal. Avoid using `latest` to approve when several sessions can write.

```bash
briefops memory proposal-show <proposal-id>
briefops approve memory <proposal-id>
```

Approval creates private, non-exportable local memory. Rejecting a draft leaves the original log intact. The local result can still include any text you supplied in the summary. Use `--no-memory-proposal` to skip creating a draft. If you chose shared output, find pending IDs locally with `briefops memory proposal-list --status proposed`.

## Detailed work logs

The `finish --task ... --result ...` form keeps the original default for explicitly supplied memory fields.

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

## When a risk becomes an incident

An open risk can create a private incident item. The latest log for that worker and project determines whether the risk is still open. An old risk alone does not make a lasting failure pattern.

If you later record the same text with `--incident`, the receipt may show `0 created, 1 skipped`. BriefOps keeps the original memory ID. Once the explicit incident is applied, the matching worker can recall it without reopening the risk. This requires the original log and a verified, applied proposal for the incident in the same project and skill. A pending or rejected proposal cannot restore it.
