# Run it

Give a Feature the Go, have Nightjar build it, and follow along.

## Steps

1. **Give the Go.** On the Feature (say `#42`, "Add a dark mode toggle"):
   - assign it to yourself;
   - add the label `factory-go`.

2. **Start Nightjar** from anywhere inside the repo. Pick one:

   | Command           | What it does                                                     |
   | ----------------- | ---------------------------------------------------------------- |
   | `nightjar build 42` | Builds Feature 42 now.                                           |
   | `nightjar --once` | Builds the oldest Feature in your Queue, then stops.             |
   | `nightjar --watch`| First explores each issue assigned to you that carries the explore Signal ([find a bug's cause](../../README.md#find-a-bugs-cause-nightjar-explore)), then builds your Queue, oldest first, and keeps looking every 2 minutes, or at once when you press Give the Go in `nightjar ui`. Leave it running overnight. |

3. **Follow along**, if you like:

   ```bash
   nightjar ui
   ```

   This opens a page at <http://127.0.0.1:4545>. It shows what is building, your Queue, what is **waiting on you**, and your Shelf. It reads your Tracker itself, so it works even when Nightjar is not running. To open it on your phone, see [Phone](phone.md).

4. **Review the draft pull request** when it opens.

## What Nightjar does

For each Ticket, in Build order:

1. Starts a Session of Claude Code in a sandbox with no network.
2. Runs your check. If it fails, the agent gets up to 3 rounds to fix it. A test that fails outside the Feature's files is run again first, and then checked on your base branch: one that fails there too is not the Feature's, and costs no round (see [the README](../../README.md#a-red-check-the-flake-re-run-and-the-base-run)). When the base is red, Nightjar tells you once per repo, as one Feature on your Tracker marked `<!-- nightjar:base-red -->`: it names the failing tests and the base commit, says whether your Code host's checks pass there (then the cause is your machine), and is closed when the base runs green again, unless you gave it the Go to have Nightjar fix the base (see [the report Feature](../../README.md#the-report-feature)).
3. Commits the Ticket.

Then it runs a review of the whole change, fixes what the review found, pushes the branch and opens a **draft** pull request. It keeps a **Status note** comment on the Feature up to date throughout.

## What you get

- One branch per Feature, `factory/42-add-a-dark-mode-toggle`, with one commit per Ticket.
- One **draft** pull request. It closes the Feature and its Tickets when you merge it.
- The review's summary as the pull request's first comment.
- An **Assumptions** section in the pull request body, near the top: the small choices each Ticket's Session made where the Ticket left the answer open, listed by Ticket. Read it first: it is where you check what the agent guessed.
- A **Tests and check files no Ticket asked to change** section, when the branch edited an existing test or changed a file the check reads without a Ticket naming it. Nothing was refused: look at each to make sure the test was not loosened to pass.

Nightjar never merges and never takes a pull request out of draft unless you turn that on (see [Going further](going-further.md)).

## When Nightjar needs you

If Nightjar can't finish a Ticket, it says so on the Tracker with a comment that ends in a **Next step**, and puts on one of two Signals:

- **`needs-info`**: it has a question, or the check stayed red. A check red only on tests your base branch fails too gets no `needs-info`: the draft lists them under "Red on the base too" and is not complete until the base is fixed.
- **`ready-for-human`**: a person must decide or finish this.

To hand it back:

1. Answer in a comment on the Ticket.
2. Take `needs-info` (or `ready-for-human`) off.
3. Put `ready-for-agent` back on the Ticket.
4. Give the Feature the Go again.

The next run picks up on the same branch and pull request. Only comments from people with write access reach the agent.

## Asking for changes on the pull request

Comment on the draft pull request as you would for a colleague, then give the Feature the Go again. Nightjar answers your comments in one **Feedback round**: a new commit, and a reply to each comment. Under `--watch`, a "Request changes" review starts a round on its own.

## Stopping

Press Ctrl-C once to stop. Tickets already built stay on the branch. Nightjar takes the Go off a Feature when it starts on it, so put the Go back before you start again. The next run builds only the Tickets left.

## What things cost

Each Ticket may spend up to $15 and 60 minutes. A whole day in one repo is capped at $60 (the **daily limit**). When it is reached, Nightjar pauses and carries on when there is room again. To change the daily limit, see [Configure](configure.md#your-own-settings).

## Keep the login for unattended runs

Nightjar runs Claude Code as you, on your Claude login. A login can expire. When it does, Nightjar **pauses**: it leaves the labels as they were, and the terminal and `nightjar logbook 42` say how to sign in again. Run `claude auth login`, then start Nightjar again.

For a run nobody watches, such as `--watch` overnight, give Claude Code a long-lived token instead:

1. Make one:

   ```bash
   claude setup-token
   ```

2. On macOS, keep it in your Keychain. This asks for the token; paste it:

   ```bash
   security add-generic-password -a "$USER" -s claude-code-oauth-token -w
   ```

That is all on macOS: when `CLAUDE_CODE_OAUTH_TOKEN` is not set, Nightjar reads the token from this Keychain item itself, so it reaches the Sessions in any shell, including one an app starts without your `~/.zshrc`. A token you set yourself wins. On Linux, read it into each new shell instead: add `export CLAUDE_CODE_OAUTH_TOKEN="<the token>"` to your shell's startup file, or read it from your own secret store there.

Run `nightjar doctor`: it names the account the Sessions run as, and ends that line with "token from the Keychain" when it used the Keychain's. `--profile` (or `profile` in your settings) drops this token, does not read the Keychain, and uses that profile's folder. `--use-api-key` does not read the Keychain either. To sign a profile in again, run `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. See [README: Limits](../../README.md#limits).

## See what happened

```bash
nightjar logbook 42
```

prints every Session and decision on Feature 42, with the path of each Session's Transcript. `nightjar ui` shows the same at `/features/42`, where each Session links to its Transcript.

## See every Build on the Fleet

The **Fleet** tab of `nightjar ui` (`/#fleet`) lists one line per Feature, across every repo your runs build in, those that need a look first. Each line shows two kinds of state:

- **Latest Build**: how Nightjar's last piece of work on the Feature ended, such as Draft opened or Failed. The chips under "Latest Build:" filter by it.
- **Standing**: where the Feature is now, its Mat on the Board, such as Pull request or Merged.

When the two do not plainly agree, the Standing says why after a dot. A Draft opened Build whose pull request you merged reads "Merged · its pull request merged on Dec 2"; one you handed to a person reads "Waiting on you · it carries needs a person". A Queued Build in the Queue, a Building one, a Handed back one waiting on its Signal and a Draft opened one whose draft is open say nothing more.

The Board, Today, the Overview and the Table show the same Build on each Feature's card, in a line "Last Build", its mark and its word, which open that Build in the Feature's Logbook; a Feature with no Build shows no line. The **Key** of the Board and of the Fleet holds a table with a row for each Build state and the Standings it can lead to, each with the fact that decides it: "Draft opened → Pull request while its draft is open; Merged once it merges; Waiting on you when a Signal asks for you".

A Feature on no Mat reads **Not on the Board**, with why: its pull request merged more than 7 days ago, the Tracker lists it nowhere (it is closed, not yours, or carries a Signal the Shelf skips), or the page has not read the Tracker yet.

Above the lines, the Fleet's strip counts Features by their latest Build. **to look at** counts the Features in your move, those whose latest Build Failed and that are not back in the Queue or building, and those whose Build is Stuck or Costly. Your move is each Feature in Waiting on you and each pull request that asks more of you than a review (a request for changes, a conflict, red Pull checks); until the page has read a pull request, and for a Feature on no Mat, a Feature counts when its latest Build Failed, was Handed back or was Stopped. Press it to show only them. The run header's **your move**, on every other tab, counts your move alone, and says what it is made of where it differs from Waiting on you: "your move 3 · 2 waiting, 1 pull request". On Today, Done counts only the cards it shows, and names a pull request that sits in Your move by its id, linked to its card there: "#269 is in Your move".

## See how the factory is doing

The **Measures** tab of `nightjar ui` (`/#measures`) shows the last 7, 30 or 90 days beside the days before them; the period stays in the URL, so `/#measures/90` opens the last 90 days and can be bookmarked, and on the tab the keys 7, 3 and 9 switch between them. Each window opens on what it lost or reworked: the dollars spent on Builds that did not land and on work done again, their share of everything spent, how much of it is yours to fix (all but the Builds that were stopped or failed on a passing fault, such as an overloaded model), and the change from the days before. Beside it, or under it on a narrow window, **Change first** links the one or two rows with the most to fix; each opens its row, which says what to change. Then how many pull requests merged, how many of those needed no commit of yours (Autonomy), the median cost per pull request and the spend per merged pull request (all the spend, failed work included, over the merges), how long a draft takes, and how long a draft then waits on your review to merge; open a figure's name for what it counts. A figure that rests on fewer than three merges or drafts, in either period, gets no arrow: it says "1 merge, too few to compare" instead. Under them, **Lost or reworked** lists, the costliest first, the money spent on Builds that did not land and on work done again, and the frictions behind it, such as tool calls the sandbox refused, with the commands you can allow ready to copy into `allowedCommands`. Open a row to see what is behind it, such as the Builds that did not land grouped by why they ended, each with its Features, and what to change, or that there is nothing to change, or open them all at once; **Flow** follows the Builds that began in the period, how many of them opened a draft and how many merged. The Overview keeps the same total with its share of that month's spend ("$38.77, 52% of $73.88"), with the merges and both costs, under its Last seven days. The tab's "How these are counted" link opens this section. More detail: [README: Run](../../README.md#run).

More detail: [README: Run](../../README.md#run), [README: What you get](../../README.md#what-you-get) and [README: Limits](../../README.md#limits).

Next: [Configure](configure.md)
