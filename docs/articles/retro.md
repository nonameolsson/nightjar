# Learn from failures: `nightjar retro`

Sometimes you want an answer before you spend: why do Sessions keep failing the same way? A **Retro** reads the Sessions of the last 30 days that failed or [handed their work back](learn/the-cause.md) to a person, the issues [the Review](learn/the-review.md) raised, the questions the Preflight asked, and the **Corrections**, what a person changed on Nightjar's pull requests before merging them.

It proposes changes to the repo's own guidance so later Sessions fail less: `CODING_STANDARDS.md`, `CLAUDE.md` or `AGENTS.md`, a skill, a lint rule or check, or `factory.json`.

```bash
nightjar retro            # writes .factory/plans/retro-<date>.md for you to read
nightjar retro --create   # also makes that Feature on the Tracker, with no Signal
```

## What it reads

It runs the same checks a build does. Then it hands one read-only session the evidence below, and tells it how many of each it left out:

- **Failed sessions.** From `.factory/runs.jsonl`, a session that failed, asked questions, gave up or reported itself blocked (a pause and a person's stop do not count). The latest 20, each with the end of its transcript from `.factory/logs/`.
- **Review issues.** From every Logbook in `.factory/logbook/`, the newest 100 of the 30 days, one line each: its Feature, axis, who the Review said fixes it, file and line, problem, and how it ended. It ended as *fixed* (the next Review of its build no longer raised it), *declined* by a Review round with its reason, *still there* at the build's last Review, or *left to a person*.
- **Preflights.** The latest 20 that asked questions or said out of reach, with their questions or reason from the Logbook in place of a transcript.
- **Corrections.** The newest 10 (below).

The session runs with the review's tools and settings: no Edit, no Write, and only git's read commands. It may read the repo and every transcript, and it answers with a Feature file that groups its proposals by category, the most severe first:

- **navigation**: the agent could not find something;
- **automated checks**: a check would have caught it;
- **coding standards**: a standard it broke;
- **guidance size**: a CLAUDE.md too long to follow;
- **tool economy**: a command it lacked;
- **no-ops**: a session that did nothing;
- **information access**: something it could not read;
- **Ticket gaps**: what the Feature or its Tickets lacked, such as a criterion for what went wrong or a decision left open.

It prefers a lint rule or check to another sentence in CLAUDE.md, and never proposes loosening what a session may do. It groups the Review's issues itself: one raised on several Features and fixed each time calls for a lint rule, a type or a spec; one Review rounds keep declining calls for a change to the standard itself; a Spec issue usually points at a Ticket gap, a Standards issue at the repo's guidance.

### Corrections

A **Correction** is a pull request Nightjar opened that merged in the 30 days, whenever it was opened, with a commit of a person's on it (one with no `Factory-` trailer) or Feedback a Feedback round answered. A draft a person rewrote by hand counts as a success, yet what they changed is the clearest sign of what the build got wrong.

- **Before the session**, outside the sandbox, Nightjar asks the Code host again which of its pull requests merged and what their commits are (as the Measures do, into `.factory/measures.json`, but now rather than within the hour), and, when there is a Correction, fetches the base branch from origin. A fetch that fails is said, and the Retro goes on with the checkout as it is.
- **For each Correction** the session gets its pull request and Feature, when it merged, the newest commit the Feature's Logbook records before the merge (Nightjar's last: a Ticket's, a Review round's, a Feedback round's, a Pull-check fix's or a Conflict fix's), the person's commit messages, and the text of each Feedback a round answered, as the Logbook keeps it.
- **The diffs** it reads itself with git, from Nightjar's last commit to the merge on the base, which works after a squash merge too.
- **Left out**: a reply that picks one of a Review's Choices is a decision, not a Correction. Feedback answered before the Logbook kept its text is named by its id and counted. A Code host that cannot say which pull requests merged gives no Corrections, and the session is told why.

Nightjar also counts, with no model, how the Tool calls of every session in the 30 days failed, those that ended well as well as the failed ones, listed or not. From each session's transcript it takes every Tool call that failed, with its **Failure class** and whether it was **Recovered**, as a session's page shows them ([The timeline and the pane](logbook.md#the-timeline-and-the-pane) gives the classes and the rule). The session is given, for each class, how many failed Tool calls there were, how many were recovered and how many were not, and the three sessions that hold the most of it (a listed session by its ref, any other by its session id), so a Retro can start from "the sandbox refused 14 of 20 failed sessions, all recovered" and propose a line in `CLAUDE.md` or a change to `allowedCommands`. A recovered failure counts too: a session that keeps running into the sandbox and works round it wastes its budget even when it ends well. A session with no transcript on this machine is left out of the counts, and the prompt says how many. The list's cap of 20 and the 30 days do not change: the cap holds what the session is given to read, and the counts are Nightjar's own.
Each piece of evidence is listed under a ref, `F1` the oldest failed session, `R1` the newest Review issue, `P1` the oldest Preflight answer and `C1` the newest Correction, and the Retro labels every ref with one of those categories, or `none` for a one-off or a fault of the machine. A Ticket gap only Nightjar could close, in its `/nightjar:feature` skill or `docs/ticket-contract.md`, goes in a **For Nightjar** text, never a Ticket: Nightjar adds it to the Feature file's body under a `## For Nightjar` heading, for you to take to Nightjar.

## What it writes

Nightjar checks the file as [`nightjar create`](reference/cli.md#nightjar-create) would and writes it to `.factory/plans/retro-<date>.md` (`-2`, `-3` for a later Retro on the same day, so an edited file is never written over). Each of its Tickets has `**Model:**` and `**Effort:**` lines, and its body a `**Workflow:**` line when one of `factory.json`'s Workflows fits ([the Ticket contract](../ticket-contract.md)). A file out of shape is still written, with each fault named, and the command exits 1. With `--create`, Nightjar makes the Feature through the Tracker as [`nightjar create`](reference/cli.md#nightjar-create) does: the Feature carries no Signal until you assign it and give it the Go.

Whether it proposes a change or not, the Retro records what it found in `.factory/retros/retro-<date>.json`, of the same name as its Feature file: when it ran, the 30 days it read, its summary, each piece of evidence (its ref, where it came from, its full id, such as the session id of a failure or, for a Review issue or a Preflight answer, its Logbook entry as `<feature>@<time>/<kind>`, and for a Correction its pull request's url, with its Feature, its time (a Correction's merge) and its category), each proposal with its title, category, severity and the refs it rests on, and the For Nightjar text.

Nightjar, not the Session, ends the Feature file's body with a hidden marker, `<!-- nightjar:retro=retro-<date> -->`, which names the record. When a Feature is made from a file with the marker, by `retro --create` or by `nightjar create .factory/plans/retro-<date>.md` later, Nightjar writes the new Feature's id into that record as `feature`. A record that is missing or unreadable is a warning: the Feature is made all the same, just not linked. A file without the marker is made as any other.

That link is how a Retro learns whether the last one helped. Before the session, Nightjar picks the newest record in `.factory/retros/` whose Feature's pull request merged after that Retro ran (the record's `feature`, the pull request its Logbook opened, and the merge time in `.factory/measures.json`), and gives the session that record and its merge: the session may then propose removing or rewriting guidance that did not help, not only adding more. After the session, Nightjar opens the Feature file, right under its title, with a **Did the last Retro help?** section, and keeps the same counts in the new record as `help`: for each category the last Retro proposed in, the evidence its record labelled with it (before the merge, over its 30 days) and the evidence this Retro labelled with it dated after the merge (from the merge, or from the start of this Retro's 30 days when the merge is older), with the builds started in each window. The counts are Nightjar's, from the two records, never the session's. With no earlier Retro whose Feature merged, or a Code host that cannot say what merged, there is no section. Without running a model, the **Retros** section of [`nightjar ui`](reference/cli.md#nightjar-ui)'s Measures tab compares, for every Retro whose Feature merged, the Builds of the 30 days before the merge with those after it ([Measures](measures.md)).

## What it costs

With no failed session, no Review issue, no Preflight that asked or said out of reach and no Correction in 30 days it says so, starts no session, and exits 0. The Retro costs one session of at most $5 and 15 minutes, fixed, not settings; a session that ends on a Passing fault is tried again within them, each Try a line in the ledger. Its cost is a line in `.factory/runs.jsonl` with step `retro`, so it counts against `dailyUsd`, and it does not start once the day's limit is reached. `--use-api-key`, `--profile`, `--model` and `--effort` work as they do for a build.

Next: [Find code that is hard to change](survey.md)
