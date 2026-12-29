# Measures

Is a Feature that keeps stopping the Feature, the machine or the factory? The **Measures** tab of [`nightjar ui`](reference/cli.md#nightjar-ui) ([`/#measures`](reference/cli.md#measures)) shows what your builds cost, what was lost, and what to change first.

## Read the tab in a minute

1. Pick a period: on the tab, the keys 7, 3 and 9 pick 7, 30 and 90 days. The period is in the URL, so you can bookmark it.
2. Read the top line: how much was lost or reworked, and how much of that is yours to fix.
3. Follow **Change first** to the row that costs you most, and do what it says.

Each number stands beside the same number of days before. A figure with too few merges or drafts behind it gets no arrow, and says so ("1 merge, too few to compare").

When Nightjar cannot read the Code host, a line over the figures says so. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor), and on GitHub `gh auth status`.

## See whether a change helped

Changed the model, a Workflow or your guidance? Compare the Builds after the change with the Builds before it.

1. Pick a period.
2. Under **Since**, pick a change, such as "CLAUDE.md changed on Dec 5". The newest comes first.
3. Read the figures. Each arrow compares the Builds that began after the change with those that began before it.

With a change picked, the tab shows the top line, the figures and **Lost or reworked**. It hides **Change first**, **Where the money went** and **Flow**, which belong to a whole period. To see them again, pick **no change picked**.

The address holds the change you picked, so you can bookmark it. Once the change is older than the period you picked, the tab opens on the shortest period that still lists it.

The list shows up to 20 changes from the period you picked, to any of these:

- The model or the effort, set with [`--model`](reference/cli.md#nightjar-build), [`--effort`](reference/cli.md#nightjar-build) or `factory.json`.
- The Review's, the Preflight's or the Verifier's own model or effort, such as [`review.model`](reference/factory-json.md#reviewmodel). The list names the key.
- A Workflow: what `factory.json` says of it, or a prompt file it names.
- `CLAUDE.md`, `AGENTS.md`, your standards file, your rules files or your skills, as your base branch on origin holds them.
- Nightjar's version.

The two sides cover equal lengths of time. If your records before a change go back only a few days, both sides are that short. A Build counts on the side where it began.

A change is listed once a Session has run under it. Sessions from an older Nightjar did not record their setup, so no change is found among them.

## What it lost or reworked, and what to change first

The top line adds up the money that went to work that failed or was done again:

```text
$38.77 lost or reworked, 52% of the $73.88 spent; $24.50 of it yours to fix
▲ $22.81 more than the 30 days before (29% of spend then)
```

**Yours to fix** leaves out Builds that were stopped or met a [Passing fault](learn/the-cause.md), since no change to your repo prevents those.

**Change first** names the one or two rows with the most money yours to fix. Press one to open its row, which says what to change.

## The six figures

Most names open their definition when you press them.

| Figure | What it tells you |
| --- | --- |
| **Merged pull requests** | How many of the drafts opened in the period have merged. |
| **Autonomy** | The share of merged pull requests that hold only Nightjar's commits. One commit of yours counts against it. |
| **Median cost per pull request** | What the Build that opened the draft cost, with the rounds that followed it. |
| **Spend per merged pull request** | Everything the period cost, failed work included, divided by the pull requests that merged. |
| **Time to pull request** | The median time from the start of the build to its draft. |
| **Time to merge** | How long a draft waited on your review before it merged. |

## Lost or reworked

Each row is one kind of loss, the costliest first. Open a row to see the Features, Sessions, calls or tests behind it, and what to change. **Open all** opens every row.

| Row | What to change |
| --- | --- |
| Builds that failed, were handed back or were stopped | Run [`nightjar retro`](reference/cli.md#nightjar-retro), which reads the last 30 days. The row groups them by why they ended. |
| Fix rounds and Quick rounds | Set [`quickCheck`](reference/factory-json.md#quickcheck). If you have one, add to the repo's guidance what keeps failing the full check. |
| Review rounds and Feedback rounds | Put what the Review or you keep asking for in the repo's guidance or the spec. |
| Pull-check fixes | Make [`check`](reference/factory-json.md#check) run what your Code host's checks run. |
| Conflict fixes | Merge drafts sooner: the base branch moved under them. |
| Sessions that failed and were tried again | For one that reached its budget, make the Ticket smaller or raise [`limits.ticketUsd`](reference/factory-json.md#limitsticketusd). |
| Refused tool calls | Copy the commands it lists into [`allowedCommands`](reference/factory-json.md#allowedcommands). A call marked "stays denied" cannot be allowed. |
| Flaky tests | Fix or quarantine the test, or name it in the repo's guidance. |
| Setup commands that failed | Fix the [`setup`](reference/factory-json.md#setup) command, or the machine. |
| Pauses | For the Daily limit, raise `dailyUsd` in [your settings](settings.md). A Rate limit needs no change. |

A Session counts in one row only. The first row holds every Session of the Builds in it, their Fix rounds and Review rounds too.

### Which pull requests and files conflict most

Open the **Conflict fixes** row. Under its Features are two lists:

- **Costliest pull requests** of the period, each with its Conflict work, such as `3 Conflict fixes, $4.20, 1 gave up`. The costliest is first.
- **Most conflicted files** of the period, each with how many Conflict fixes it was in. The one in most fixes is first.

Each list shows up to 8. A pull request's Conflict work counts all its Conflict fixes, those from before the period too, so it matches [the drawer](feature-page.md#conflict-work). The files count only the period's fixes. A [Base merge](run.md#when-the-base-has-moved-on) costs nothing and is in neither list.

A Conflict fix that gave up counts its dollars in the first row, with the Builds that did not land. Its pull request and files are still listed here.

## Where the money went, and Flow

**Where the money went** splits the spend by kind of work and by model. A chart draws each day against your Daily limit, with a day over it in amber.

**Flow** follows the Builds that began in the period: how many opened a draft, merged, were handed back, failed or stopped. It counts only Builds started from the Go in the period, so its merges can differ from the figures' above.

**Retros** shows whether a [Retro](retro.md) helped. Once a Retro's Feature merges, a table compares the Builds of the 30 days before the merge with those after it. With fewer than five Builds on a side it shows counts, and no change.

If a Retro's Feature is missing from the tables, it was not made from the Retro's file. Make it with the [`nightjar create`](reference/cli.md#nightjar-create) command shown there. A Feature you already made without the file cannot be linked.

## Where the numbers come from

Costs and Builds come from `.factory/` on this machine. Merges and Autonomy come from the Code host, which Nightjar asks at most once an hour. A draft it has not asked about yet shows as "not read yet".

Nothing is sent anywhere else.

A Code host module without `pullState` gets the tab without merges, Autonomy and the spend per merged pull request. See [Custom adapters](../custom-adapters.md).
