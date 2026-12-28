# What the one-sentence handoff changes

A fresh session needs the outcome of the last task. Often it needs one next step. Neither requires a permanent memory entry. BriefOps 3.1 lets a user save the outcome immediately, review optional memory drafts separately and decide what a second tool can see.

## Input cost

A local comparison used independent temporary projects with identical outcome text on 3.0.0 and the 3.1.0 candidate. Each version saved the outcome, started a fresh CLI process and retrieved the exact result in a private JSON brief. Shared-only JSON omitted it. The failure-language example created a review item in 3.0 and none in the 3.1 summary flow.

| Example | 3.0 detailed command | 3.1 one-sentence command |
| --- | ---: | ---: |
| Payment retries in English | 103 | 69 |
| Partial refund in Korean | 75 | 48 |
| Cache failure in English | 118 | 81 |
| Total characters | 296 | 198 |
| Payment retries again with the short title `Update`, excluded from the total | 92 | 69 |

The measure counts Unicode code points in POSIX commands rendered by Python `shlex.join`, including the command name, spaces and quotes. 3.0 received `--task TITLE --result RESULT`. The shorter form saves a generic task label, giving up the separate title. The difference depends on the chosen titles. People who need a searchable title can still use the detailed form.

## Does another session understand it?

Three fresh AI sessions each answered three Korean questions without tool access or prior project context. Each question asked for the decision, its reason and the next check. We rotated the conditions across questions so each topic appeared once in every condition. We checked whether the answer contained all three facts.

| Supplied context | Complete answers | Combined characters supplied |
| --- | ---: | ---: |
| No prior note | 0/3 | 0 |
| A short note with the same facts | 3/3 | 210 |
| Private `prime` output after a summary with `--next-step` | 3/3 | 765 |

The cases concerned a retry identifier, a connection refresh interval and a file encoding. The longer CLI output included privacy and permission guidance. In all three no-note cases the recipient asked for missing information instead of guessing. Neither supplied format had an accuracy advantage. The practical reason to try BriefOps is to retrieve the latest scoped record and keep private history out of a shared handoff. A short note may be enough for a single exchange.

## What remains unmeasured

This is a small synthetic reading check. The questions and scoring criteria came from the project. It gives no estimate of time saved, model tokens, adoption, or task completion in a real editor. It does not compare native memory products.

For a real trial, alternate the existing workflow and BriefOps on comparable tasks. Before each handoff, write down the expected decision, reason, next action and excluded details separately. Record the time spent saving, how often a person had to explain context again, incorrect actions and any private information exposed. Score the first response before offering corrections. Include abandoned handoffs and missing entries in the [utility log](briefops-utility-log.md). Report actual usage counters separately if available. Keep notes local.
