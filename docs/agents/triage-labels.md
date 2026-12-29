# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

`ready-for-agent` is also Nightjar's ready Signal (`src/signals.ts`), which belongs to a Ticket alone. Put it on a Ticket, a sub-issue of a Feature, only. A Lone issue or a Feature gets the Go (`factory-go`) instead. A `ready-for-agent` put there is not needed: the build takes it off when it takes the Go, so it never sits beside `ready-for-human` or `needs-info` (#1354).

When triage ends with a Lone issue ready to build, write its acceptance criteria into the issue's body, under an `### Acceptance criteria` heading with a checklist. The Agent Brief may stay as a comment, but that is not enough: the Ticket contract (`docs/ticket-contract.md`) reads criteria only from a heading in the body, so Nightjar hands the issue back when they are only in a comment.

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the "Label in our tracker" column to match whatever vocabulary you actually use.
