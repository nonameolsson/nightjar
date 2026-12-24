# Milestones

Every issue you create goes in a GitHub milestone. The milestones are phases, and they say what to work on next. **Stability comes first**: Nightjar should run reliably before it gains new features.

List them with `gh api 'repos/{owner}/{repo}/milestones?state=open' --jq '.[] | "\(.number) \(.title)"'`, and read each one's description before you choose. Set one when you create the issue with `-F milestone=<number>`, or later with `gh api -X PATCH repos/{owner}/{repo}/issues/<n> -F milestone=<number>`.

## Choosing one

Go down this list and take the first that fits:

1. **0 · Finish in flight**: the issue already has Tickets, a draft or a ready label. Don't put new work here.
2. **1 · Runs you can leave alone**: a bug, a crash, or a run that gets stuck, stranded or stale. Also a fix round that doesn't converge, or a run that doesn't say why it isn't building. This is the default for anything that makes Nightjar less stable.
3. **2 · Your part takes minutes**: something that costs the person time. That includes a hand-back that takes more than one action, a draft that hides what to decide, and a missing notification.
4. **3 · Rough issue to Feature**: spec quality before the Go, Refinement and routing.
5. **4 · Merge with less of you** and **5 · The factory improves itself**: later phases. A new feature goes here only when it clearly fits.
6. **Ongoing · nightjar ui polish**: a fix to a view or a design follow-up. **Ongoing · Codebase health**: deepening a module.
7. **Later · Team and sharing**: a new feature for people who use Nightjar together, such as seeing each other's work, or sharing settings, skills or run state. It isn't planned yet: revisit it once **1 · Runs you can leave alone** is done.
8. **Parked**: an idea that isn't planned yet, or a new feature that doesn't make Nightjar more stable now.

When you're unsure between a feature phase and Parked, choose Parked. Tell the person which milestone you chose and why, in one line.

A new issue also gets `needs-triage` (`triage-labels.md`).
