# Decide what to do next: `nightjar shortlist`

Too many open issues to read? A **Shortlist** names the few things to do next, each with its reason. It is advice: it changes nothing on your Tracker or in your repo.

```bash
nightjar shortlist
```

It prints three lists, in this order:

1. **Finished work that waits on you**: Nightjar's open pull requests that are ready to merge, or that need something from you.
2. **Build next**: three to five issues, the first one first.
3. **Look done, replaced or doubled**: issues you may want to close, each with why.

A Shortlist runs only when you start it. [`--watch`](reference/cli.md#nightjar-build) never runs one.

## Act on it

1. Merge or answer the finished pull requests first.
2. Read the reason and the evidence of each issue under "build next".
3. When you agree, [give the issue the Go](the-go.md). Nothing builds before that.
4. Check each issue that looks done, then close it yourself on the Tracker.

## Read a ranked issue

Each issue has a reason, then what Nightjar recorded:

```text
nightjar: 1. #42 "Saved filters fail to load": It stops every build that touches filters.
nightjar:    recorded on this machine: 2 Builds handed back, 1 Build failed, $7.40 spent, from 2026-12-01T09:00:00.000Z to 2026-12-20T14:10:00.000Z; milestone: Stability
```

- **The reason** is the Session's own words. Weigh it as you would a colleague's opinion.
- **The numbers** are Nightjar's own count, from the builds it ran on this machine. The Session never supplies one.
- **`recorded on this machine: nothing`** means there is no evidence here. Nightjar never built the issue on this machine, so the rank rests on the rest.

## How it ranks

Three things decide the order, the first one most:

1. how often builds of the issue failed or came back to you, and what they cost
2. its milestone
3. how many other issues wait for it, or would be settled by it

Nightjar first writes each open issue, with all its comments, to a file on your machine. One Session then opens the files of the likely ones. It reads your code too, and can change nothing.

**A stranger's issue cannot rank itself.** Text from a person your repo does not [trust](reference/factory-json.md#trusted) is marked as data for the Session. The terminal also says when an author is not trusted.

## What it leaves out

Nightjar checks the answer before you see it, and drops:

- **an issue to close that the Session did not read to the end**, as an idea nobody built yet can stand in the last comment
- **an issue Nightjar did not give the Session**
- **an issue named twice**

The terminal says which one was dropped, and why.

## What it writes

`.factory/plans/shortlist-<date>.json` holds the whole answer: when the issues were read, the pull requests, and each issue it names. For each issue it keeps the labels, the milestone and when it last changed. A second Shortlist on the same day gets a file of its own.

## What it costs

A Shortlist is one session of at most $5 and 15 minutes. It counts toward your [Daily limit](learn/spending-and-waiting.md), and does not start once the limit is reached. With no open issue, no session runs.

## When it does not run

- **"This Tracker cannot list every open item"**: only GitHub Issues can today. A [Tracker module](../custom-adapters.md) of your own can add `openItems`.
- **"the open issues and pull requests could not be read"**: the line ends with the cause. Fix it, then run the command again.

Next: [Find code that is hard to change](survey.md)
