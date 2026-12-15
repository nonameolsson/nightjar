<!-- nightjar:begin -->
## Nightjar

[Nightjar](https://github.com/nonameolsson/nightjar) builds this repo's work with nobody at the keyboard: it reads Tickets from {{ tracker }} and has a Coding agent build each one. When you file work, file it so Nightjar can build it.

- File a Feature and its Tickets by writing a Feature file and running `{{ nightjar }} create --dry-run FILE`, then `{{ nightjar }} create FILE`; the `feature` skill (`/nightjar:feature`, or `nightjar-feature` where `{{ nightjar }} init --skills` copied it) does this from an agreed idea.
- Every Ticket has an `Acceptance criteria` heading with a checklist of `- [ ]` lines under it. A Ticket may name the Tickets that block it ({{ blocking }}), and may carry `**Model:**` and `**Effort:**` lines of its own.
- A small job may be a Lone issue instead: one item whose body is the spec and holds the same `Acceptance criteria` checklist.
- Never add Signals by hand. `{{ ready }}` and `{{ go }}` are Signals, shown as {{ marks }}: `{{ nightjar }} create` puts `{{ ready }}` on each Ticket it makes, and `{{ go }}` is the person's.
- Never give the Go yourself, and never assign a Feature to start its build: the person gives the Go, after reading the Feature.
{{ tracker note }}
Read [the Ticket contract](https://github.com/nonameolsson/nightjar/blob/main/docs/ticket-contract.md) for the full rules, and [Write a Feature](https://github.com/nonameolsson/nightjar/blob/main/docs/articles/write-a-feature.md) for the steps.
<!-- nightjar:end -->
