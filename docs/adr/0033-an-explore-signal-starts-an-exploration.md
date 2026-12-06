# An explore Signal starts an Exploration

Nightjar only builds. A bug with no known cause, and so no Tickets to write, gets nothing from it until a person has dug into it by hand. A person wants to hand such an issue to the factory and read back what it found.

So there is a sixth Signal, **explore**, `factory-explore` by default and renamable in `signals` in `factory.json`. Like the other five (ADR 0002) it is a label or tag, never a tracker state, and it may not take a triage role (`needs-triage`, `wontfix`). Unlike the Go and ready, it may not share a name with another Signal, since one mark that both built and explored an issue would be ambiguous.

It goes on any open issue, a Feature or not, and starts an **Exploration**: one sandboxed Session that investigates the issue and posts its findings as one comment. Nothing is committed and no pull request opens.

The claim is the Go's. An Exploration runs only when the issue is assigned to the machine's person and carries the explore Signal. Without the assignment every person's `--watch` would race for the same issue.

What this ADR settles is the Signal and its claim. How an Exploration runs, its limits, the answer it posts and how Trackers find explorations are specced in #180 and built in its later Tickets.
