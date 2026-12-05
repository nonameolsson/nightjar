# Nightjar

A command-line tool that builds a repo's Features with nobody at the keyboard: it reads Tickets from a Tracker, has a Coding agent build each one, and opens one draft pull request per Feature on a Code host.

## Language

### Work

**Feature**:
The tracker item that holds a spec and that a person gives the go to build. A role, not a tracker type: in Azure DevOps it may be a Feature, an Epic or a Product Backlog Item. It builds in exactly one repo, which its `**Repo:**` line names where the person's run builds in more than one.
_Avoid_: parent issue, epic, story

**Sweep**:
The tracker item, one level above a Feature (an Epic over Features), that holds one change meant for many repos, the list of those repos in its `**Repos:**` line, and the Tickets every repo gets. It is never built itself. When the person asks, Nightjar makes one Feature under it for each listed repo that has none yet, with that repo's `**Repo:**` line and its own copies of the Tickets; from then on each is an ordinary Feature with its own Go, Signals, Status note and draft pull request, and Nightjar never rewrites it from the Sweep. The Fleet shows a Sweep as a grid of its Features, one row per repo. On GitHub it is any open issue with a `**Repos:**` line, and each repo's Feature is made in that repo as a sub-issue of it.
_Avoid_: fan-out, change, campaign, rollout, batch, multi-repo Feature

**Lone issue**:
A tracker item with no sub-issues, open or closed, and no parent, that has the Go. It is built as a Feature of one Ticket, itself: its body is both the spec and the Ticket.
_Avoid_: single ticket, standalone issue

**Ticket**:
One buildable child of a Feature, built as one commit.
_Avoid_: sub-issue, task, story

**Ticket contract**:
What a Ticket must hold to be built: its blocking links and its acceptance criteria, and optionally Model and Effort lines that override the repo's defaults.
_Avoid_: ticket format, template

**Build order**:
The order a Feature's Tickets are built in: their blocking links, then the Feature's own child order.
_Avoid_: dependency graph, queue

**Blocking Feature**:
Another Feature that one of this Feature's Tickets waits on: the Feature that owns an open Ticket blocking it, or a Feature that blocks it directly. The waiting Ticket is built once that Ticket closes, or that Feature does, which is when its pull request merges.
_Avoid_: dependency, upstream Feature, parent Feature, prerequisite

**Queue**:
The Features assigned to a person with the Go, oldest first, that Nightjar builds as many at once as the run has Slots.
_Avoid_: backlog, next up

**Shelf**:
The open Features assigned to a person that carry no Signal yet, a stray ready aside: work they could give the Go. An item with no Tickets sits there as a Lone issue would be built.
_Avoid_: backlog, drafts, upcoming, icebox

**Slot**:
One of a run's places for work on one Feature at a time: its build, a Pull-check fix, a Conflict fix or a Feedback round. A run has as many as the person sets, one unless they say more, and a Feature is never in two at once.
_Avoid_: lane, worker, runner, thread

### Workflows

**Workflow**:
A named list of Steps that a repo adds to Nightjar's fixed build loop, chosen per Feature. It may also add a prompt to each Ticket's Session, and make the Feature's output a note under `docs/research/` in place of code (`output: "note"`); it never loosens the deny rules.
_Avoid_: Flow, pipeline, process

**Step**:
One instruction in a Workflow, given to the Coding agent at a fixed point in a build: after each Ticket, or after all Tickets.
_Avoid_: Stage, phase, hook, task

**Source**:
A named thing in `factory.json` that makes Features with nobody writing them, from a template: a schedule, a signed webhook, or a `botPulls` Source, which reads a dependency bot's red pull requests at a cron time and makes a Feature for each, built on the bot's branch (its `**Base:**` line). `nightjar intake` runs it; it builds nothing, and makes no Signal unless it has `"go": true`, which gives each Feature a standing Go in its owner's name. Each Feature it makes carries a visible `**Source:**` line and a hidden marker, by which the Tracker finds it again.
_Avoid_: trigger, automation, integration, hook, feed

