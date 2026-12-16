# Measures

How well the factory has worked over the last 7, 30 or 90 days, on the **Measures** tab of [`nightjar ui`](reference/cli.md#nightjar-ui) (`/#measures`).

The **Measures** tab (`/#measures`) says how well the factory has worked over the last 7, 30 or 90 days. It shows 30 until you pick another, each number beside the same number of days before it (an arrow and words such as "$1.10 less"; with no Session recorded before the period it says so). The period you pick is in the URL (`/#measures/7`, `/#measures/90`; `/#measures` alone is 30 days), so a reload keeps it and a period can be bookmarked; on the tab, the keys 7, 3 and 9 pick 7, 30 and 90 days, as the buttons do (not while you type in a field, nor with a modifier held).

A figure that rests on fewer than three merges or drafts in this period or the one before, or whose merges are outnumbered by drafts not read from the Code host yet, gets no arrow and says why in words ("1 merge, too few to compare", "too soon to compare"): Merged pull requests rests on the drafts it is out of, Autonomy, the spend per merged pull request and the time to merge on the merges, the median cost per pull request and the time to one on the drafts. Lost or reworked keeps its arrows, since dollars over a whole window are no small sample, unless the days before spent nothing ("nothing spent the 30 days before").

## What it lost or reworked, and what to change first

Each window leads with what it lost or reworked: the dollars of every row of Lost or reworked below added up (each Session counted once), their share of the window's spend, how much of it is yours to fix, and under them the change from the days before, which compares the whole total, such as "$38.77 lost or reworked, 52% of the $73.88 spent; $24.50 of it yours to fix" over "▲ $22.81 more than the 30 days before (29% of spend then)". Yours to fix is all of it but what no change to the repo prevents: the Builds that were stopped (by you, a Pause, your push or the run's end) or failed on a Passing fault, and the Sessions tried again after one; the lead leaves that part out when there is none, says "none of it yours to fix" when it is all of it, and the row that holds it says it under its dollars ("$13.99 of it stopped or failed on a passing fault").

Straight under the lead, **Change first** names the one or two rows of Lost or reworked with the most dollars yours to fix (else the most frequent), a line each: its name, a link that opens its row, scrolls it into view and lights it for a moment, and those dollars ("$19.01 yours to fix" where the row holds more); a row spent wholly on Builds that were stopped or met a Passing fault is never one. What to change is said in the row, which ends on a link back to Change first.

When the Code host could not be read, a line over the figures says so, marked with Waiting on you's amber diamond, and says what to do ([`nightjar doctor`](reference/cli.md#nightjar-doctor), and for GitHub `gh auth status`).

## The six figures

Six figures follow (three where the Code host cannot say what merged), each name but Time to pull request opening its definition under it:

- **Merged pull requests**, of the drafts opened in the window;
- **Autonomy**, the share of merged pull requests whose commits are all Nightjar's (a commit is Nightjar's when its message carries a `Factory-` trailer, as every commit it makes does, so a merged pull request with even one commit a person added counts against it);
- **Median cost per pull request**, the median of what the Builds behind a pull request cost: the Build that opened the draft, then every Feedback round, Pull-check fix and Conflict fix after it, until the next build from the Go or the next Build that opens a draft (a Build that failed before the draft is a Build of its own, so its cost is left out);
- **Spend per merged pull request**, everything the window's Sessions cost, failed work included, divided by the pull requests that merged;
- **Time to pull request**, the median from the start of the build from the Go (the Build the Fleet calls a build) to its draft;
- **Time to merge**, from a draft opening to its merge, the time it waited on your review: "median of 11 merges" from three merges up, and under three what the one merge took ("1 merge") or the average of two ("average of 2 merges").

A median time reads in whole minutes under an hour ("38 min"), hours and minutes under a day, then days and hours. A share that rounds to 0% without being nothing reads "<1%".

## Lost or reworked

Then **Lost or reworked**, the costliest first, each Session counted in one row only (the "How each Session is counted" fold under its heading says so): the Builds that failed, were handed back or were stopped (every Session of such a Build is counted there and nowhere else), then on the Builds that opened their draft the Fix and Quick rounds (the Fix rounds and Quick rounds that Where the money went splits), Review rounds, Feedback rounds, Pull-check fixes and Conflict fixes (each with the mark the Table gives red Pull checks and a conflict), and Sessions that failed and were tried again, each with its dollars, its share of the window's spend and its change; then what cost no Session of its own: the tool calls the sandbox refused, by the call, flaky tests, by name, setup commands that failed, and pauses. **Open all**, beside its heading, opens every row, and reads **Close all** once they are all open. A kind that had something in the days before but nothing in this window gets no row: one line names them ("None this time: Flaky tests (1 before)").

