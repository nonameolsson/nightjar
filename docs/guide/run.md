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

In `nightjar ui`, a Feature handed back while its draft pull request is open shows under **Pull request**, not **Waiting on you**: the pull request is where you act. Its card still says why it waits on you, and **Your move** on Today still lists it.

## Asking for changes on the pull request

Comment on the draft pull request as you would for a colleague, then give the Feature the Go again. Nightjar answers your comments in one **Feedback round**: a new commit, and a reply to each comment. Under `--watch`, a "Request changes" review starts a round on its own.

## Stopping

Press Ctrl-C once to stop. Tickets already built stay on the branch. Nightjar takes the Go off a Feature when it starts on it, so put the Go back before you start again. The next run builds only the Tickets left.

## What things cost

Each Ticket may spend up to $15 and 60 minutes, unless the repo's `factory.json` sets [`limits`](configure.md#limits-how-much-a-ticket-may-spend). A whole day in one repo is capped at $60 (the **daily limit**). When it is reached, Nightjar pauses and carries on when there is room again. To change the daily limit, see [Configure](configure.md#your-own-settings).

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

prints every Session and decision on Feature 42, with the path of each Session's Transcript. `nightjar ui` shows the same at `/features/42`, where each Session links to its Transcript. A Session's page shows its Transcript as Passages, the Coding agent's words and then its Tool calls (a file it read, edited or wrote shows its name first and its folder after, so a cut keeps the name; the tokens a message spent stay on the words' line and in the pane, not on a Tool call's line), with a jump to the first failed Tool call and to any loop it went round; select a line to read it whole beside the timeline, where the Coding agent's words (and a subagent's prompt and answer) are drawn as Markdown, with only `http(s)` links and no raw HTML (the timeline shows the words as plain sentences, and **Copy as text** copies them raw), and a command line, the contents of a file it read and a fenced block in the words are highlighted in greys (strings, comments, numbers and keywords differ by ink strength, weight and italic, not by colour), and a command's output stays plain. In a Tool call that failed, the output lines that look like an error (`error`, `fail` or `failed` as a whole word, or the start of a stack trace) carry the fault mark and the words "looks like an error": that is Nightjar's guess, not a fact from your toolchain, and a Tool call that did not fail is never marked. A long output offers a **Jump to the end of the output** link, reachable with the keyboard, since the error is usually there. Its header says what the Session was and where it sits (its kind and outcome, the repo and branches, which Build of the Feature it belongs to, its try and model) and links to the Feature's Logbook at that Build, the commit and the draft pull request. Where that Build is the Feature's latest, the header also offers the Fleet's **Stop**, **Give the Go** and **Take over**, on the same terms as the Fleet. A Context section shows the prompt the Session was given (folded) and the tools it was allowed, and a Results tab under the timeline shows what the check said of its work: each red check with its gate report, a Flake re-run and a failed Quick command. **Compare with…** under the header lists the other tries of the same Ticket and kind, newest first; pick one to read the two Sessions side by side, each with its own header and its own scrolling timeline. When a Feature is stuck, `nightjar diagnose 42` prints its Case file, to paste into a conversation with Claude Code ([Troubleshooting](troubleshooting.md#still-stuck)).

When a Feature is handed back because its Review still asks for changes, its page lists each **Open issue** (an issue the last Review raised that no Review round answered) with its axis and who should clear it, and says how many Review rounds ran, so you can see the loop stopped because they ran out. It then lists your choices, each with one line on what it starts: **Give the Go** (the page's one button), a reply in the Review thread first, fixing it by hand, or accepting the draft as it is. It also says when the draft conflicts or its branch changed after the Review, and what the last run cost. The Fleet row and Today's Your move card show the first Open issue. On the Logbook map, a Feedback round before such a hand-back stays "answered", since it answered what it was given; the Review after it says "changes: N Open issues", and the line that ends the Build names them. The full wording is in [README: The Logbook](../../README.md#the-logbook).

## When GitHub or the network drops

A build that stops because GitHub or the network could not be reached (a passing fault) is not left for you. Nightjar puts the Go back on and takes the Feature again on its own, 5 and then 15 minutes later, three tries in all. The Feature's Status note says **Paused** until the next try, and a comment names the fault and when it tries again.

In `nightjar ui`, a Feature waiting for a retry is not in **Your move**. **Running** shows it beside the Queue: its Cause (Passing fault), the fault's first line, the try that comes (`next try 2 of 3`) and a countdown. The Board's Queue shows the same line. If the third try fails the same way, the Feature gets `needs-info` and appears in Your move under **Passing fault**; give the Go again once the connection is back. The Feature's Logbook page lists each try. More detail: [README: Limits](../../README.md#limits) and [Troubleshooting](troubleshooting.md#a-feature-stopped-because-github-or-the-network-was-unreachable).

## See how the factory is doing

The **Measures** tab of `nightjar ui` (`/#measures`) shows the last 7, 30 or 90 days beside the days before them; the period stays in the URL, so `/#measures/90` opens the last 90 days and can be bookmarked, and on the tab the keys 7, 3 and 9 switch between them. Each window opens on what it lost or reworked: the dollars spent on Builds that did not land and on work done again, their share of everything spent, how much of it is yours to fix (all but the Builds that were stopped or failed on a passing fault, such as an overloaded model), and the change from the days before. Beside it, or under it on a narrow window, **Change first** links the one or two rows with the most to fix; each opens its row, which says what to change. Then how many pull requests merged, how many of those needed no commit of yours (Autonomy), the median cost per pull request and the spend per merged pull request (all the spend, failed work included, over the merges), how long a draft takes, and how long a draft then waits on your review to merge; open a figure's name for what it counts. A figure that rests on fewer than three merges or drafts, in either period, gets no arrow: it says "1 merge, too few to compare" instead. Under them, **Lost or reworked** lists, the costliest first, the money spent on Builds that did not land and on work done again, and the frictions behind it, such as tool calls the sandbox refused, with the commands you can allow ready to copy into `allowedCommands`. Open a row to see what is behind it, such as the Builds that did not land grouped by why they ended, each with its Features, and what to change, or that there is nothing to change, or open them all at once; **Flow** follows the Builds that began in the period, how many of them opened a draft and how many merged. Under every period, **Retros** compares the Builds before and after each merged Retro Feature ([README: Run](../../README.md#run)). The Overview keeps the same total with its share of that month's spend ("$38.77, 52% of $73.88"), with the merges and both costs, under its Last seven days. The tab's "How these are counted" link opens this section. More detail: [README: Run](../../README.md#run).

More detail: [README: Run](../../README.md#run), [README: What you get](../../README.md#what-you-get) and [README: Limits](../../README.md#limits).

Next: [Configure](configure.md)