### Steering

**Signal**:
One of a fixed set of marks a person or Nightjar puts on a Feature or Ticket to steer a build: the Go, ready, working, needs info, needs a person. Each Tracker shows a Signal in its own way (a label, a tag), under a name the repo configures, and never as a tracker state. Ready belongs to a Ticket: on a Feature, a Lone issue too, it means nothing, and Nightjar treats it as absent.
_Avoid_: label, tag, status (when the generic mark is meant)

**Go**:
The Signal by which a person tells Nightjar to build a Feature assigned to them. Its own mark, never shared with a triage role. Nightjar gives it in two places only: a Source with `"go": true` gives it to each Feature it makes, in the name of the trusted owner whose commit put that Source in `factory.json` (docs/adr/0003); and a build that stopped on a passing fault puts back the Go a person gave, as a Pause does, for a Retry (docs/adr/0027-a-passing-fault-puts-the-go-back-on.md).
_Avoid_: ready-for-agent (on a Feature), start, trigger

**Hand back**:
The person's press in the Fleet that puts needs a person on a Build's Feature, so the build hands it to a person as it would on its own. Stop does the same once it has ended the Build's Session.
_Avoid_: escalate, flag, needs attention

**Trusted comment**:
A comment on a Feature or Ticket whose author Nightjar trusts, so it reaches the Coding agent. No other comment does.
_Avoid_: approved comment

**Status note**:
The one comment Nightjar keeps on a Feature and rewrites as its build goes on: its state, a headline, its Tickets, its pull request and the Next step. It never notifies anyone; a person who is needed is told by a new comment.
_Avoid_: tracking comment, sticky comment, progress comment

**Stranded**:
A Feature whose last run on this machine started and never ended, that no live process holds, while the Tracker still shows it working, a Building or Paused Status note, or no Signal. A run takes in its machine's Stranded Features before it takes any work: each gets needs info, a Status note headline saying the run that took it ended without an outcome, and a comment naming the last reason the Logbook recorded and that nothing was pushed. A Feature another machine took is never Stranded here. `nightjar ui` shows one in Waiting on you and writes nothing (ADR 0024).
_Avoid_: orphaned, lost, zombie, stale

