# A Sweep is one Feature per repo

The same change often has to land in many repos. Making one Feature build in all of them would break what a Feature is: the first run to start takes the Go off, so the others never see it; a Ticket's needs info would be true in one repo and false in another, which one mark cannot say (docs/adr/0002); and the one Status note (docs/adr/0012) and the one draft pull request would have to hold every repo at once.

So a change for many repos is a **Sweep**: a tracker item holding the spec and the list of repos. When the person asks, Nightjar makes one Feature under it per repo, each with one `**Repo:**` line and its own copies of the Tickets. From then on each is an ordinary Feature: its own Go, Signals, Status note, Builds and draft pull request. A Feature builds in exactly one repo.

## Considered Options

- **One Feature with many `**Repo:**` lines, its Signals and Status note kept per repo.** Rejected: it needs Signals with a repo in them and a Status note several runs edit at once, and it gives the person no single place to see or answer one repo's trouble.
- **The person writes each repo's Feature by hand.** Rejected: fifty copies of one spec drift apart, and nothing ties them together for the grid.

## Consequences

A Sweep makes many tracker items: one Feature per repo and its copies of the Tickets. `nightjar sweep <id>` only adds the Features of repos that lack one, and gives them the Go only with `--go`, in the person's name; the Fleet never gives a Sweep its first Go. A change to the Sweep's spec after its Features exist does not reach them: the person edits each Feature, or deletes them and runs the command again. A Feature counts as a repo's own while it stands under the Sweep, open or closed, so a repo whose Feature is done is never made again. A repo taken off the `**Repos:**` line keeps its Feature, which the grid marks as no longer in the Sweep.
