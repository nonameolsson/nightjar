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

The **Shortlist** tab of [`nightjar ui`](reference/cli.md#nightjar-ui) shows the newest one, and [marks what has changed since](#the-shortlist-tab).

## Act on it

1. Merge or answer the finished pull requests first.
2. Read the reason and the evidence of each issue under "build next".
3. When you agree, [give the issue the Go](the-go.md). Nothing builds before that.
4. Check each issue that looks done, then [close it from the Shortlist tab](#close-an-issue) or on the Tracker.

## Read a ranked issue

Each issue has a reason, then what Nightjar recorded:

```text
nightjar: 1. #42 "Saved filters fail to load": It stops every build that touches filters.
nightjar:    recorded on this machine: 2 Builds handed back, 1 Build failed, $7.40 spent, from 2026-12-01T09:00:00.000Z to 2026-12-20T14:10:00.000Z; milestone: Stability
```

- **The reason** is the Session's own words. Weigh it as you would a colleague's opinion.
- **The numbers** are Nightjar's own count, from the builds it ran on this machine. The Session never supplies one.
- **`recorded on this machine: nothing`** means there is no evidence here. Nightjar never built the issue on this machine, so the rank rests on the rest.

## The Shortlist tab

The tab ([`/#shortlist`](reference/cli.md#shortlist)) shows the newest Shortlist, with the same three lists. Older ones stay as files in `.factory/plans/`.

- **Finished work**: click a row to open its pull request.
- **Build next**: each issue has its reason, what this machine recorded and its milestone. **No evidence** means nothing was recorded.
- **Look done, replaced or doubled**: each issue says why. [Close it](#close-an-issue) if you agree.

The top says when the Shortlist was made and what it cost. A title by an author your repo does not [trust](reference/factory-json.md#trusted) is marked **Not trusted**.

### Give the Go

**Give the Go** stands on each ranked issue a run would build. It works [as on the rest of the page](the-go.md).

An issue with no button says why. For example, it is assigned to nobody, or its Ticket misses a part. Fix that on the Tracker, and the button comes within a minute or so.

### Close an issue

**Close** stands on each issue that looks done, replaced or doubled.

1. Press **Close**. It shows the comment it will post, which starts from the Shortlist's reason.
2. Change the comment if you like.
3. Press **Comment and close as done**, or **as not planned**. Nightjar posts the comment on the issue, then closes it.

Press Escape or **Leave it open** to call it off. Nothing is posted before the second press.

An issue that looks done is closed as done. One that looks replaced or doubled is closed as not planned. Its Tickets, if it has any, stay open.

**When it does not close.** The row says why:

- **The issue changed or closed since the Shortlist was made.** Nothing is posted. Read what changed, then close it on the Tracker if you still agree.
- **The comment could not be posted.** The issue is still open. Press again.
- **The comment is posted, but the issue is still open.** Close it on the Tracker. The page has no second try, so the comment is not posted twice.
- **No answer came.** The issue may be closed or not. Reload the page and look at the issue before you press again.

**No Close button?** The row says why and links to the issue. For example, your Tracker can't close an issue from the page: only GitHub Issues can today. A [Tracker module](../custom-adapters.md#serve-a-shortlist) of your own can add it.

### See what changed since

The page reads the Tracker and the pull requests of each repo again every minute, and marks each row that no longer stands as it did:

- **Merged since** or **Closed since**: there is nothing left to do.
- **Changed since**: what changed follows, such as a new milestone or a new comment.
- **Not read**: the page can't tell how the issue or the pull request stands now. Open it to see.

Once half the rows are marked, the top says to run [`nightjar shortlist`](reference/cli.md#nightjar-shortlist) again.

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

The terminal and the Shortlist tab say which one was dropped, and why.

## What it writes

`.factory/plans/shortlist-<date>.json` holds the whole answer: when the issues were read, the pull requests, and each issue it names. For each issue it keeps the labels, the milestone and when it last changed. A second Shortlist on the same day gets a file of its own.

## What it costs

A Shortlist is one session of at most $5 and 15 minutes. It counts toward your [Daily limit](learn/spending-and-waiting.md), and does not start once the limit is reached. With no open issue, no session runs.

## When it does not run

- **"This Tracker cannot list every open item"**: only GitHub Issues can today. A [Tracker module](../custom-adapters.md) of your own can add `openItems`.
- **"the open issues and pull requests could not be read"**: the line ends with the cause. Fix it, then run the command again.

Next: [Find code that is hard to change](survey.md)
