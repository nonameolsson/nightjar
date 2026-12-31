# A conflicting draft gets its Conflict fix at its turn

With several pull requests open, each merge gives the others new conflicts. Under ADR 0011 the pass resolved every draft that conflicts, oldest first. A draft was then fixed, conflicted again after the next merge, and was fixed again before the person got to it, and each fix is a Session that costs tokens. So the pass now takes one draft at a time, the one whose turn it is by the Merge order.

- **The Merge order comes from test merges.** Nightjar merges each pull request in line into the base's tip, and each two with each other, with `git merge-tree`. That starts no Session and changes no branch. Clean ones that clash with nothing come first, then the other clean ones, then the conflicting ones, each time the one that clashes with the fewest left.
- **In line** is every open pull request on one of Nightjar's branches whose Feature is open, assigned to the person and carries no Signal. One that a person published or commented on is in line too, as it will be merged all the same. A Feature handed back, being built or given the Go is not.
- **While any pull request in line is clean, no Conflict fix starts.** It can be merged now, and its merge may change what the others conflict with.
- **When none is clean, the first in the Merge order that the pass may take gets the fix.** What the pass may take is as before: the Code host says it conflicts, no person engaged, not handed over, and not tried at that head commit in this run. One it may not take is passed over, and blocks nothing behind it.
- **One Conflict fix runs in a repo at a time**, however many Slots the run has. A run over many repos may fix one draft in each, as each repo has its own Merge order.
- **When git cannot answer** (older than 2.38, a fetch that fails), the run says why once and goes by the Code host's word: the same rule, with the lowest number first.
- **The order costs nothing until it is needed.** With no draft the pass would take, a look runs no test merge and reads nothing more than before.

The run says once which pull request a waiting draft waits for, and `nightjar doctor` lists the same. Nightjar still merges none of them.

This amends ADR 0011, where every conflicting draft was fixed as it was found. The rest of it stands: how a Conflict fix works, its limits, and that it stops once a person engages. ADR 0004, ADR 0007 and ADR 0034 stand too.

ADR 1601 amends which drafts get a fix: one that was handed back gets its Conflict fix too, after those in line, and keeps its hand-back.

## Considered Options

- **Fix every conflicting draft, as before.** Rejected: with several drafts open most fixes are undone by the next merge, and the person pays for each.
- **Fix every draft that clashes with nothing clean.** Rejected: it starts more fixes sooner, but two drafts fixed side by side often conflict with each other once one of them merges. It also depends on a clash found before the fix, whose own result changes what the draft clashes with.
- **A setting for it.** Rejected: a person who turned `conflicts` on wants drafts they can merge, not a choice between two orders. A repo that asks for the old way can bring a reason.

## Consequences

- After a merge, the next draft may need its Conflict fix before it can be merged, so the person sometimes waits for one fix between two merges. That is the price of not fixing a draft twice.
- A clean pull request nobody merges holds back every Conflict fix in its repo. The run names it, and closing it, or handing its Feature a Signal, takes it out of line.
- A clash git does not see, such as two changes that merge cleanly and fail the check together, is left to the check and the Pull checks.
