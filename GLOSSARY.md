# Nightjar

A command-line tool that builds a repo's Features with nobody at the keyboard: it reads Tickets from a Tracker, has a Coding agent build each one, and opens one draft pull request per Feature on a Code host.

## Language

### Work

**Feature**:
The tracker item that holds a spec and that a person gives the go to build. A role, not a tracker type: in Azure DevOps it may be a Feature, an Epic or a Product Backlog Item. It builds in exactly one repo, which its `**Repo:**` line names where the person's run builds in more than one.
_Avoid_: parent issue, epic, story

**Sweep**:
The tracker item one level above a **Feature** that holds one change meant for many repos: the repos in its `**Repos:**` line, and the **Tickets** each gets. It is never built itself: when the person asks, Nightjar makes one ordinary Feature under it for each repo (ADR 0023).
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
The outcome a build **Session** gives when the branch already does everything its **Ticket** asks. It names the evidence, and the Ticket counts as built only when Nightjar's own **Check** is green.
_Avoid_: skipped, no-op, nothing to do

**Assumption**:
A choice a **Session** made where its **Ticket** left the answer open, and built on rather than asking. It is neither a summary of the work nor a question.
_Avoid_: decision, judgement call, note, caveat

**Take**:
One build of a **Ticket** among several from the same commit, each on a side branch of its own. One green Take is picked and becomes the Ticket's commit (ADR 0027).
_Avoid_: attempt (a failed build's side branch), Try (one Session after a Passing fault), retry (a Fleet action), rival, candidate

**Build order**:
The order a Feature's Tickets are built in: their blocking links, then the Feature's own child order.
_Avoid_: dependency graph, queue

**Frontier**:
A **Feature**'s **Tickets** that could be built now: open and ready, with every blocker closed or already built on the Feature's branch. Only blocking links decide, never the files a Ticket touches.
_Avoid_: ready set, wave, batch

**Blocking Feature**:
Another **Feature** that one of this Feature's **Tickets** waits on, through the Ticket's blocking links. A link on the Feature itself blocks nothing, except on a **Lone issue** (ADR 0007).
_Avoid_: dependency, upstream Feature, parent Feature, prerequisite

**Queue**:
The Features assigned to a person with the Go, oldest first, that Nightjar builds as many at once as the run has Slots.
_Avoid_: backlog, next up

**Shelf**:
The open Features assigned to a person that carry no Signal yet, a stray ready aside: work they could give the Go. An item with no Tickets sits there as a Lone issue would be built.
_Avoid_: backlog, drafts, upcoming, icebox

**Slot**:
One of a run's places for work on one **Feature** at a time. A Feature holds one, or one for each **Ticket** building at once when its repo builds a **Frontier** side by side.
_Avoid_: lane, worker, runner, thread

**Turn**:
One of a run's places for a command that loads the machine: a **Check**, a **Base run**, a **Proof run** or the **Verifier**'s specs. A **Build** waits for one with its **Slot** kept, and gives it back when the command ends (ADR 0069).
_Avoid_: check slot, lock, permit, queue position

### Workflows

**Workflow**:
A named list of **Steps** that a repo adds to Nightjar's fixed build loop, chosen per **Feature**. It can add to the loop, and never loosens the deny rules.
_Avoid_: Flow, pipeline, process

**Workflow template**:
A **Workflow** Nightjar ships, which a repo copies into its `factory.json`. It is a copy, never a reference, so an upgrade never changes a repo's **Sessions** unseen.
_Avoid_: role, bot, preset, persona

**Step**:
One instruction in a Workflow, given to the Coding agent at a fixed point in a build: after each Ticket, or after all Tickets.
_Avoid_: Stage, phase, hook, task

**Source**:
A named thing in `factory.json` that makes **Features** with nobody writing them: a schedule, a webhook, a dependency bot's red pull requests or firing alerts. It builds nothing, and gives the **Go** only when the repo says so (ADR 0003).
_Avoid_: trigger, automation, integration, hook, feed

### Steering

**Signal**:
One of six marks a person or Nightjar puts on a **Feature** or **Ticket** to steer a build: the Go, ready, working, needs info, needs a person and explore. A **Tracker** shows it in its own way, under a name the repo configures, and never as a tracker state. Ready belongs to a Ticket, and means nothing on a Feature.
_Avoid_: label, tag, status (when the generic mark is meant)

**Nightjar mark**:
The mark on each **Feature** a build has taken and each draft pull request Nightjar opened, so a person can find them. It never comes off, and Nightjar never reads it, so it is not a **Signal**.
_Avoid_: Hallmark, factory label, managed label, Signal (for this mark)

**Go**:
The **Signal** by which a person tells Nightjar to build a **Feature** assigned to them. Nightjar gives it itself in three cases only: a **Source** that a trusted owner allowed to (ADR 0003), a **Retry** that puts back the Go a person gave (ADR 0038), and a run that moves the Go a trusted person gave a **Ticket** to its Feature (ADR 0064).
_Avoid_: ready-for-agent (on a Feature), start, trigger

**Explore**:
The **Signal** by which a person tells Nightjar to investigate an open issue assigned to them instead of building it. It starts an **Exploration** (ADR 0033).
_Avoid_: investigate label, agent:explore

**Exploration**:
One sandboxed Session that investigates an issue and posts its findings as one comment: the cause, how to reproduce it, the probable fix and its side effects. Nothing is committed and no pull request opens.
_Avoid_: investigation, spike

**Hand back**:
What a build does when it puts needs info or needs a person on a **Feature** and stops. In the **Fleet**, **Take over** is the person's press that does the same, and **Give the Go** is the opposite one.
_Avoid_: escalate, flag, needs attention

**Hand-back comment**:
The new comment a **Hand back** posts for the person: their move as its headline, why Nightjar stopped in a sentence or two, then the steps or options with what each leads to, in at most 80 words of Nightjar's own. Output no pull request holds is folded under Details, and one link leads to the Article on its **Cause**. There is one for each stop, on the Feature, but for a question about a **Ticket**, which is on that Ticket. Where the Feature stands is the **Status note**'s to say (ADR 0073).
_Avoid_: waiting comment, notification, alert

**Trusted comment**:
A comment on a Feature or Ticket whose author Nightjar trusts, so it reaches the Coding agent. No other comment does.
_Avoid_: approved comment

**Status note**:
The one comment Nightjar keeps on a Feature and rewrites as its build goes on: its state and one sentence, how many Tickets are built, the pull request, the Tickets, the earlier runs folded and where the **Logbook** is. After a **Hand back** the sentence is the **Hand-back comment**'s headline, linked to it, and only a hand back of several steps lists them, ticking each (ADR 0066). It never notifies anyone; a person who is needed is told by a new comment.
_Avoid_: tracking comment, sticky comment, progress comment

**Notification**:
A short message Nightjar sends to a person's own device when something needs them: a **Hand back**, a draft pull request ready for review, or a run that has stopped until they act. It points at the page, where **Your move** stays the only list of what needs them.
_Avoid_: alert, reminder, inbox item, message

**Merged**:
The state of a **Feature** whose pull request from Nightjar a person merged: nothing waits on anyone. A Feature closed without a merge is not Merged (ADR 0048).
_Avoid_: done, landed, shipped, completed

**Stranded**:
A **Feature** whose latest **Build** on this machine was taken and never let go, and that no live process holds. The next run hands it back before it takes any work (ADR 0024). One whose run died in a **Conflict fix** made while it was handed back is not Stranded: the next run only takes working off, and the hand-back stays (ADR 1601).
_Avoid_: orphaned, lost, zombie, stale

**Cause**:
Why Nightjar handed a **Feature** or **Ticket** to a person: one of a fixed list, each with a label and a one-sentence move. The build records it where it hands back, and nothing reads it from the reason's text afterwards. `src/cause.ts` holds the list, its words and its families. A hand-back that asks several moves goes by the Cause of its first **Hand-back step** (ADR 0066).
_Avoid_: reason (the recorded text), category, kind

**Hand-back step**:
One move a **Hand back** asks of a person, with its **Cause** and what it points at, such as a **Review**'s issues or a **Tripwire**'s file. The steps are recorded in a fixed order: questions first, then holds for safety, then the rest.
_Avoid_: Step (a Workflow's), task, action, todo

### Limits

**Daily limit**:
What a person lets Nightjar spend in one day in one repo, in their own settings. Only Nightjar spends against it, and each repo counts its own.
_Avoid_: budget, cap (a cap is one piece of work's), quota

**Usage limit**:
What a **Claude account** may spend in a window, five hours or a week, set by its plan and not by Nightjar. Everything signed in to that account spends against it, whichever profile it uses: Nightjar's Sessions, and the person's own use of Claude beside it.
_Avoid_: rate limit, quota, tokens, 5-hour window, daily limit

**Usage reserve**:
The part of each Usage limit window a person keeps for their own use of Claude, which Nightjar pauses before it spends. None unless the person sets one.
_Avoid_: headroom, buffer, margin, reserve (alone)

**Overage**:
What a **Claude account** is billed past its plan once a Usage limit window is full, where the plan allows it. Nightjar pauses before it spends there unless the person's own config says `useOverage: true`, and the page says so while it does. On a **Login pool** it is spent only once no login is free (ADR 0076).
_Avoid_: extra usage, pay-as-you-go, overflow

**Rate limit**:
How many requests the **Tracker** or the **Code host** takes from one person's login in a window, set by the host. Everything signed in as that person spends against it, and the run **Pauses** once it is spent. It is never a fault in the **Feature**.
_Avoid_: quota, throttling, API limit, usage limit (that is the Claude account's)

**Pause**:
The whole run taking no new work until a limit resets, a login works again, or the person changes their **Daily limit** or **Usage reserve** so that it leaves room, or turns on `useOverage` (ADR 0067). **Sessions** already running finish, and a **Feature** keeps its **Go**. It is neither a failure nor a **Hand back** (ADR 0019). One on a limit of Claude's belongs to the **Claude account** that reached it, and holds no run on another (ADR 0075). A login of a **Login pool** may hold one alone: the run pauses only while every login of the pool does and none may spend **Overage** (ADR 0076).
_Avoid_: stop, stopped, blocked, waiting, throttled

**Retry**:
The run building a **Feature** again on its own after a build stopped on a **Passing fault**. Only that Feature waits, not the run, so it is no **Pause**. After three such faults in a row the Feature is handed back (ADR 0038).
_Avoid_: re-run, backoff, Pause (the whole run waits in one)

### The page

**Fleet**:
The view of `nightjar ui` that lists the person's **Features** still in play across every repo their run builds in, those that need them first, each with its **Builds**. It shows each Feature's **Standing** and never moves a **Tracker** state.
_Avoid_: fleet view, control room, dashboard, runs view

**To look at**:
The **Fleet**'s count of its **Features** that want the person now: each that waits on them, and each whose latest **Build** Failed, is **Stuck** or is **Costly**. **Your move** counts only what needs the person, so it leaves out the last two.
_Avoid_: need you, needs attention, attention, problems, alerts

**Standing**:
Where a **Feature** stands in its life, worked out by one rule from its latest **Build**, its **Signals** and its pull request. A Feature has exactly one at a time, and each has one **Mat**. A Build's state says how one piece of work ended, not where the Feature is (ADR 0024, ADR 0039).
_Avoid_: status, stage, phase, column, state

**Mat**:
One Standing's group of Features on the `nightjar ui` Board (Shelf, Queue, Building, Waiting on you, Pull request, Merged), under its name and a count.
_Avoid_: column, swimlane

**Today**:
The view `nightjar ui` lands on: **Your move**, then what is building, then what is done since the person last looked.
_Avoid_: home, dashboard, morning, overview (the Overview is another view)

**Your move**:
What a build left to a person. It is **Today**'s first band on `nightjar ui`, and the box at the top of a draft pull request (ADR 0049).
_Avoid_: to-do, action items, checklist

**Factory page** (the factory):
The page of `nightjar ui` at `/factory` that shows where every Feature stands on one **Wall**. It is a second structure beside today's page, made to replace it (ADR 0072): not a view in the sidebar, and not a look. It is not the run either, which builds whether the page is open or not.
_Avoid_: factory view, new look, dashboard, control room

**Wall**:
The top of the **Factory page**: every Feature as one **Window**, in **Your move** or else in the group of its **Standing**. On a phone, Pull request, Queue, Shelf and Merged are a name and a count, with no **Windows**. It is a menu of Features, not a chart, and not the Board, whose **Mats** hold cards.
_Avoid_: grid, heatmap, board

**Window**:
One Feature on the **Wall**, which opens it beside the list under the wall. It is butter yellow exactly when the Feature is in **Your move**, and fills as its Tickets are built. It is not a browser's window, and not a Slot, which holds one build.
_Avoid_: tile, cell, card

**Egg**:
One Ticket's status mark on the Board: built, building, needs a person, or not started.
_Avoid_: dot, pip, bar

**Steps bar**:
A row of segments beside a **Feature**'s **Eggs**, one for each stage of its latest build in the loop's order, each marked with how it went.
_Avoid_: pipeline, progress bar, timeline, stepper

**Workflow map**:
One **Workflow**'s drawing on its own page of `nightjar ui`: the build loop in order, where a person comes in, and where the build hands back. It shows what a build will do, never how one went.
_Avoid_: pipeline, flowchart, diagram, catalog, timeline, build plan

**Measures**:
The view of `nightjar ui` that says how well Nightjar worked over a period, beside the same number of days before, or since a change to the setup, beside as long before it.
_Avoid_: metrics, stats, analytics, dashboard, insights

**Fingerprint**:
What a ledger line says its Session ran under: the model and effort, those the Review, the Preflight and the Verifier have of their own, Nightjar's version, and a hash of the Workflow and of each guidance file. The **Measures** find each change to the setup in it.
_Avoid_: snapshot, config hash

**Autonomy**:
The share of a period's merged pull requests whose commits are all Nightjar's. One commit a person added counts the pull request against it.
_Avoid_: automation rate, hands-off rate, success rate, merge rate

### Where things are

**Tracker**:
The system that holds Features, Tickets, Signals and comments, such as GitHub Issues or Azure DevOps Boards.
_Avoid_: board, backlog, issue system

**Tracker account**:
The person a run is signed in to the **Tracker** as, said by the Tracker's name: `GitHub: ann`. It is not the **Claude account**, and the two may be different people's.
_Avoid_: account (alone), signed in as, user

**Claude account**:
The account a run's **Sessions** bill, known by the email and organization Claude Code names: `Claude: ann@work.example (Acme)`. On a saved token Claude names none, so the account is not known, and Nightjar never guesses it. It is said only on the person's own machine, never on the **Tracker**, the **Code host**, in the **Logbook** or in a **Case file**.
_Avoid_: account (alone), login (the config folder a profile picks), Anthropic account, subscription

**Login pool**:
The Claude logins one person lists, in order of preference, for their runs to use: `profiles` in their own config. Each is a profile, never a saved token or an API key. Two signed in to one **Claude account** count as one login, the first of them. Each **Session** starts on the first login that no **Pause** holds. A login that fails to authenticate is skipped for the rest of the run. A login is named by its entry in the list; its **Claude account** is said only on the person's own machine. Work that goes from one login to another **moves**, and the **Logbook** says why. It holds only logins the person is entitled to use for this work.
_Avoid_: account pool, profile list, fallback logins, rotation

**Code host**:
The system the Feature's branch is pushed to and its draft pull request opened on, such as GitHub or Azure Repos. Set independently of the Tracker.
_Avoid_: repo host, forge, remote

**Nightjar App**:
The GitHub App, owned by a person or their organization, that Nightjar acts through, so its comments, reviews and drafts are not the person's own. The person still gives the Go (docs/adr/0051).
_Avoid_: bot, bot account, Nightjar account, machine user

**Check**:
The repo's own command, `check` in `factory.json`, that Nightjar runs outside the sandbox after each piece of work. A red one gets **Fix rounds**. It is skipped, and the work counts as green, when no file changed since the build's last green one (ADR 0070).
_Avoid_: CI, tests, gate (the gate is how its output is read)

**Quick round**:
A **Session** that mends work the repo's quick command (`quickCheck`) found red, before the **Check** runs. It is not a **Fix round**, and does not count as one.
_Avoid_: lint round, static fix, pre-check

**Fix round**:
A Session that resumes the Session of the work it mends while the check is red, given the check's report. The work gets a set number of them within its money cap, and they stop early when one leaves the same failure as the round before.
_Avoid_: retry, repair, CI fix

**Flake re-run**:
The whole **Check** run once more on the same commit, when it is red only on tests the **Feature** did not touch. Green passes the check and lists the tests as flaky. Red goes on to the **Base run**.
_Avoid_: retry, rerun of a test

**Base run**:
The **Check** run once on the base commit a **Feature**'s branch holds, after a red **Flake re-run** or a **Fix round** that leaves only failures outside the Feature's change, to tell the base's failures from the Feature's own. One serves every Feature on that commit (ADR 0029).
_Avoid_: baseline, main check, control run

**Base failures**:
The failing tests the **Base run** shows on one base commit, in files the **Feature** did not change. A **Check** red only on them passes, but the Feature is not complete while any remain. A test in a file it changed, or whose name gives no file, is the Feature's to fix even when the base fails it (ADR 0070).
_Avoid_: known failures, pre-existing failures, main failures, red base (as a noun for the tests)

**Report Feature**:
The one **Feature** per repo that tells a person the base is red. Nightjar makes it with no **Go**, keeps it up to date, and closes it when the base is green.
_Avoid_: alert, base-red issue, base report

**Proof run**:
The test files a **Ticket** or a **Review round** added or changed, run on the base commit without that change, to see that they fail there. Each comes out **Proven**, **Not proven** or **Not run**. A Review round's result replaces the earlier one for its file, and no **Proof round** follows it. It stops no build and changes no **Signal**.
_Avoid_: baseline test, mutation test, test validation

**Proof round**:
The **Ticket**'s **Session** resumed once after a **Proof run** left a file **Not proven**, to make that file fail on the base or say why it cannot.
_Avoid_: test round, proof fix

**Proven**:
A test file whose command fails on the base with a failing test named in the file: it shows what the Feature changed.
_Avoid_: verified, validated

**Not proven**:
A test file whose command passes on the base: it passes without the Feature's change, so it shows nothing of it. One still not proven after the Proof round keeps the reason the Session gave.
_Avoid_: weak test, useless test

**Not run**:
A test file the **Proof run** could not judge, because its command failed on the base with no failing test named in the file. It is never counted as proof.
_Avoid_: skipped, errored

**Property**:
Something that must hold for every input a piece of code can get, such as "what is written reads back the same".
_Avoid_: rule (the repo's rules are its conventions), invariant, law

**Property test**:
A test that tries to break a **Property** with many made-up inputs. It stays in the repo, and the **Check** runs it with the same inputs every time.
_Avoid_: fuzz test, random test, formal verification

**Pull checks**:
The checks the Code host runs on a draft pull request's head commit, in its own environment, apart from the repo's check. They can fail where the repo's check passed.
_Avoid_: CI, pipeline, status, build

**Pull-check fix**:
A **Session** that fixes the failed **Pull checks** on Nightjar's own draft pull request, landed as one commit. It stops for good once a person engages (ADR 0004).
_Avoid_: CI fix, autofix, red fix

**Conflict fix**:
A **Session** that resolves the merge conflicts between Nightjar's own draft pull request and its base, landed as one merge commit. In each repo one runs at a time, on the draft whose turn it is in the **Merge order**, and none while a clean pull request is there to merge (ADR 0079). A draft handed back for its **Review**, a **Tripwire**, a question or red **Pull checks** gets one after those, and keeps its hand-back (ADR 1601). A branch that is only behind its base gets a **Base merge** instead (ADR 0011).
_Avoid_: rebase, sync, update branch, merge fix

**Merge order**:
The order in which Nightjar suggests a repo's open Nightjar pull requests are merged, worked out from test merges. It also says whose turn a **Conflict fix** is. A pull request whose **Feature** was handed back is not in it: its Conflict fix comes after those in the order, by the same rules (ADR 1601). It is a suggestion: Nightjar merges none of them (ADR 0079).
_Avoid_: merge queue, merge train, merge plan

**Conflict work**:
What a pull request's **Conflict fixes** came to: how many ran, what they cost in total, and how many gave up. A Conflict fix that paused and went on later is one, and its cost includes the fix rounds of its check. A **Base merge** is no part of it.
_Avoid_: conflict cost, conflict total, merge work

**Base merge**:
The clean merge of the base into a **Feature**'s branch that a build makes before its first **Ticket**, when the branch is behind. One that would conflict is undone and left to a **Conflict fix**. It is never a rebase (ADR 0034).
_Avoid_: sync, update branch, catch-up (the merge of a merged pull request's base, docs/adr/0017), rebase

**Feedback**:
What a trusted person or a failed check said on a **Feature**'s draft pull request that Nightjar may answer. Nightjar's own words are never Feedback, and neither is a comment in a resolved **Review thread**, unless it is a trusted reply that picks a **Choice**.
_Avoid_: review notes, PR comments, change requests

**Feedback round**:
A **Session** that answers the unanswered **Feedback** on a **Feature**'s open draft pull request, landed as one commit. It runs when the Feature gets the **Go** again, or on its own when a trusted reviewer requested changes or a person has picked a **Choice** on every issue that is theirs.
_Avoid_: review round, PR fix, follow-up

**Preflight**:
The **Session**, before a **Feature**'s first **Ticket** is built, that changes no file and says whether the Feature can be built in the sandbox: buildable, questions, or out of reach.
_Avoid_: pre-check, feasibility check, triage, gate

**Verifier**:
The **Session**, before the **Review**, that never saw the build and writes a spec for each acceptance criterion a test can show, together with the runs Nightjar makes of those specs. Each criterion comes out met, not met or not verified, and the specs are thrown away (ADR 0058).
_Avoid_: spec writer, test generator, acceptance tester, QA

**Review**:
What reads the **Feature**'s whole diff after the last **Ticket** and the **Steps**, on two axes at once, **Standards** and **Spec**, each a **Session** of its own. Each lists its issues, and says whether a Session or a person settles each one. Nightjar, not a Session, gives the verdict from them.
_Avoid_: self-review, AI review, code review (when Nightjar's own is meant)

**Standards**:
The **Review**'s axis that holds the diff to the repo's rules as the base branch has them. It never sees the **Feature** or its **Tickets**, so it judges the code, not the intent.
_Avoid_: lint review, style review, conventions check

**Spec**:
The Review's axis that holds the diff to the Feature and its Tickets: does the code do what they ask, correctly, with nothing they rule out, and is that behaviour tested? Bugs are its concern. It is given none of the rules, which are Standards'.
_Avoid_: intent review, correctness review, acceptance check

**Review thread**:
A thread on a line of the draft pull request that Nightjar starts for one issue of a **Review**. A person's reply in it is **Feedback** while it is open.
_Avoid_: review comment (that word is GitHub's), inline finding, annotation

**Choice**:
One of the 2 to 4 ways a **Review** offers to settle a person's issue, lettered, with the one it recommends always **A**. A person picks one by replying with its letter, and an issue whose pick a **Feedback round** answered is not raised again (ADR 0020).
_Avoid_: option, answer, vote, pick (as a noun)

**Review round**:
A **Session** that answers the issues of a **Review** that a Session should fix, before the draft pull request opens, after which the Review runs again and checks what the round did. It is never given a person's issues, and may decline one with a reason. The first one of a build from the **Go** is given the **Open issues** the last build left a Session (ADR 0077).
_Avoid_: review fix, self-fix, second pass

**Open issue**:
An issue the last **Review** of a build raised that no **Review round** or **Feedback round** answered. A **Feature** handed back because its Review still asks for changes waits on these.
_Avoid_: finding, leftover, remaining issue, still-open item

**Advisory issue**:
A new issue a **Review** after a **Review round** raised on lines the round did not change. It is shown as **Also noticed**, holds no verdict back, is given to no round, and is no **Open issue** (ADR 1376).
_Avoid_: nit, note, non-blocking finding

**Tripwire**:
A change to a guarded file or pattern that no **Ticket** or **Feature** asked for, found by Nightjar's code and never by a **Session**. It stops no build, but the Feature needs a person and is not **Published** while one holds (ADR 0050).
_Avoid_: guard, unasked change, red flag, safety check

**Publish**:
Nightjar taking its own draft pull request out of draft, where the repo lets it, once the **Feature** is complete, reviewed and green and no person has engaged. Nightjar never merges one (ADR 0006).
_Avoid_: ready, mark ready, undraft (ready is a Signal)

**Evidence**:
The screenshots Nightjar takes of the running app before the **Review**, which the **Spec** axis reads and the draft pull request shows. It is advisory: a screenshot not taken changes no **Signal** (ADR 0025).
_Avoid_: proof, artifacts, preview

**Coding agent**:
The program that builds one Ticket in the Feature's worktree, in a Session Nightjar starts and ends; today only Claude Code. It edits files and runs the commands it is allowed, and never commits, pushes or touches the Tracker: Nightjar does that.
_Avoid_: bot, AI, model, worker

**Session**:
One run of the **Coding agent** on one piece of work, such as a **Ticket**'s build, a **Fix round** or an axis of the **Review**. Nightjar starts and ends it.
_Avoid_: run, conversation, chat, job, trace

**Passing fault**:
A fault that says nothing of the work: the model overloaded, a server or network error, or the **Coding agent** failing to start. The work gets another **Try**, a **Session** of its own from the same starting point, three in all.
_Avoid_: passing failure, passing reason, transient error, retry

**Session runner**:
What runs one **Session** of any kind of work, and starts another **Try** after a **Passing fault**. The **Coding agent** below it stays one call, one Session.
_Avoid_: retry helper, retry loop, session manager

**Helper**:
A named piece of work the **Coding agent** may hand off inside a **Session**, with its own instructions, tools and model. It stays inside that Session's sandbox, deny rules and budget.
_Avoid_: agent, subagent, worker, sub-session

**Transcript**:
Everything the Coding agent said and did in one Session, in order, as it wrote it: its words, its Tool calls and what came back. A Session has one Transcript, and it stays on the person's machine.
_Avoid_: Session log, log, stream, trace, what the Coding agent did

**Passage**:
One stretch of a **Transcript**: what the **Coding agent** said, then the **Tool calls** it made before it next spoke.
_Avoid_: move (a move is whose turn it is to act, as in Your move), step, turn, event, entry

**Tool call**:
One use of a tool by the Coding agent in a Session (a command it runs, a file it reads or edits, a Helper it hands work to), with what came back. A Tool call fails when its tool reports an error.
_Avoid_: tool use, action, command (a command is what a Tool call of Bash runs)

**Failure class**:
What kind of failure a failed **Tool call** was, one of a fixed list, read without AI. A failure that matches no pattern is `other`, never a guess. The build loop never reacts to it.
_Avoid_: error type, failure kind, failure reason, cause

**Recovered**:
Said of a failed **Tool call** when the **Session** worked past it, as a later call of the same kind succeeded. A failure that was not Recovered is the one that mattered.
_Avoid_: fixed, resolved, retried, harmless

**Your settings**:
What one person chose for their own runs on their own machine, such as the **Daily limit**, the **Usage reserve** and how many **Slots** a run holds. No repo can set them.
_Avoid_: config, configuration, preferences, user settings, machine settings

**Repo settings**:
What a repo chose for every run that builds in it, such as its **Check**, its **Workflows** and its model. They are committed with the repo and shared by everyone who works in it.
_Avoid_: config, configuration, project settings, factory settings

**Home repo**:
The repo a run is started in, whose `factory.json` gives the run its **Tracker**, its person, its **Signal** names and its trusted logins. A run builds in another repo only where that repo's own `factory.json` agrees on these (ADR 0022). A run whose person lists owners in their own settings has none (ADR 0065).
_Avoid_: main repo, root repo, primary repo

**Reach**:
The repos one run may build in: its **Home repo**, the others of that repo's Azure DevOps project or GitHub owner, or every repo of the GitHub owners a person lists in their own settings (ADR 0065).
_Avoid_: scope, coverage, allowlist

**Build**:
One piece of a run's work on one **Feature** in one repo, in one **Slot**: its build from the **Go**, or a **Pull-check fix**, **Conflict fix** or **Feedback round** the run starts on its own. It is Queued, Building, Draft opened, Handed back, Failed, Stopped or Paused. Whether the draft was merged is the Feature's **Standing**, not the Build's (ADR 0030).
_Avoid_: run, attempt, job, agent run, retry

**Stuck**:
A **Build** that is Building but has written nothing for a set time. A long Build is not Stuck while it moves, nor while it waits to run a command, such as for a **Turn** (ADR 0069).
_Avoid_: hung, long-running, slow, stalled

**Costly**:
A **Build** that is Building and whose running work has spent more than a set share of its cap. A Build can be both **Stuck** and Costly.
_Avoid_: expensive, over budget

**Logbook**:
Every **Session** Nightjar spent on a **Feature**, and each decision it made between them, in order. It stays on the person's machine.
_Avoid_: log, run log, build log, history, timeline, attach, tail

**Case file**:
Everything Nightjar knows about one **Feature**, as one Markdown document made to paste into a conversation when the Feature is stuck. Tokens and the home folder are taken out of it, and it is never posted anywhere.
_Avoid_: report, dump, bundle, diagnostics, debug info

**Retro**:
One **Session**, started by a person, that only reads what went wrong lately and proposes changes to the repo's own guidance as a Feature file. It works on no **Feature** and changes nothing.
_Avoid_: retrospective, self-improvement, post-mortem, analysis

**Survey**:
One **Session**, started by a person, that only reads the repo and ranks refactors of code that is hard to change, each with a Feature file. It works on no **Feature** and changes nothing.
_Avoid_: architecture review, audit, scan, analysis

**Correction**:
A person's commit on a draft pull request Nightjar opened, or trusted **Feedback** answered on one, once the pull request merged. The **Retro** reads it. A picked **Choice** is a decision, not a Correction.
_Avoid_: fix-up, human edit, rework

**Adapter**:
The piece that connects Nightjar to one Tracker or one Code host, either built in or a module the repo's config names.
_Avoid_: plugin, provider, driver, integration

**Article**:
A Markdown page of the user's docs, in `docs/articles/`, shown on GitHub and on the docs site. `docs/ticket-contract.md` and `docs/custom-adapters.md` are Articles too.
_Avoid_: guide page, doc page, post

**Learn**:
The Articles that each teach one idea a user must hold, in the order a reader needs them: the home of what an idea is and why it exists.
_Avoid_: concepts, explanation, overview

**Docs**:
The **Articles** as `nightjar ui` shows them at `/docs`, read from the copy installed with Nightjar, so they match the version that runs (ADR 0045). The docs site is the same Articles on the web, from the newest `main`. The code and older ADRs call the Docs the Handbook.
_Avoid_: Handbook, help center, manual

**How this works**:
The box a page's **?** button opens: what that page is for, read from the **Articles** and never written apart from them (ADR 0045).
_Avoid_: help, tooltip, Key, legend

**Changelog**:
`CHANGELOG.md` and the entry files in `changelog/`, shipped with Nightjar: what each release added, improved and fixed, as one **Changelog entry** per **Feature**, newest first (ADR 0057, ADR 0071).
_Avoid_: release notes, history, news, what's new

**Changelog entry**:
One **Feature**'s section of the **Changelog**, written in the Feature's own pull request. In the Nightjar repo it is a file of its own until a release moves it into `CHANGELOG.md`. It is Unreleased until a release ships it, and never edited after that. `docs/agents/changelog.md` is the rule for writing one.
_Avoid_: changelog item, note, release note, change