**Cause**:
Why Nightjar handed a Feature, or a Ticket, to a person: one of a fixed list, each with a label and a one-sentence move, that the build records where it hands the Feature back, from what it knows there, and never reads from the reason's text afterwards. It goes on the `needs-info` event in `status.json`, on the Logbook's `handed` and `fault` entries, and in the Status note, and the page shows its label as a Waiting on you card's headline. The values: question to answer (the Preflight's questions, a Ticket's), out of reach (the Preflight's answer, a Feature or Ticket Nightjar cannot build as it stands, a Session's budget), Review not satisfied, check failed (the repo's check still red after its fix rounds), Pull checks red, merge conflict (also a branch a person pushed to first), changes requested, note to read (a Workflow's note), machine problem (setup, a git or signing error, a check that could not run, a Session's lasting failure), passing fault (the network, an overloaded or unreachable service; a build's only once its Retries ran out), Stranded, and unknown, for a hand-back from before Causes were or a fault Nightjar cannot place. `src/cause.ts` holds each one's words, which `@nonameolsson/nightjar/run` exports.
_Avoid_: reason (the recorded text), category, kind

### Limits

**Daily limit**:
What a person lets Nightjar spend in one day in one repo, in their own settings. Only Nightjar spends against it, and each repo counts its own.
_Avoid_: budget, cap (a cap is one piece of work's), quota

**Usage limit**:
What a Claude login may spend in a window, five hours or a week, set by its plan and not by Nightjar. Everything signed in with that login spends against it: Nightjar's Sessions, and the person's own use of Claude beside it.
_Avoid_: rate limit, quota, tokens, 5-hour window, daily limit

**Usage reserve**:
The part of each Usage limit window a person keeps for their own use of Claude, which Nightjar pauses before it spends. None unless the person sets one.
_Avoid_: headroom, buffer, margin, reserve (alone)

**Rate limit**:
How many requests the Tracker or the Code host takes from one person's login in a window, set by the host and not by Nightjar, such as GitHub's 5,000 an hour. Everything signed in as that person spends against it: the run, `nightjar ui`, `intake` and the person's own use of `gh`. Once it runs out the host refuses every request until a time it names, and the run Pauses until then. GitHub's secondary rate limit (too many requests too fast) names no time, so the run Pauses for a minute, then two, doubling on each such limit up to the usual Pause length.
_Avoid_: quota, throttling, API limit, usage limit (that is the Claude login's)

**Pause**:
The whole run waiting, taking no new work, until a limit it reached resets. Sessions already running finish, and a Feature keeps its Go. A Pause is neither a failure nor a hand-back to a person, and it always says which limit, whose, and when it goes on.
_Avoid_: stop, stopped, blocked, waiting, throttled

**Retry**:
A build that stopped on a passing fault (the network, an overloaded or unreachable service), tried again by the run on its own: the Go goes back on, the Status note says Paused until the next try with the Cause passing fault, a comment says which try it was (`1 of 3`) and when the next one is, and the run takes the Feature again no sooner than that. The waits grow (5, then 15 minutes). The third passing fault in a row hands the Feature back with needs info and the Cause passing fault; a build that ends any other way starts the count again. The count and the next try are kept in the Feature's local Logbook, so a restarted run on the same machine keeps them (docs/adr/0027-a-passing-fault-puts-the-go-back-on.md). Only the one Feature waits, not the run, so it is no Pause; a Session's own tries inside a build are not Retries either.
_Avoid_: re-run, backoff, Pause (the whole run waits in one)

### The page

**Fleet**:
The view of `nightjar ui`, beside the Board, the Table and the Overview, that lists the person's Builds across every repo their run builds in on their own machine, those that need them first, so they can find and act on a stuck or failing one at a glance. It shows each Feature's Standing and never moves a Tracker state.
_Avoid_: fleet view, control room, dashboard, runs view

**Standing**:
Where a Feature stands in its life, as the page works it out from its Signals, its run and its pull request. A Feature has exactly one Standing at a time, and each Standing has one Mat.
_Avoid_: status, stage, phase, column, state

**Mat**:
One Standing's group of Features on the `nightjar ui` Board (Shelf, Queue, Building, Waiting on you, Pull request, Merged), under its name and a count.
_Avoid_: column, swimlane

**Today**:
The view `nightjar ui` lands on: three bands in order, Your move (what waits on the person), Done since you left (each Feature whose pull request opened or merged since the person last had the page in view, a window that moves on by itself), and Running (the builds in flight and the Queue).
_Avoid_: home, dashboard, morning, overview (the Overview is another view)

**Egg**:
One Ticket's status mark on the Board: built, building, needs a person, or waiting.
_Avoid_: dot, pip, bar

**Steps bar**:
A row of segments beside a Feature's Eggs, on its Board card and its Table row: one per stage of its latest build, in the loop's order (Preflight, Tickets, Steps, Review, Review rounds, Pull checks, Feedback), each marked passed, passed after a retry or a round, failed, running, stopped the build, not reached or not needed. The Preflight is its first stage, shown only on a build it ran in: its answer buildable is passed, questions and out of reach are stopped the build (a shape of its own, as it is no failure), and no answer is failed, though the build went on. The Review stage reads a Review's two axes as one Review, so it is passed only when the last Review approved on every axis that ran; a Review that asked for changes leaves it failed, and one that approved after a Review round is passed after a round. It is read from the ledger lines of that build, so a hard build shows without opening it; a Feature the Preflight stopped has no pull request or failure to read, so its bar is read from its last Sessions.
_Avoid_: pipeline, progress bar, timeline, stepper

**Workflow map**:
One Workflow's drawing on its own page of `nightjar ui` (`/workflows/<name>`, opened from the Workflows page's ledger at `/workflows`): the fixed build loop in the order a build reaches it (Preflight, the Tickets, the Steps at their points, the Feedback round, the Review and its rounds, the draft pull request, then the Conflict fix, the Pull-check fix and Publish), with brackets that carry the Steps bar's stage names, and where a person comes in (the Go, a standing Go from a Source, a trusted request for changes at the Feedback round) and where the build hands the Feature back (needs info, needs a person), each exit with its causes. One per Workflow in the checkout's `factory.json`, the `defaultWorkflow` marked, and a "No Workflow" map when no `defaultWorkflow` is set. It shows what a build will do, never how one went.
_Avoid_: pipeline, flowchart, diagram, catalog, timeline, build plan

### Where things are

**Tracker**:
The system that holds Features, Tickets, Signals and comments, such as GitHub Issues or Azure DevOps Boards.
_Avoid_: board, backlog, issue system

**Code host**:
The system the Feature's branch is pushed to and its draft pull request opened on, such as GitHub or Azure Repos. Set independently of the Tracker.
_Avoid_: repo host, forge, remote

**Rate limit**:
A Tracker's or Code host's refusal to answer any more requests until a time it names. It pauses the run; it is never a fault in the Feature.
_Avoid_: throttle, quota error, API limit

**Pause**:
The run taking no new work until a time, on the day's spend, the plan's usage limit or a Rate limit. The Features it was building keep the Go and their branches.
_Avoid_: hold, suspend, wait, throttle

**Check**:
The repo's own command, `check` in `factory.json`, that Nightjar runs outside the sandbox after each piece of work; a red one gets fix rounds, and a Ticket whose check stays red stops the run.
_Avoid_: CI, tests, gate (the gate is how its output is read)

**Quick round**:
A Session that resumes the Session of the work it mends when the repo's quick command (`quickCheck` in `factory.json`, a fast typecheck or lint) is red after it, run before the check, which does not run that time. It counts toward the work's money cap but not toward its fix rounds; the work gets at most 2, and after them the check runs anyway.
_Avoid_: lint round, static fix, pre-check

**Fix round**:
A Session that resumes the Session of the work it mends while the check is red, given the check's report. The work gets a set number of them within its money cap, and they stop early when one leaves the same failure as the round before.
_Avoid_: retry, repair, CI fix

**Flake re-run**:
The check run once more on the same commit, before the first fix round of a piece of work, when the check is red on failing tests and none is in a file the Feature's branch changed against its base. It is the whole check, never a single test and never on the base. A green re-run passes the check: the Logbook records the tests as flaky, the draft lists them, and no fix round is spent. A red one goes on to the fix rounds, whose prompt names those tests as outside the Feature's change.
_Avoid_: retry, rerun of a test

**Pull checks**:
The checks the Code host runs on a draft pull request's head commit, in its own environment, apart from the repo's check. They can fail where the repo's check passed.
_Avoid_: CI, pipeline, status, build

**Pull-check fix**:
A Session that fixes the failed Pull checks on Nightjar's own draft pull request, resuming the Session of its head commit, landed as one commit. It runs under `--watch` where the repo turns it on, a set number of times, and stops for good once a person engages.
_Avoid_: CI fix, autofix, red fix

**Conflict fix**:
A Session that resolves the merge conflicts between Nightjar's own draft pull request and its base, after Nightjar merges the base into the Feature's branch, landed as one merge commit. It runs under `--watch` where the repo turns it on, before a Pull-check fix, and stops for good once a person engages. A branch that is only behind its base gets none.
_Avoid_: rebase, sync, update branch, merge fix

**Feedback**:
What a person or a check said on a Feature's draft pull request that Nightjar may answer: a review comment, on a line or in the conversation, a review with a body, or a failed check on the head commit. Its id carries its kind (`comment:123`, `review:45`, `check:678`). Feedback from an author Nightjar does not trust never reaches the Coding agent, and Nightjar's own words, which end with its footer, are never feedback. It is answered once a `Factory-Feedback` trailer on the branch names it.
_Avoid_: review notes, PR comments, change requests

**Feedback round**:
A Session that answers the unanswered trusted Feedback on a Feature's open draft pull request, run before the review when the Feature gets the Go again, or under `--watch` and `--once` with no Go when a trusted reviewer requested changes since the branch's last `Factory-Feedback` commit, or once a person picked a Choice on every person's issue of the last Review. Such an automatic round's commit names the request, or the last pick, in a `Factory-Feedback-Asked` trailer; a pull request gets 5 of them, and after that only a Go starts another round. It goes through the check and its fix rounds and lands as one commit whose `Factory-Feedback` trailer names the Feedback it answered, and Nightjar replies to each one with that commit. A round that fails is thrown away, and the Feature gets needs info; one that changes no file fails, unless every piece it answered is a pick of a Choice.
_Avoid_: review round, PR fix, follow-up

**Preflight**:
The Session, before a Feature's first Ticket is built, that reads the Feature, its Tickets and the repo, changes no file, and says whether the Feature can be built in the sandbox: buildable, questions, or out of reach with a reason. Questions give the Feature needs info, and out of reach gives it needs a person. It is off unless the repo switches it on, runs again on each Go until it once says buildable, and when it gives no answer the build goes on. `nightjar preflight` runs it on demand, before the Go, whether or not the repo switches it on: it changes no Signal and posts no comment, and a buildable it says counts for the next build on that machine.
_Avoid_: pre-check, feasibility check, triage, gate

**Review**:
What reads the Feature's whole diff after the last Ticket and the Steps, on two axes at once: **Standards** and **Spec**, each a Session of its own that starts fresh, with its own cap and retry, so neither colours the other. Each axis lists the issues it found, each naming its axis and whether it is a Session's to fix (`agent`) or a person's to settle (`person`, a decision or a trade-off). Nightjar, not a Session, gives the verdict: approve exactly when both axes finished and found no issue, else changes; a skipped Standards axis holds nothing back. The pull request shows the two axes side by side. It is on unless the repo switches it off. Its findings are never Feedback.
_Avoid_: self-review, AI review, code review (when Nightjar's own is meant)

**Standards**:
The Review's axis that holds the diff to the repo's rules as the base branch has them: its standards file (`review.standards`, `CODING_STANDARDS.md` when there is one), `CLAUDE.md`, `AGENTS.md` and the `rules` file. It never sees the Feature or its Tickets, so it judges the code, not the intent. It is skipped, and starts no Session, when the base branch has none of those files.
_Avoid_: lint review, style review, conventions check

**Spec**:
The Review's axis that holds the diff to the Feature and its Tickets: does the code do what they ask, correctly, with nothing they rule out, and is that behaviour tested? Bugs are its concern. It is given none of the rules, which are Standards'.
_Avoid_: intent review, correctness review, acceptance check

**Review thread**:
A thread on a line of the draft pull request that Nightjar starts for one issue of a Review. A person's reply in it is Feedback. A later build's Review resolves the earlier Review's threads, except one a person has replied in, which stays open until a person resolves it.
_Avoid_: review comment (that word is GitHub's), inline finding, annotation

**Choice**:
One of the 2 to 4 ways a Review offers to settle a person's issue, each a label and what follows from it, lettered **A** onward with the one the Review recommends always **A**. A person picks one by replying with its letter first (in the Review thread, or `N` and the letter for a `Decision N` comment on an issue with no line), the rest of the reply a note; a pick is Feedback, and the latest trusted pick on an issue wins until a Feedback round answers it. Once every person's issue of the last Review has a pick, a Feedback round starts with no Go; a round of picks alone may change no file. Every later Review is told each settled issue and its pick, and does not raise it again (ADR 0020).
_Avoid_: option, answer, vote, pick (as a noun)

**Review round**:
A Session that answers the Review's issues a Session should fix on a complete Feature before the draft pull request opens, after which the Review runs again. It is never given a person's issues, and a Review with only those runs none. It may decline an issue with a reason, which the next Review sees. A build gets a set number of them; what the last Review still asks for, a person's issues too, is shown on the pull request, and the Feature gets needs a person.
_Avoid_: review fix, self-fix, second pass

**Publish**:
Nightjar taking its own draft pull request out of draft, where the repo lets it: once the Feature is complete, its last Review approves, its Pull checks are green and no person has engaged. Nightjar never turns a pull request back into a draft, and never merges one.
_Avoid_: ready, mark ready, undraft (ready is a Signal)

**Coding agent**:
The program that builds one Ticket in the Feature's worktree, in a Session Nightjar starts and ends; today only Claude Code. It edits files and runs the commands it is allowed, and never commits, pushes or touches the Tracker: Nightjar does that.
_Avoid_: bot, AI, model, worker

**Session**:
One run of the Coding agent on one piece of work: the Preflight, a Ticket's build, a Quick round, a fix round, a Step round, a Pull-check fix, a Conflict fix, a Feedback round, an axis of the Review, a Review round, or a Retro. Nightjar starts and ends it; a Quick round or a fix round resumes the Session of the work it fixes, where that Session still exists.
_Avoid_: run, conversation, chat, job, trace

**Helper**:
A named piece of work the Coding agent may hand off inside a Session, with its own instructions, tools and model. It stays inside that Session's sandbox and deny rules, and what it spends counts against the Session's budget. Nightjar ships some, and a repo adds its own, which reach every Session but the Preflight, the Review and the Retro.
_Avoid_: agent, subagent, worker, sub-session

**Move**:
One thing the Coding agent does in a Session: a stretch of its own words, or one call of a tool with what came back. A Session is its Moves, in order.
_Avoid_: step, event, span, action, turn

**Home repo**:
The repo a run is started in, whose `factory.json` gives the run its Tracker, its person, its Signal names, its `featureType` and its trusted logins. A run builds in other repos only where their own `factory.json` agrees on these; each repo still sets its own check, setup, Workflows and Model defaults. On GitHub with `tracker.reach` set to `owner`, its owner is the run's reach: a Feature in any repo of that owner builds in the repo it lives in.
_Avoid_: main repo, root repo, primary repo

**Build**:
One piece of a run's work on one Feature in one repo, in one Slot: its build from the Go, or a Pull-check fix, Conflict fix or Feedback round the run starts on its own. Its Sessions and the decisions between them are in the Feature's Logbook. It is Queued, Building, Handed back (it ended with needs info or needs a person), Draft opened, Failed or Stopped; whether the draft was merged is the Feature's Standing, not the Build's. A Feature has many Builds over its life, counted per repo. Not the run, which is the `nightjar` process that holds the Slots.
_Avoid_: run, attempt, job, agent run, retry

**Stuck**:
A Build that is Building but has written no Logbook entry and no log line for a set time, 10 minutes unless the person sets another. A long Build is not Stuck while it moves.
_Avoid_: hung, long-running, slow, stalled

**Costly**:
A Build that is Building and whose running work has spent more than a set share of its cap, 80% unless the person sets another. The work's ended Sessions come from the ledger, and the Session still running is estimated from the token usage its log reports, priced by its model, since its cost is known only once it ends. A Build can be both Stuck and Costly.
_Avoid_: expensive, over budget

**Logbook**:
Every Session Nightjar spent on a Feature, and each decision it made between them, in order. A Review's two axes show as one Review with a line for each axis (its outcome, cost and Session); a skipped axis is logged as skipped, as it has no Session. It stays on the person's machine.
_Avoid_: log, run log, build log, history, timeline, attach, tail

**Retro**:
One Session, started by a person, that only reads: it reads the Sessions of the last 30 days that failed or handed their work back, and proposes changes to the repo's own guidance (its standards, its CLAUDE.md, a skill, a check, `factory.json`) as a Feature file. Nightjar writes that file; a person reads it, makes the Feature, and gives the Go. A Retro works on no Feature and changes nothing.
_Avoid_: retrospective, self-improvement, post-mortem, analysis

**Adapter**:
The piece that connects Nightjar to one Tracker or one Code host, either built in or a module the repo's config names.
_Avoid_: plugin, provider, driver, integration