Each row opens to the Features, Sessions, calls or tests behind it, linked to their Logbook and Session pages, each Feature named by its title where the page knows one (from `.factory/`, the Tracker or its pull request), and says what to change; the Builds that did not land are grouped by how and why they ended ("Failed: git commit failed: the index is locked, 2 Builds"), the costliest reason first, each with its Features under it, and a row with more than eight opens the rest in place ("and 4 more"). What to change:

- `allowedCommands` for the refused calls it can allow, with those commands ready to copy into its list, each call it cannot allow marked "stays denied: network" or "stays denied: git writes" (or "not a command");
- [`quickCheck`](reference/factory-json.md#quickcheck) for red checks, or, once the repo has one (factory.json names it, or a Quick round ran in the window), the repo's guidance for what keeps failing the full check;
- the repo's guidance or the spec for what the Review or you keep asking for;
- [`nightjar retro`](reference/cli.md#nightjar-retro) for the Builds that did not land (it reads the last 30 days, whichever period is picked);
- a smaller Ticket, or a higher [`limits.ticketUsd`](reference/factory-json.md#limitsticketusd), for a Session that reached its budget;
- fixing or quarantining a flaky test;
- and `dailyUsd` for Pauses on the Daily limit.

A row with nothing to change, such as a Pause on a Rate limit, says so.

## Where the money went, and Flow

**Where the money went** splits the spend by kind of work, every Session counted (each kind of rework, such as Review rounds, says how much of it was spent in Builds that did not land, such as "5 Sessions, $2.00 of it in Builds that did not land", which Lost or reworked counts with those Builds, so the two reconcile), and by model (with the share of input read from the cache), and draws each day's spend against the Daily limit, a day over it in amber with the run header's plus mark, the costliest day's dollars and the limit labelled on the chart and a date each day, week or fortnight under it (a screen reader gets a table of every day, each day over the limit saying so).

**Flow** follows the Builds that began from the Go in the window, as its heading says: how many began, how many of them opened a draft and how many merged (a set apart from the figures', which count every draft opened in the window whenever its Build began), and how many were handed back, failed or stopped; under it, one line counts the window's Sessions by how they ended (done, failed, paused, stopped, questions or gave up, read from each ledger line's `end`, and for a line written before it had one, from the words of its outcome) with the median a Session ran. Under every period, set apart by a line, as it counts its own 30 days whichever period is picked, **Retros** measures each Retro whose Feature's pull request merged (the record's `feature`, the pull request its Logbook opened, and the merge time the Code host gave), newest merge first, each headed by its Feature's number and title, the Retro that made it and the day it merged: a small table compares the Builds started in the 30 days before the merge with those started after it, by the share of their Sessions that failed or handed work back, Fix and Quick rounds per Ticket, Review issues per Build on each axis (each issue once per Build), Review rounds per Build, and a person's commits (those with no `Factory-` trailer) per merged pull request, and a Change column says how each moved, with an arrow and words and no colour ("15 points lower", "0.1 fewer per Build", "the same"). A side of fewer than five Builds shows its counts alone ("2 of 9 Sessions", "3 fix rounds, 2 Tickets"), never a share or a rate, and its table draws no change ("too few Builds to compare"); the after side reads "12 days so far" until it has its 30 days. A Retro that proposed a Feature none is linked to is named under the tables as not measured, with the command that makes its Feature from its file ([`nightjar create .factory/plans/retro-<date>.md`](reference/cli.md#nightjar-create)) ready to copy, and a note that a Feature already made without its file cannot be linked; with no Retro's Feature merged, the section says so. The advice to run [`nightjar retro`](reference/cli.md#nightjar-retro) in Lost or reworked links to it.

The Overview keeps one line of the last 30 days under its Last seven days counts (Lost or reworked with its share of that month's spend, "$38.77, 52% of $73.88", Merged pull requests, Autonomy, both costs, named as the tab names them) with a link to the tab.

## Where the numbers come from

The pull requests, and when their Builds began, come from each Feature's Logbook in `.factory/logbook/`, the Builds from the Logbooks and the ledger as the Fleet reads them, and the costs from `.factory/runs.jsonl`; a Feature built again on the same branch counts as one pull request, and a draft that no Build of its Logbook holds counts as a pull request but has no time or cost to measure.

Merges and Autonomy ask the Code host which of those pull requests merged, when, and who made their commits (`pullState`; GitHub and Azure Repos have it), at most once an hour, and keep the answers in `.factory/measures.json` for 180 days, enough for 90 days and the 90 before; a merged pull request is not asked about again, and a pull request opened since the last read shows as "not read yet" ("of 19 drafts, 6 not read yet"), and the tab's heading says when the merges were last read ("merges read 09:56 PM, once an hour"), apart from the run header's read of the open pull requests. A Code host module without `pullState` ([Custom adapters](../custom-adapters.md)) gets the tab without Autonomy, merges and the spend per merged pull request, and the tab says why in plain words. Nothing is sent anywhere: the measures come from `.factory/` and the Code host alone.
