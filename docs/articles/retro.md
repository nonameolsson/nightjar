# Learn from failures: `nightjar retro`

Why do Sessions keep failing the same way? A **Retro** reads what went wrong in the last 30 days and proposes changes to your repo's guidance, so later Sessions fail less. The changes go in `CLAUDE.md`, `CODING_STANDARDS.md`, a skill, a lint rule, a check or [`factory.json`](configure.md).

```bash
nightjar retro
```

It writes `.factory/plans/retro-<date>.md` for you to read. With [`--create`](reference/cli.md#nightjar-retro) it also makes that Feature on the Tracker, with no Signal.

## Run one and build what it proposes

1. Run [`nightjar retro`](reference/cli.md#nightjar-retro) in the repo.
2. Read the Feature file it wrote. Edit it, and take out what you do not want.
3. Make the Feature with [`nightjar create`](reference/cli.md#nightjar-create):

   ```bash
   nightjar create .factory/plans/retro-<date>.md
   ```

4. Assign the Feature to you and [give it the Go](the-go.md). Nothing builds before that.

## What it reads

One Session gets the evidence. It only reads: it cannot edit a file or run your commands.

| Evidence | What counts | At most |
| --- | --- | --- |
| Failed Sessions | Sessions that failed, asked questions, gave up or said they were blocked. A pause or your own Stop does not count. | 20 |
| [Review](learn/the-review.md) issues | Each issue the Review raised, and whether it was fixed, declined or left to you. | 100 |
| [Preflights](preflight.md) | Those that asked questions, or said the Feature is out of reach. | 20 |
| Corrections | What a person changed on a pull request before it merged. | 10 |

The newest come first, and the Session is told how many were left out.

Nightjar also counts how Tool calls failed in every Session of the 30 days, including those that ended well. That lets a Retro see that the sandbox keeps refusing the same command, and propose a line in `CLAUDE.md` or a change to [`allowedCommands`](reference/factory-json.md#allowedcommands).

### Corrections

A **Correction** is one of Nightjar's pull requests that merged with a commit of yours on it, or with [feedback](the-go.md) a Feedback round answered. What you changed by hand is the clearest sign of what the build got wrong.

The Retro compares Nightjar's last commit with what merged. A pick you made among the Review's Choices is a decision, so it does not count.

If your Code host cannot say what merged, the Retro runs without Corrections.

## What it writes

The Feature file groups its proposals by what they would fix, the most severe first:

- **navigation**: a Session could not find something
- **automated checks**: a check would have caught it
- **coding standards**: a Session broke a standard
- **guidance size**: a `CLAUDE.md` too long to follow
- **tool economy**: a command was missing
- **no-ops**: a Session did nothing
- **information access**: a Session could not read something it needed
- **Ticket gaps**: the Feature or its Tickets left something out

It prefers a lint rule or a check to another sentence in `CLAUDE.md`. It never proposes to loosen what a Session may do.

A gap only Nightjar itself can close is listed under **For Nightjar** at the end of the file. No Ticket covers it: report it to Nightjar.

If the file breaks a rule of the [Ticket contract](../ticket-contract.md), it is still written. The command names each fault and exits 1. Fix them before you create the Feature.

### See whether the last one helped

Once a Retro's Feature merges, the next Retro opens with **Did the last Retro help?** It counts the same kinds of failure before and after the merge, and may propose to remove guidance that did not help.

This needs the Feature to be made from the Retro's own file, which carries a hidden marker. A Feature you write by hand is not linked. The [Measures](measures.md) tab makes the same comparison without running a model.

## What it costs

A Retro is one Session of at most $5 and 15 minutes. You cannot change those two. It counts toward your [Daily limit](learn/spending-and-waiting.md), and does not start once the limit is reached.

When nothing went wrong in the last 30 days, it says so and starts no Session.

Next: [Find code that is hard to change](survey.md)
