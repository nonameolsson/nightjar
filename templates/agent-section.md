<!-- nightjar:begin -->
## Nightjar

[Nightjar](https://github.com/nonameolsson/nightjar) builds this repo's work with nobody at the keyboard: it reads Tickets from {{ tracker }} and has a Coding agent build each one. When you file work, file it so Nightjar can build it.

- File a Feature and its Tickets by writing a Feature file and running `{{ nightjar }} create --dry-run FILE`, then `{{ nightjar }} create FILE`; the `feature` skill (`/nightjar:feature`, or `nightjar-feature` where `{{ nightjar }} init --skills` copied it) does this from an agreed idea.
- Every Ticket has an `Acceptance criteria` heading with a checklist of `- [ ]` lines under it. A Ticket may name the Tickets that block it ({{ blocking }}), and may carry `**Model:**` and `**Effort:**` lines of its own.
- A small job may be a Lone issue instead: one item whose body is the spec and holds the same `Acceptance criteria` checklist.
- A sub-issue (on Azure DevOps, a child work item) is its Feature's Ticket and builds only with that Feature's Go, never on its own: link work meant to build on its own with a blocking link ({{ blocking }}) or a mention instead.
- Never add Signals by hand. `{{ ready }}` and `{{ go }}` are Signals, shown as {{ marks }}: `{{ nightjar }} create` puts `{{ ready }}` on each Ticket it makes, and `{{ go }}` is the person's.
- Never give the Go yourself, and never assign a Feature to start its build: the person gives the Go, after reading the Feature.
- A Feature that builds on work not yet merged names that work's Ticket as a blocker. Before the person gives it the Go, read it again against the base branch: every path, key and rule it names must still exist.
- On a draft pull request Nightjar opened, don't post plain reply comments in an open thread or the conversation: a comment without Nightjar's "Built by Nightjar" footer counts as Feedback and starts a round. A comment in a Review thread that is resolved does not count. Settle a Review's item by replying with its Choice letter, or resolve the thread.
- Before the person gives a draft's Feature the Go again, check its pull request: checks green on the head commit, no merge conflict, and every item for a person answered. A pull request with a conflict runs no checks: merge the base branch in first.
{{ tracker note }}
Read [the Ticket contract](https://github.com/nonameolsson/nightjar/blob/main/docs/ticket-contract.md) for the full rules, and [Write a Feature](https://github.com/nonameolsson/nightjar/blob/main/docs/articles/write-a-feature.md) for the steps.
<!-- nightjar:end -->
