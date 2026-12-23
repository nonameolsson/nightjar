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
What a Ticket must hold to be built: its blocking links and its acceptance criteria, and optionally Model and Effort lines that override the repo's defaults, and a Takes line.
_Avoid_: ticket format, template

**Already done**:
The outcome a build Session gives, beside `built` and `questions`, when the branch already does everything its Ticket asks, because an earlier Ticket of the Feature did it. It names the acceptance criteria that hold and where, as its evidence. Nightjar checks the claim: when its own check is green on the branch as it stands, the Ticket counts as built, recorded as a commit with no change in it that carries the usual `Factory-Ticket` and `Factory-Session` trailers, the summary and the evidence. With the check red, the fix rounds run and the Ticket is never marked built on no change.
_Avoid_: skipped, no-op, nothing to do

**Assumption**:
A choice a Session made where its Ticket left the answer open, and built on rather than asking: one plain sentence naming the choice, and why when it is not obvious. It is not a restatement of what was built (that is the summary), and not a question (that is outcome `questions`, which builds nothing). A Session with none reports none. Kept in the Ticket's commit message and listed, by Ticket, in the draft pull request's body.
_Avoid_: decision, judgement call, note, caveat

**Take**:
One build of a Ticket among several from the same commit, each a build Session and its fix rounds, kept on a side branch of its own. A Ticket asks for them with its `**Takes:**` line (`**Takes:** 1` is one build), or gets them from its Workflow's `takes` when it has no line of its own; the green Take that wins the pick (docs/adr/0027) becomes the Ticket's commit, and each other Take stays on its side branch. Among two or more green Takes the judge picks: one read-only Session, run as the Review is, that sees each green Take only as its diff, never the model it ran on, and names the winner with its reason; when it gives no such answer, a fixed rule picks.
_Avoid_: attempt (a failed build's side branch), Try (one Session after a Passing fault), retry (a Fleet action), rival, candidate

**Build order**:
The order a Feature's Tickets are built in: their blocking links, then the Feature's own child order.
_Avoid_: dependency graph, queue

**Frontier**:
A Feature's Tickets that could be built now: each open, ready Ticket whose blockers are closed or already built on the Feature's branch. Only blocking links decide who is on it, never a guess from the files a Ticket touches; when the repo switches it on, the Frontier's Tickets build side by side, each in a Slot of its own.
_Avoid_: ready set, wave, batch

**Blocking Feature**:
Another Feature that one of this Feature's Tickets waits on: the Feature that owns an open Ticket blocking it, or a Feature the Ticket itself is blocked by. The waiting Ticket is built once that Ticket closes, or that Feature does, which is when its pull request merges. Only a Ticket's blocking links are read: a link on the Feature itself blocks nothing, bar a Lone issue's, which is its own Ticket.
_Avoid_: dependency, upstream Feature, parent Feature, prerequisite

**Queue**:
The Features assigned to a person with the Go, oldest first, that Nightjar builds as many at once as the run has Slots.
_Avoid_: backlog, next up

**Shelf**:
The open Features assigned to a person that carry no Signal yet, a stray ready aside: work they could give the Go. An item with no Tickets sits there as a Lone issue would be built.
_Avoid_: backlog, drafts, upcoming, icebox

**Slot**:
One of a run's places for work on one Feature at a time: its build, a Pull-check fix, a Conflict fix or a Feedback round. A run has as many as the person sets, one unless they say more. A Feature holds one, or, when its repo builds a Frontier side by side, one for each of its Tickets building at once.
_Avoid_: lane, worker, runner, thread

### Workflows

**Workflow**:
A named list of Steps that a repo adds to Nightjar's fixed build loop, chosen per Feature. It may also add a prompt to each Ticket's Session, set the model and effort the Feature builds on in place of the repo's defaults, and make the Feature's output a note under `docs/research/` in place of code (`output: "note"`); it never loosens the deny rules.
_Avoid_: Flow, pipeline, process

**Workflow template**:
A Workflow Nightjar ships in `templates/workflows/`, which a repo copies into `factory.json` under `workflows`. A copy, never a reference, so a Nightjar upgrade never changes a repo's Sessions unseen; the Workflows page of `nightjar ui` lists them with a Copy JSON button.
_Avoid_: role, bot, preset, persona

**Step**:
One instruction in a Workflow, given to the Coding agent at a fixed point in a build: after each Ticket, or after all Tickets.
_Avoid_: Stage, phase, hook, task

**Source**:
A named thing in `factory.json` that makes Features with nobody writing them, from a template: a schedule, a signed webhook, or a `botPulls` Source, which reads a dependency bot's red pull requests at a cron time and makes a Feature for each, built on the bot's branch (its `**Base:**` line), or an `alertmanager` Source, which reads firing alert groups at a cron time and makes a Feature for each (ADR 0028). `nightjar intake` runs it; it builds nothing, and makes no Signal unless it has `"go": true`, which gives each Feature a standing Go in its owner's name. Each Feature it makes carries a visible `**Source:**` line and a hidden marker, by which the Tracker finds it again.
_Avoid_: trigger, automation, integration, hook, feed

### Steering

**Signal**:
One of a fixed set of marks a person or Nightjar puts on a Feature or Ticket to steer a build: the Go, ready, working, needs info, needs a person, explore (six in all). Each Tracker shows a Signal in its own way (a label, a tag), under a name the repo configures, and never as a tracker state. Ready belongs to a Ticket: on a Feature, a Lone issue too, it means nothing, and Nightjar treats it as absent.
_Avoid_: label, tag, status (when the generic mark is meant)

**Nightjar mark**:
The mark Nightjar puts on a Feature once a build first takes it, and on each draft pull request it opens, so a person can find the work Nightjar built. It goes under the name the repo configures and never comes off. It is not a Signal: Nightjar never reads it, so deleting it or adding it by hand changes nothing about a build. It is never put on a Ticket, a Sweep, or a pull request Nightjar did not open.
_Avoid_: Hallmark, factory label, managed label, Signal (for this mark)

**Go**:
The Signal by which a person tells Nightjar to build a Feature assigned to them. Its own mark, never shared with a triage role. Nightjar gives it in two places only: a Source with `"go": true` gives it to each Feature it makes, in the name of the trusted owner whose commit put that Source in `factory.json` (docs/adr/0003); and a build that stopped on a passing fault puts back the Go a person gave, as a Pause does, for a Retry (docs/adr/0038-a-passing-fault-puts-the-go-back-on.md).
_Avoid_: ready-for-agent (on a Feature), start, trigger

**Explore**:
The Signal by which a person tells Nightjar to investigate an open issue assigned to them, Feature or not, instead of building it. `factory-explore` by default. Its own mark, never shared with another Signal or a triage role. It starts an Exploration under the same claim as the Go: the issue is assigned to the machine's person and carries the Signal (docs/adr/0033).
_Avoid_: investigate label, agent:explore

**Exploration**:
One sandboxed Session that investigates an issue and posts its findings as one comment: the cause, how to reproduce it, the probable fix and its side effects. Nothing is committed and no pull request opens.
_Avoid_: investigation, spike

**Hand back**:
What a build does when it puts needs info or needs a person on a Feature and stops. The Build is then Handed back. The person's press in the Fleet that does the same is **Take over**: it puts needs a person on a Build's Feature, so it waits on the person as a Hand back does. Stop does the same once it has ended the Build's Session. The Fleet's **Give the Go** is the opposite press: it puts the Go (and takes off needs info and needs a person) so the Feature builds again.
_Avoid_: escalate, flag, needs attention

**Trusted comment**:
A comment on a Feature or Ticket whose author Nightjar trusts, so it reaches the Coding agent. No other comment does.
_Avoid_: approved comment

**Status note**:
The one comment Nightjar keeps on a Feature and rewrites as its build goes on: its state, a headline, its Tickets, its pull request and the Next step. It never notifies anyone; a person who is needed is told by a new comment.
_Avoid_: tracking comment, sticky comment, progress comment

**Merged**:
The state of a Feature whose pull request, one carrying Nightjar's `nightjar-feature` marker, a person merged: its work is on the base, and nothing waits on anyone. The next run that sees the merge on the Code host writes it on the Status note and takes needs info, needs a person, working and the Go off, once per merge; a Feature closed without a merge is not Merged (docs/adr/0048). `nightjar ui` shows it as the Merged Standing.
_Avoid_: done, landed, shipped, completed

**Stranded**:
A Feature whose latest Build on this machine was taken and never let go (its run put working on and never took it off), that no live process holds, while the Tracker still shows it working (the Go beside working counts: a Pause that died between putting the Go back and taking working off), a Building or Paused Status note, or no Signal (the Go without working is not: the run takes it in as work). A run takes in its machine's Stranded Features before it takes any work: each gets needs info, a Status note headline saying the run that took it ended without an outcome, and a comment naming the last reason the Logbook recorded and that nothing was pushed. A Feature another machine took is never Stranded here. `nightjar ui` shows one in Waiting on you and writes nothing (ADR 0024).
_Avoid_: orphaned, lost, zombie, stale

**Cause**:
Why Nightjar handed a Feature, or a Ticket, to a person: one of a fixed list, each with a label and a one-sentence move, that the build records where it hands the Feature back, from what it knows there, and never reads from the reason's text afterwards. It goes on the `needs-info` event in `status.json`, on the Logbook's `handed` and `fault` entries, and in the Status note, and the page shows its label as a Waiting on you card's headline and groups Today's Your move into families of Cause by the kind of move (answer or decide; fix the code; fix the machine; held for safety; unknown last), `CAUSE_FAMILIES` in `src/cause.ts`. A pull request in Your move takes its Cause from the Code host's facts: merge conflict, else Pull checks red, else changes requested; one whose Feature carries needs info or needs a person takes its hand-back's Cause. The values: question to answer (the Preflight's questions, a Ticket's), out of reach (the Preflight's answer, a Feature or Ticket Nightjar cannot build as it stands: a Session that changed no file, a Session's budget, an unbuildable Workflow, Base or Repo line), Ticket to fix (a Ticket, or a Lone issue, whose body fails the Ticket contract: nobody asked a question, so the fix is an edit of the body), Review not satisfied, check failed (the repo's check still red after its fix rounds), Pull checks red, merge conflict (also a branch a person pushed to first), changes requested, note to read (a Workflow's note), machine problem (setup, a git or signing error, a check that could not run, a Session's lasting failure), passing fault (the network, an overloaded or unreachable service; a build's only once its Retries ran out), Stranded, tripwire (a Tripwire held the Feature), secret found (the Code host refused the push for a secret it found), and unknown, for a hand-back from before Causes were or a fault Nightjar cannot place. `src/cause.ts` holds each one's words, which `@nonameolsson/nightjar/run` exports. A hand-back can ask several moves, each a Hand-back step with a Cause of its own; the first step's Cause is the hand-back's, and the one the Signal, Today's family and Your move go by (ADR 0062).
_Avoid_: reason (the recorded text), category, kind

**Hand-back step**:
One move a hand-back asks of a person, with its Cause and what it points at: a Review's issues to settle, a Tripwire's file and content id, the Ticket a check went red after, a Workflow's note. A hand-back records its steps in a fixed order, `STEP_RANK` in `src/cause.ts`: questions first (a Review's Choices, the Preflight's questions), then holds for safety (a Tripwire, a secret found), then everything else to read or fix. The first step's Cause is the hand-back's. A hand-back that recorded none, as one from before steps were, reads as one step of its Cause. Called a step where a Workflow's Step is not meant.
_Avoid_: Step (a Workflow's), task, action, todo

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

**Overage**:
What a Claude login is billed past its plan once a Usage limit window is full, where the plan allows it. Nightjar pauses before it spends there unless the person's own config says `useOverage: true`, and the page says so while it does.
_Avoid_: extra usage, pay-as-you-go, overflow
**Rate limit**:
How many requests the Tracker or the Code host takes from one person's login in a window, set by the host and not by Nightjar, such as GitHub's 5,000 an hour. Everything signed in as that person spends against it: the run, `nightjar ui`, `intake` and the person's own use of `gh`. Once it runs out the host refuses every request until a time it names, and the run Pauses until then. GitHub's secondary rate limit (too many requests too fast) names no time, so the run Pauses for a minute, then two, doubling on each such limit up to the usual Pause length.
_Avoid_: quota, throttling, API limit, usage limit (that is the Claude login's)

**Pause**:
The whole run waiting, taking no new work, until a limit it reached resets. Sessions already running finish, and a Feature keeps its Go. A Pause is neither a failure nor a hand-back to a person, and it always says which limit, whose, and when it goes on.
_Avoid_: stop, stopped, blocked, waiting, throttled

**Retry**:
A build that stopped on a passing fault (the network, an overloaded or unreachable service), tried again by the run on its own: the Go goes back on, the Status note says Paused until the next try with the Cause passing fault, a comment says which try it was (`1 of 3`) and when the next one is, and the run takes the Feature again no sooner than that. The waits grow (5, then 15 minutes). The third passing fault in a row hands the Feature back with needs info and the Cause passing fault; a build that ends any other way starts the count again. The count and the next try are kept in the Feature's local Logbook, so a restarted run on the same machine keeps them (docs/adr/0038-a-passing-fault-puts-the-go-back-on.md). Only the one Feature waits, not the run, so it is no Pause; a Session's own tries inside a build are not Retries either.
_Avoid_: re-run, backoff, Pause (the whole run waits in one)

### The page

**Fleet**:
The view of `nightjar ui`, beside the Board, the Table and the Overview, that lists the person's Features still in play across every repo their run builds in on their own machine (a Feature whose latest Build opened its draft, or whose draft merged, is settled and has left it, as is one whose issue is closed on the Tracker, as completed or as not planned, once its latest Build Failed, was Handed back or Stopped; one still building or queued stays, so it can be Stopped, and one the page cannot tell is closed stays too), one line per Feature on its repo's shelf with its Builds beneath, those that need them first, so they can find and act on a stuck or failing one at a glance. It shows each Feature's Standing and never moves a Tracker state.
_Avoid_: fleet view, control room, dashboard, runs view

**To look at**:
The Fleet's count of its Features in play that want the person now, which its health strip shows beside Waiting on you's amber diamond and the sidebar shows as a plain number on its Fleet entry and its repos, and whose lines it washes and lists first: each that waits on the person as Today's Your move counts it (its Standing is Waiting on you, which a Stop or a Take over puts it in, or its pull request asks more of the person than a review), each whose latest Build Failed and is not back in the Queue or building, and each whose latest Build is Stuck or Costly. Where the page cannot place a Feature, a Failed, Handed back or Stopped Build counts. It is not the run header's "your move", which is the one count of what needs the person: to look at adds Stuck and Costly Builds and a Failed one of a Feature the page cannot place, and leaves out what the Fleet does not list (a Feature whose draft opened, whose issue is closed on the Tracker, or that has no Build on this machine). A closed Feature has left the Fleet, so it is not counted.
_Avoid_: need you, needs attention, attention, problems, alerts

**Standing**:
Where a Feature stands in its life, as the page works it out by one rule from its latest Build, its Signals and its pull request. A Feature has exactly one Standing at a time, and each Standing has one Mat. A Feature with needs info or needs a person whose pull request the Code host says is open stands in Pull request, not Waiting on you, and waits on the person there (docs/adr/0039). The Fleet's phrase after a Standing, such as "it has the Go", says which part of the rule chose it; a Feature the rule places on no Mat reads Not on the Board, with why. A Build's state says how one piece of Nightjar's work ended, not where the Feature is.
_Avoid_: status, stage, phase, column, state

**Mat**:
One Standing's group of Features on the `nightjar ui` Board (Shelf, Queue, Building, Waiting on you, Pull request, Merged), under its name and a count.
_Avoid_: column, swimlane

**Today**:
The view `nightjar ui` lands on: three bands in order, Your move (what waits on the person, in a family for each kind of Cause, one row a Feature: its Cause's icon, its title, the Cause's label and move, and its action), Building (the builds in flight and the Queue), and Done since you left (each Feature whose pull request opened or merged since the person last had the page in view, a window that moves on by itself).
_Avoid_: home, dashboard, morning, overview (the Overview is another view)

**Your move**:
What the build left to a person, in two places. On `nightjar ui` it is Today's first band. On a draft pull request it is the box under the body's first line, GitHub's `> [!IMPORTANT]` alert that opens `**Your move**`: one line for each thing the build left to a person (a Tripwire, a person's Review issue with its recommended Choice, an unverified criterion, a red check, Base failures, waiting Tickets, a Workflow's note, a pause), each linking to where to act, then how to hand the Feature back. A build that left nothing has no box. It adds no Signal. On Azure Repos the box is a plain blockquote.
_Avoid_: to-do, action items, checklist

**Egg**:
One Ticket's status mark on the Board: built, building, needs a person, or not started.
_Avoid_: dot, pip, bar

**Steps bar**:
A row of segments beside a Feature's Eggs, on its Board card and its Table row: one per stage of its latest build, in the loop's order (Preflight, Tickets, Steps, Review, Review rounds, Pull checks, Feedback), each marked passed, passed after a retry or a round, failed, running, stopped the build, not reached or not needed. The Preflight is its first stage, shown only on a build it ran in: its answer buildable is passed, questions and out of reach are stopped the build (a shape of its own, as it is no failure), and no answer is failed, though the build went on. The Review stage reads a Review's two axes as one Review, so it is passed only when the last Review approved on every axis that ran; a Review that asked for changes leaves it failed, and one that approved after a Review round is passed after a round. It is read from the ledger lines of that build, so a hard build shows without opening it; a Feature the Preflight stopped has no pull request or failure to read, so its bar is read from its last Sessions.
_Avoid_: pipeline, progress bar, timeline, stepper

**Workflow map**:
One Workflow's drawing on its own page of `nightjar ui` (`/workflows/<name>`, opened from the Workflows page's ledger at `/workflows`): the fixed build loop in the order a build reaches it (Preflight, the Tickets, the Steps at their points, the Feedback round, the Review and its rounds, the draft pull request, then the Conflict fix, the Pull-check fix and Publish), with brackets that carry the Steps bar's stage names, and where a person comes in (the Go, a standing Go from a Source, a trusted request for changes at the Feedback round) and where the build hands the Feature back (needs info, needs a person), each exit with its causes. One per Workflow in the checkout's `factory.json`, the `defaultWorkflow` marked, and a "No Workflow" map when no `defaultWorkflow` is set. It shows what a build will do, never how one went.
_Avoid_: pipeline, flowchart, diagram, catalog, timeline, build plan

**Measures**:
The view of `nightjar ui` that says how well the factory worked over the last 7, 30 or 90 days, each figure beside the same number of days before: what was lost or reworked first, then the merged pull requests, Autonomy, what a pull request cost and how long it took, where the money went, and how the Builds from the Go flowed. It reads `.factory/`, asks the Code host only which pull requests merged and whose commits they hold, and changes nothing. The Overview keeps one line of it.
_Avoid_: metrics, stats, analytics, dashboard, insights

**Autonomy**:
The share of a period's merged pull requests whose commits are all Nightjar's. A commit is Nightjar's when its message carries a `Factory-` trailer, as every commit Nightjar makes does, so a merged pull request with even one commit a person added counts against it. It is read from the Code host, so it shows only where the Code host can say which pull requests merged.
_Avoid_: automation rate, hands-off rate, success rate, merge rate

### Where things are

**Tracker**:
The system that holds Features, Tickets, Signals and comments, such as GitHub Issues or Azure DevOps Boards.
_Avoid_: board, backlog, issue system

**Code host**:
The system the Feature's branch is pushed to and its draft pull request opened on, such as GitHub or Azure Repos. Set independently of the Tracker.
_Avoid_: repo host, forge, remote

**Nightjar App**:
The GitHub App, owned by a person or their organization, that Nightjar acts through, so its comments, reviews and drafts are not the person's own. The person still gives the Go (docs/adr/0051).
_Avoid_: bot, bot account, Nightjar account, machine user

**Rate limit**:
A Tracker's or Code host's refusal to answer any more requests until a time it names. It pauses the run; it is never a fault in the Feature.
_Avoid_: throttle, quota error, API limit

**Pause**:
The run taking no new work until a time, on the day's spend, the plan's usage limit, a Rate limit, a key that would bill per token, or a Claude login that failed to authenticate. The Features it was building keep the Go and their branches. No wait mends a login that failed, so `--watch` ends on that one instead of waiting.
_Avoid_: hold, suspend, wait, throttle

**Check**:
The repo's own command, `check` in `factory.json`, that Nightjar runs outside the sandbox after each piece of work; a red one gets fix rounds, unless its only failing tests are Base failures, which pass it, and a Ticket whose check stays red stops the run.
_Avoid_: CI, tests, gate (the gate is how its output is read)

**Quick round**:
A Session that resumes the Session of the work it mends when the repo's quick command (`quickCheck` in `factory.json`, a fast typecheck or lint) is red after it, run before the check, which does not run that time. It counts toward the work's money cap but not toward its fix rounds; the work gets at most 2, and after them the check runs anyway.
_Avoid_: lint round, static fix, pre-check

**Fix round**:
A Session that resumes the Session of the work it mends while the check is red, given the check's report. The work gets a set number of them within its money cap, and they stop early when one leaves the same failure as the round before.
_Avoid_: retry, repair, CI fix

**Flake re-run**:
The check run once more on the same commit, before the first fix round of a piece of work, when the check is red on failing tests and none is in a file the Feature's branch changed against its base. It is the whole check, never a single test, and always on the Feature's commit. A green re-run passes the check: the Logbook records the tests as flaky, the draft lists them, and no fix round is spent. A red one goes on to the Base run.
_Avoid_: retry, rerun of a test

**Base run**:
The check run once on the base commit a Feature's branch holds, apart from the Feature, after a red Flake re-run whose failing tests are all outside the change. One Base run serves every Feature and Ticket on that base commit. The tests it fails are that commit's Base failures; the Feature's failing tests the base passes are the Feature's own, and get fix rounds.
_Avoid_: baseline, main check, control run

**Base failures**:
The failing tests the Base run shows on one base commit. A check whose only failing tests are Base failures passes without a fix round, but the Feature is not complete while any remain: its draft lists them, and it builds on until a later base runs green. A base that has Base failures is told to a person once per repo, not once per Feature.
_Avoid_: known failures, pre-existing failures, main failures, red base (as a noun for the tests)

**Report Feature**:
The one Feature per repo that tells a person the base is red: made by Nightjar through the Tracker's `createFeature`, with no Go and no Signal, carrying the hidden marker `<!-- nightjar:base-red -->`, found again by that marker and rewritten as the base commit or the failing tests change. Its body names the base commit, the Base failures and what the Code host's checks say of that commit. It is closed when a Base run on the base branch's head is green, unless it carries the Go (a person's Feature then).
_Avoid_: alert, base-red issue, base report

**Proof run**:
The test files a Ticket added or changed, run on the base commit its branch holds once its check is green, outside the sandbox, in the base worktree the Base run uses, with the Feature's support files copied in. Each file comes out proven, not proven or not run, and the draft's Proof section shows beside it the acceptance criterion the Ticket's Session says it shows, when it named one that is the Ticket's (kept as a `Factory-Test` trailer on the Ticket's commit). It needs `tests` in `factory.json`, and it stops no build: it changes no Signal and no Publish. It reaches the Review in one way: an acceptance criterion the Spec axis calls met, where every file the Proof run shows beside it is not proven, counts as unverified, as one the axis calls unverified does. Either becomes an `agent` issue that holds the verdict and goes to a Review round, and a decline reaches the person like any declined issue.
_Avoid_: baseline test, mutation test, test validation

**Proof round**:
The Ticket's Session resumed once, after a Proof run that left a test file not proven, with those files and the Proof run's output: it makes each file fail on the base, or says why it cannot. A round that changed files gets the quick command, the check and its fix rounds, then the Proof run once more. A Ticket gets at most one; it counts toward the Ticket's money cap, not its fix rounds, and none starts when the cap or the day's limit leaves no room. A round that gives up or leaves the check red is undone, and the Ticket commits its work from before it.
_Avoid_: test round, proof fix

**Proven**:
A test file whose command fails on the base with a failing test named in the file: it shows what the Feature changed.
_Avoid_: verified, validated

**Not proven**:
A test file whose command passes on the base: it passes without the Feature's change, so it shows nothing of it. One still not proven after the Proof round keeps the reason the Session gave.
_Avoid_: weak test, useless test

**Not run**:
A test file the Proof run could not judge: its command failed on the base with no failing test named in it (it did not load, the runner crashed), could not run, or `setup` failed there. A file whose command ran it with other files and failed naming nothing in it is first run again alone, and is not run only when that run fails with no failing test named in it too; passing alone, it is not proven. It is never counted as proof.
_Avoid_: skipped, errored

**Pull checks**:
The checks the Code host runs on a draft pull request's head commit, in its own environment, apart from the repo's check. They can fail where the repo's check passed.
_Avoid_: CI, pipeline, status, build

**Pull-check fix**:
A Session that fixes the failed Pull checks on Nightjar's own draft pull request, resuming the Session of its head commit, landed as one commit. It runs under `--watch` where the repo turns it on, a set number of times, and stops for good once a person engages.
_Avoid_: CI fix, autofix, red fix

**Conflict fix**:
A Session that resolves the merge conflicts between Nightjar's own draft pull request and its base, after Nightjar merges the base into the Feature's branch, landed as one merge commit. It runs under `--watch` where the repo turns it on, before a Pull-check fix, and stops for good once a person engages. A branch that is only behind its base gets none: the next build run's Base merge takes the base in.
_Avoid_: rebase, sync, update branch, merge fix

**Base merge**:
The merge of the base into a Feature's branch that a build run makes before its first Ticket, when the branch is behind the base: a clean one is one commit with a `Factory-Base` trailer naming the base commit, pushed with the run's next push (a branch with no commit of its own is fast-forwarded to the base with no commit); one that would conflict is undone, and the run builds on the branch as it stood, the conflict left to a Conflict fix. It runs on the Go alone, draft or none, engaged or not; a revisit pass never makes one, and it is never a rebase (docs/adr/0034).
_Avoid_: sync, update branch, catch-up (the merge of a merged pull request's base, docs/adr/0017), rebase

**Feedback**:
What a person or a check said on a Feature's draft pull request that Nightjar may answer: a review comment, on a line or in the conversation, a review with a body, or a failed check on the head commit. Its id carries its kind (`comment:123`, `review:45`, `check:678`). Feedback from an author Nightjar does not trust never reaches the Coding agent, and Nightjar's own words, which end with its footer, are never feedback. A comment in a resolved Review thread is not Feedback, the one that starts the thread and every reply in it, unless it is a trusted reply that picks a Choice. Who resolved the thread does not matter: a thread a later Review resolved counts as one a person resolved, as the host does not say which. Reopen the thread and its unanswered comments are Feedback again. It is answered once a `Factory-Feedback` trailer on the branch names it.
_Avoid_: review notes, PR comments, change requests

**Feedback round**:
A Session that answers the unanswered trusted Feedback on a Feature's open draft pull request, run before the review when the Feature gets the Go again, or under `--watch` and `--once` with no Go when a trusted reviewer requested changes since the branch's last `Factory-Feedback` commit, or once a person picked a Choice on every person's issue of the last Review. Such an automatic round's commit names the request, or the last pick, in a `Factory-Feedback-Asked` trailer; a pull request gets 5 of them, and after that only a Go starts another round. It goes through the check and its fix rounds and lands as one commit whose `Factory-Feedback` trailer names the Feedback it answered, and Nightjar replies to each one with that commit. A round that fails is thrown away, and the Feature gets needs info; one that changes no file fails, unless every piece it answered is a pick of a Choice.
_Avoid_: review round, PR fix, follow-up

**Preflight**:
The Session, before a Feature's first Ticket is built, that reads the Feature, its Tickets and the repo, changes no file, and says whether the Feature can be built in the sandbox: buildable, questions, or out of reach with a reason. Questions give the Feature needs info, and out of reach gives it needs a person. It is off unless the repo switches it on, runs again on each Go until it once says buildable, and when it gives no answer the build goes on. `nightjar preflight` runs it on demand, before the Go, whether or not the repo switches it on: it changes no Signal and posts no comment, and a buildable it says counts for the next build on that machine.
_Avoid_: pre-check, feasibility check, triage, gate

**Verifier**:
The Session, before the Review, that never saw the build and writes a spec for each acceptance criterion a test can show, from the Tickets alone, and the runs Nightjar makes of those specs. Nightjar runs each spec itself, outside the sandbox, on the base commit and on the branch, then throws it away: red on the base and green on the branch is met, green on both is not verified, red on the branch is not met (unless the spec failed to load there, which is not verified), and a criterion with no spec (prose, or a check that needs a running app) is not verified, which is no failure. A not met criterion keeps the Review's verdict at changes and goes to a Review round as an issue. The draft's Review section names each spec and its result beside its criterion. It is off unless the repo switches it on, and it needs the repo's `tests` to run a spec (ADR 0058).
_Avoid_: spec writer, test generator, acceptance tester, QA

**Review**:
What reads the Feature's whole diff after the last Ticket and the Steps, on two axes at once: **Standards** and **Spec**, each a Session of its own that starts fresh, with its own cap and retry, so neither colours the other. Each axis lists the issues it found, each naming its axis and whether it is a Session's to fix (`agent`) or a person's to settle (`person`, a decision or a trade-off). The Spec axis also answers each acceptance criterion of each Ticket (met, not met, or unverified), shown as a checklist. Nightjar, not a Session, gives the verdict: approve exactly when both axes finished, found no issue and left no criterion not met, else changes; a skipped Standards axis holds nothing back. The pull request shows the two axes side by side. It is on unless the repo switches it off. Its findings are never Feedback.
_Avoid_: self-review, AI review, code review (when Nightjar's own is meant)

**Standards**:
The Review's axis that holds the diff to the repo's rules as the base branch has them: its standards file (`review.standards`, `CODING_STANDARDS.md` when there is one), `CLAUDE.md`, `AGENTS.md` and the `rules` file. It never sees the Feature or its Tickets, so it judges the code, not the intent. It is skipped, and starts no Session, when the base branch has none of those files.
_Avoid_: lint review, style review, conventions check

**Spec**:
The Review's axis that holds the diff to the Feature and its Tickets: does the code do what they ask, correctly, with nothing they rule out, and is that behaviour tested? Bugs are its concern. It is given none of the rules, which are Standards'.
_Avoid_: intent review, correctness review, acceptance check

**Review thread**:
A thread on a line of the draft pull request that Nightjar starts for one issue of a Review. A person's reply in it is Feedback while the thread is open; once it is resolved, by a person or by Nightjar, a plain reply in it is not. A later build's Review resolves the earlier Review's threads, except one a person has replied in, which stays open until a person resolves it.
_Avoid_: review comment (that word is GitHub's), inline finding, annotation

**Choice**:
One of the 2 to 4 ways a Review offers to settle a person's issue, each a label and what follows from it, lettered **A** onward with the one the Review recommends always **A**. A person picks one by replying with its letter first (in the Review thread, or `N` and the letter for a `Decision N` comment on an issue with no line), the rest of the reply a note; a pick is Feedback, and the latest trusted pick on an issue wins until a Feedback round answers it. Once every person's issue of the last Review has a pick, a Feedback round starts with no Go; a round of picks alone may change no file. An issue whose pick a Feedback round answered is settled: every later Review, of any later build, is told it with the Choice picked and the note, and does not raise it again, and the pull request body lists it under Settled with the Choice, who picked it and the commit that acted on it, not under Still open (ADR 0020).
_Avoid_: option, answer, vote, pick (as a noun)

**Review round**:
A Session that answers the Review's issues a Session should fix on a complete Feature before the draft pull request opens, after which the Review runs again. It is never given a person's issues, and a Review with only those runs none. It may decline an issue with a reason, which the next Review sees. A build gets a set number of them; what the last Review still asks for, a person's issues too, is shown on the pull request, and the Feature gets needs a person.
_Avoid_: review fix, self-fix, second pass

**Open issue**:
An issue the last Review of a build raised that no Review round or Feedback round answered, with its axis and whether a Session should fix it or a person must settle it. A Feature handed back because its Review still asks for changes waits on its Open issues; the draft pull request lists them under Still open, and `nightjar ui` shows them as they stood when the build handed the Feature back.
_Avoid_: finding, leftover, remaining issue, still-open item

**Tripwire**:
A change that no Ticket or the Feature asked for to a guarded file or pattern, such as the check's own config, a workflow, `factory.json`, a rules file the Review reads, or an added line that skips a test, found by Nightjar's code and never by a Session. It refuses nothing: the draft opens and the Review runs, but the Feature gets needs a person and is not Published while one holds (ADR 0050).
_Avoid_: guard, unasked change, red flag, safety check

**Publish**:
Nightjar taking its own draft pull request out of draft, where the repo lets it: once the Feature is complete, its last Review approves, no Tripwire holds it, its Pull checks are green and no person has engaged. A Tripwire is lifted by the Feature or a Ticket naming its file; while one holds, the hidden mark the build writes in the body says so and Publish leaves the draft. Nightjar never turns a pull request back into a draft, and never merges one.
_Avoid_: ready, mark ready, undraft (ready is a Signal)

**Evidence**:
The screenshots Nightjar takes of the app a Workflow's `serve` runs, once a Feature's Tickets are built and checked and before its Review, which the Spec axis of the Review reads and the draft pull request shows (on GitHub through an evidence branch, `factory-evidence/<name>`, never the Feature's branch; on Azure Repos as attachments of the pull request). It is advisory, like a Step: a screenshot not taken is listed with its reason, and no Signal changes.
_Avoid_: proof, artifacts, preview

**Coding agent**:
The program that builds one Ticket in the Feature's worktree, in a Session Nightjar starts and ends; today only Claude Code. It edits files and runs the commands it is allowed, and never commits, pushes or touches the Tracker: Nightjar does that.
_Avoid_: bot, AI, model, worker

**Session**:
One run of the Coding agent on one piece of work: the Preflight, a Ticket's build, a Quick round, a fix round, a Step round, a Pull-check fix, a Conflict fix, a Feedback round, an axis of the Review, a Review round, a Retro or a Survey. Nightjar starts and ends it; a Quick round or a fix round resumes the Session of the work it fixes, where that Session still exists.
_Avoid_: run, conversation, chat, job, trace

**Passing fault**:
How a Session ends when the fault says nothing of its work: the model overloaded, a server error or a network fault on the way to it, or the Coding agent failing to start. The work gets another **Try**, a Session of its own, from the same starting point after a wait, three Tries in all while its money and minutes allow; a Session that ran out of money, or failed any other way, gets none.
_Avoid_: passing failure, passing reason, transient error, retry

**Session runner**:
What runs one Session of any kind of work, from its Session id to its ledger lines (`src/session-runner.ts`). A Session that ends on a Passing fault (an overload, a 5xx error or a network fault, or `claude` not starting) gets another Try from the same starting point, after 30 seconds and then after 2 minutes, three Tries in all, while the work's money and minutes leave room after the wait. Each Try is its own ledger line. The Coding agent below it stays one call, one Session.
_Avoid_: retry helper, retry loop, session manager

**Helper**:
A named piece of work the Coding agent may hand off inside a Session, with its own instructions, tools and model. It stays inside that Session's sandbox and deny rules, and what it spends counts against the Session's budget. Nightjar ships some, and a repo adds its own, which reach every Session but the Preflight, the Review, the Retro and the Survey.
_Avoid_: agent, subagent, worker, sub-session

**Transcript**:
Everything the Coding agent said and did in one Session, in order, as it wrote it: its words, its Tool calls and what came back. A Session has one Transcript, and it stays on the person's machine.
_Avoid_: Session log, log, stream, trace, what the Coding agent did

**Passage**:
One stretch of a Transcript: what the Coding agent said, then the Tool calls it made before it next spoke. A Transcript is its Passages, in order; Tool calls made before the Coding agent first spoke are a Passage with no words.
_Avoid_: move (a move is whose turn it is to act, as in Your move), step, turn, event, entry

**Tool call**:
One use of a tool by the Coding agent in a Session (a command it runs, a file it reads or edits, a Helper it hands work to), with what came back. A Tool call fails when its tool reports an error.
_Avoid_: tool use, action, command (a command is what a Tool call of Bash runs)

**Failure class**:
What kind of failure a failed Tool call was, read without AI from its tool, its input and its result alone: one of a fixed list, `sandbox` (refused by the sandbox), `not allowed` (refused by the Coding agent's permissions), `edit missed`, `not found`, `check red`, `command failed` and `other`. A failure that matches no pattern is `other`, never a guess. It is only read and shown: the build loop never reacts to it.
_Avoid_: error type, failure kind, failure reason, cause

**Recovered**:
Said of a failed Tool call when the Session worked past it: a later Tool call of the same kind on the same target succeeded (the same file after a missed edit or a missing file, any passing check after a red one, the same command), or, after one refused by the sandbox or not allowed, the Session's next Tool call of the same kind succeeded. A failure in the Session's last Passage is never Recovered, and neither is one with nothing after it yet while the Session runs. A failure that was not Recovered is the one that mattered.
_Avoid_: fixed, resolved, retried, harmless

**Home repo**:
The repo a run is started in, whose `factory.json` gives the run its Tracker, its person, its Signal names, its `featureType` and its trusted logins. A run builds in other repos only where their own `factory.json` agrees on these (the `featureType` and trusted logins without regard to case, the logins in any order); each repo still sets its own check, setup, Workflows, Model defaults and `codeHost.trustedChecks`, which belong to its own Code host. On GitHub with `tracker.reach` set to `owner`, its owner is the run's reach: a Feature in any repo of that owner builds in the repo it lives in.
_Avoid_: main repo, root repo, primary repo

**Build**:
One piece of a run's work on one Feature in one repo, in one Slot: its build from the Go, or a Pull-check fix, Conflict fix or Feedback round the run starts on its own. Its kind is what started it, so a Feedback round inside a build from the Go is part of that Build. Its Sessions and the decisions between them are in the Feature's Logbook. It is Queued, Building, Draft opened, Handed back (it ended with needs info or needs a person, or a person pushed to its branch first), Failed, Stopped (a person stopped it, from the Fleet or the terminal, and nothing else) or Paused (a Pause ended it); whether the draft was merged is the Feature's Standing, not the Build's. Throwing away a Ticket's or a round's work never ends a Build by itself. When more than one thing ends it, a fault makes it Failed, then a Stop makes it Stopped unless a draft opened or a fix pushed after it (a Review stopped with Ctrl-C still opens the draft), then the last of the others counts. A Build that started and never ended, with no live process holding it, is Failed until a run takes in its Stranded Feature, which makes it Handed back. A Feature has many Builds over its life, counted per repo. On `nightjar ui`, each card of a Feature with a Build says its latest one on a **Last Build** line, its mark and state, linked to that Build in the Logbook. Not the run, which is the `nightjar` process that holds the Slots.
_Avoid_: run, attempt, job, agent run, retry

**Stuck**:
A Build that is Building but has written no Logbook entry and no Transcript line for a set time, 10 minutes unless the person sets another. A long Build is not Stuck while it moves.
_Avoid_: hung, long-running, slow, stalled

**Costly**:
A Build that is Building and whose running work has spent more than a set share of its cap, 80% unless the person sets another. The work's ended Sessions and rounds come from the ledger, and the run still in flight is estimated from the token usage its Transcript reports since the Transcript's last result (a Quick or fix round resumes a Session, whose earlier runs are in the ledger already), priced by its model, since its cost is known only once it ends. A Build can be both Stuck and Costly.
_Avoid_: expensive, over budget

**Logbook**:
Every Session Nightjar spent on a Feature, and each decision it made between them, in order. A Review's two axes show as one Review with a line for each axis (its outcome, cost and Session); a skipped axis is logged as skipped, as it has no Session; each Review round is logged with how it ended and the issues it declined, each with its reason. It stays on the person's machine.
_Avoid_: log, run log, build log, history, timeline, attach, tail

**Case file**:
Everything Nightjar knows about one Feature, as one Markdown document in fixed sections, made to paste into a conversation when the Feature is stuck: where it stands, its Logbook, the last gate report, refused Tool calls, the end of its failed Sessions' Transcripts, faults, cost, its worktree and branch, what the Tracker and the Code host say (the Feature's Signals and Status note, Nightjar's comments, each Ticket, the pull request and its commits), and versions. Tokens and the home folder are taken out of it, and it is capped in size. `nightjar diagnose` makes it; it is never posted anywhere.
_Avoid_: report, dump, bundle, diagnostics, debug info

**Retro**:
One Session, started by a person, that only reads: it reads four sources of the last 30 days, the Sessions that failed or handed their work back, the issues the Review raised and how each ended, the Preflight's questions and out-of-reach reasons, and the Corrections, labels each piece of that evidence with a category (Ticket gaps among them, for what a Feature or its Tickets lacked), and proposes changes to the repo's own guidance (its standards, its CLAUDE.md, a skill, a check, `factory.json`) as a Feature file. Gaps only Nightjar could close go in that file's For Nightjar section, never in a Ticket. Nightjar writes that file, opening it with whether the last Retro whose Feature merged helped (its categories counted before the merge and after), and records what the Retro found in `.factory/retros/`, whether it proposed a change or not; a person reads the file, makes the Feature, and gives the Go. A Retro works on no Feature and changes nothing.
_Avoid_: retrospective, self-improvement, post-mortem, analysis

**Survey**:
One Session, started by a person, that only reads: it measures the repo from git, reads the code and its decisions, and ranks up to five refactors of code that is hard to change, each a candidate with a Feature file of its own. Nightjar writes the top one as the plan file and keeps them all in the Survey's file; a person picks one, makes the Feature and gives the Go. A Survey works on no Feature and changes nothing.
_Avoid_: architecture review, audit, scan, analysis

**Correction**:
A person's commit on a draft pull request Nightjar opened, or trusted Feedback a Feedback round answered on one, once the pull request merged; what the Retro reads beside the failures. A picked Choice is a decision, not a Correction.
_Avoid_: fix-up, human edit, rework

**Adapter**:
The piece that connects Nightjar to one Tracker or one Code host, either built in or a module the repo's config names.
_Avoid_: plugin, provider, driver, integration

**Article**:
A Markdown page of the user's docs in `docs/articles/`, shown on GitHub and on the docs site. Its index, `docs/articles/README.md`, lists every Article under a group heading; `docs/ticket-contract.md` and `docs/custom-adapters.md` stay where they are and are read as Articles too.
_Avoid_: guide page, doc page, post

**Learn**:
The Articles that each teach one idea a user must hold, in the order a reader needs them: the home of what an idea is and why it exists.
_Avoid_: concepts, explanation, overview

**Handbook**:
The Articles as `nightjar ui` shows them at `/handbook`, read from the copy installed with Nightjar: its own sidebar holds the way back to the page the person came from, every Article by its index's groups, the open Article's sections, and Search, the docs site's own (ADR 0045). Its index page is titled Handbook there, one name for the place its sidebar link opens.
_Avoid_: help center, docs page, manual

**How this works**:
The box a page's **?** button opens: what that view or page is for, the first sentence of its section of an Article, a link to each part under that section, and Read more, which opens the section in the Handbook. Read from the Articles, never written apart from them; the page explains none of its marks in place (ADR 0045).
_Avoid_: help, tooltip, Key, legend

**Changelog**:
`CHANGELOG.md` at the repo root, shipped with Nightjar: what each release added, improved and fixed, as one Changelog entry per Feature, newest first. The docs site and `nightjar ui` show it grouped by release, Unreleased first (ADR 0057).
_Avoid_: release notes, history, news, what's new

**Changelog entry**:
One Feature's `##` section of the Changelog, written in the Feature's own pull request: a heading of its date, its kind (Added, Improved or Fixed) and its name, a one-sentence lead, one to five sentences more, and an optional line pointing to the Feature and its decision. The release workflow adds its `Version:` line when a release ships it; until then it is Unreleased, and once it has one it is never edited. `docs/agents/changelog.md` is the rule for writing one.
_Avoid_: changelog item, note, release note, change
