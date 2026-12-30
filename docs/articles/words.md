# Words you'll meet

Nightjar uses a few words in an exact sense. You will see them in the terminal, on your Tracker and in [`nightjar ui`](reference/cli.md#nightjar-ui). Each has a short entry here, with a link to the Article that explains it.

If you are new, start with [What Nightjar solves](learn/what-nightjar-solves.md). The full list of words is in [GLOSSARY.md](../../GLOSSARY.md).

On the web and in the docs of [`nightjar ui`](reference/cli.md#nightjar-ui), a word has a dotted underline the first time a section uses it:

- **To see what it means**, point at it, focus it or tap it.
- **To read its entry here**, follow it. Your browser's Back button returns you to where you were reading.

A word you have looked up before turns quieter, so the new ones stand out.

The entries follow the order of the Learn Articles, so a word sits with the Article that explains it.

## Features and Tickets

- **Feature**: one piece of work you want built, written as an issue (or an Azure DevOps work item) with a spec. It becomes one branch and one draft pull request. See [Features and Tickets](learn/features-and-tickets.md).
- **Ticket**: one small step of a Feature, written as a sub-issue (a child work item on Azure DevOps). Nightjar builds each Ticket as one commit. See [Features and Tickets](learn/features-and-tickets.md).
- **Lone issue**: an issue with no sub-issues, handy for a small job. Nightjar builds it as a Feature of one Ticket. See [Features and Tickets](learn/features-and-tickets.md#a-lone-issue-for-a-small-job).
- **Build order**: the order Nightjar builds a Feature's Tickets in. Tickets that block others come first. See [Features and Tickets](learn/features-and-tickets.md#the-build-order).
- **Tracker**: where your Features and Tickets live: GitHub Issues or Azure DevOps Boards. See [Features and Tickets](learn/features-and-tickets.md#where-the-work-lives-the-tracker-and-the-code-host).
- **Code host**: where the branch is pushed and the draft pull request opens: GitHub or Azure Repos. It can differ from the Tracker. See [Features and Tickets](learn/features-and-tickets.md#where-the-work-lives-the-tracker-and-the-code-host).

## Signals and the Go

- **Signal**: a mark on a Feature or Ticket: a label on GitHub, a tag on Azure DevOps. You and Nightjar steer a build with them. See [Signals and the Go](learn/signals-and-the-go.md).
- **Go**: the Signal you put on a Feature to say "build this". See [Signals and the Go](learn/signals-and-the-go.md#the-go-build-this).
- **hand back**: what Nightjar does when it puts needs info or needs a person on a Feature and stops, so the Feature waits on you. One new comment says what to do and why. See [Signals and the Go](learn/signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back).
- **Trusted comment**: a comment on a Feature or Ticket from an author Nightjar trusts, so it reaches the Coding agent. No other comment does. See [Signals and the Go](learn/signals-and-the-go.md#trusted-comments-whose-answer-reaches-the-agent).

## One build, start to finish

- **Build**: one attempt at one Feature: the work that starts at the Go, or a fix Nightjar starts on its own draft. Its Sessions are in the Feature's Logbook. See [One build, start to finish](learn/one-build.md).
- **Coding agent**: the program that writes the code. Today that is Claude Code. See [One build, start to finish](learn/one-build.md#the-coding-agent-and-its-session).
- **Session**: one run of the Coding agent on one piece of work, such as one Ticket. See [One build, start to finish](learn/one-build.md#the-coding-agent-and-its-session).
- **check**: your repo's own command, such as `make check` or `npm test`, that says whether the work is good. Nightjar runs it after every Ticket. See [One build, start to finish](learn/one-build.md#the-check-done-means-green).
- **fix round**: a Session that goes back to the work while the check is red, with the check's report. See [One build, start to finish](learn/one-build.md#fix-rounds-and-quick-rounds).
- **quick round**: like a fix round, but for your quick command, such as a typecheck, which runs before the check. See [One build, start to finish](learn/one-build.md#fix-rounds-and-quick-rounds).
- **Assumption**: a choice a Session made where its Ticket left the answer open, and built on rather than asking. The draft lists each one. See [One build, start to finish](learn/one-build.md#assumptions-where-the-agent-guessed).
- **Status note**: the one comment Nightjar keeps on a Feature and updates as it goes: where the Feature stands, and a link to the comment that waits on you. See [One build, start to finish](learn/one-build.md#the-status-note-where-it-stands).
- **Base merge**: the merge of the base into a Feature's branch that a run makes before its first Ticket, when the branch is behind it. See [When the base has moved on](run.md#when-the-base-has-moved-on).

## Why a build stopped: the Cause

- **Cause**: why Nightjar handed a Feature back to you, such as a red check or a Tripwire. The page names it, with what to do next. See [Why a build stopped: the Cause](learn/the-cause.md).
- **Stranded**: a Feature whose run ended without a word, so it still looks like it is being built. The next run hands it back to you. See [Why a build stopped: the Cause](learn/the-cause.md#stranded-a-run-that-ended-without-a-word).
- **already done**: a Ticket that an earlier Ticket of the Feature already built, so it adds a commit with no change in it once the check is green. See [Why a build stopped: the Cause](learn/the-cause.md#already-done-a-ticket-an-earlier-one-built).

## Watching from afar

- **Standing**: where a Feature stands in its life, such as Queue, Building, Waiting on you or Merged. A Feature has one at a time. See [Watching from afar](learn/watching.md#standing-where-each-feature-stands).
- **Queue**: your Features with the Go, waiting to be built, oldest first. See [Watching from afar](learn/watching.md#the-queue-and-the-shelf).
- **Shelf**: your Features with no Signal yet: work you could give the Go. See [Watching from afar](learn/watching.md#the-queue-and-the-shelf).
- **Slot**: one place in a run for one Feature. A run has one Slot unless you ask for more. See [Watching from afar](learn/watching.md#a-slot-one-feature-at-a-time).
- **Turn**: one place in a run for one check. A run has a few, however many Slots it has, and a build whose check finds none free waits in its Slot. See [Your own settings](settings.md#slots-and-turns).
- **Logbook**: everything Nightjar did on a Feature, kept on your machine. See [Watching from afar](learn/watching.md#the-logbook-what-nightjar-did).
- **Transcript**: everything the Coding agent said and did in one Session, in order, kept on your machine. See [Watching from afar](learn/watching.md#the-transcript-what-the-agent-did).
- **Tool call**: one thing the Coding agent did in a Session, such as running a command or editing a file, with what came back. See [Watching from afar](learn/watching.md#the-transcript-what-the-agent-did).
- **Fleet**: the view of [`nightjar ui`](reference/cli.md#nightjar-ui) that lists your Features still in play, in every repo, with each one's Builds. See [The Fleet](fleet.md).
- **Stuck**: a Build that is running but has written nothing to its Logbook or Transcript for a while. A Build that [waits to run a check](troubleshooting.md#a-build-shows-as-stuck) is not Stuck. See [The Fleet](fleet.md#why-a-build-ended-and-what-to-do).
- **Costly**: a Build that is running and has spent most of its cap. See [The Fleet](fleet.md#why-a-build-ended-and-what-to-do).
- **Measures**: the view of [`nightjar ui`](reference/cli.md#nightjar-ui) that says how well the factory has worked over the last days, and what to change first. See [Measures](measures.md).
- **Autonomy**: the share of merged pull requests whose commits are all Nightjar's. A commit a person added counts against it. See [Measures](measures.md#the-six-figures).
- **Steps bar**: the row of segments on a Feature's card in [`nightjar ui`](reference/cli.md#nightjar-ui), one for each stage of its latest build, each marked passed, failed, running or not reached. See [The Board › Its marks](ui.md#its-marks).

## What it may spend, and when it waits

- **Daily limit**: how much Nightjar may spend in a day in one repo. It has a default you can change. See [What it may spend, and when it waits](learn/spending-and-waiting.md#the-daily-limit-what-one-day-may-spend).
- **Pause**: Nightjar waiting, because it hit the daily limit or your Claude plan's limit, on every login when you list several. It picks up again on its own. See [What it may spend, and when it waits](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing).
- **Usage limit**: what your Claude account may spend in a window, set by your Claude plan and not by Nightjar. Your own use of Claude counts against it too. See [What it may spend, and when it waits](learn/spending-and-waiting.md#the-usage-limit-what-your-claude-plan-allows).
- **Usage reserve**: the part of each Usage limit window you keep for your own use of Claude, which Nightjar pauses before it spends. See [What it may spend, and when it waits](learn/spending-and-waiting.md#the-usage-reserve-room-you-keep-for-yourself).
- **Login pool**: the Claude logins you list for your runs to use, the one you prefer first. See [Run unattended](unattended.md#use-more-than-one-claude-login).
- **Passing fault**: a Session that stopped for a reason that says nothing about its work, such as an overloaded model. Nightjar tries the work again on its own. See [What it may spend, and when it waits](learn/spending-and-waiting.md#a-passing-fault-a-session-tries-again).
- **Retry**: Nightjar trying a build again on its own when it stopped because GitHub or the network could not be reached. It waits and says so on the Status note, with no comment, and after a few such stops in a row hands the Feature to you with needs info. See [What it may spend, and when it waits](learn/spending-and-waiting.md#a-retry-the-build-tries-again-later).

## Talk back on the draft

- **Feedback**: what you or a check said on the draft pull request: a review comment, a review, or a failed check. See [Talk back on the draft](learn/talk-back.md#feedback-what-you-say-on-the-draft).
- **Feedback round**: a Session that answers the Feedback on the draft when you give the Go again. See [Talk back on the draft](learn/talk-back.md#a-feedback-round-nightjar-answers-you).
- **Pull checks**: the checks your Code host runs on the draft pull request, apart from your repo's check. See [Talk back on the draft](learn/talk-back.md#pull-checks-your-ci-on-the-draft).
- **Pull-check fix**: a Session that fixes failed Pull checks on Nightjar's own draft, under [`--watch`](reference/cli.md#nightjar-build), where you turn it on. See [Talk back on the draft](learn/talk-back.md#a-pull-check-fix-nightjar-mends-its-own-red-draft).
- **Conflict fix**: a Session that resolves merge conflicts between Nightjar's own draft and its base, under [`--watch`](reference/cli.md#nightjar-build), where you turn it on. See [Talk back on the draft](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in).
- **Merge order**: the order in which Nightjar suggests you merge its open pull requests in a repo, which also says which draft gets the next Conflict fix. See [Talk back on the draft](learn/talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), and [where the Board shows it](ui.md#the-merge-order).
- **Conflict work**: what a pull request's Conflict fixes came to: how many ran, what they cost, and how many gave up. See [Conflict work](feature-page.md#conflict-work).
- **Merged**: a Feature whose pull request a person merged, so its work is on the base and nothing waits on anyone. See [Talk back on the draft](learn/talk-back.md#merged-the-wait-is-over).

## The Review

- **Review**: two Sessions of the Coding agent that read the Feature's whole change after the last Ticket, before the draft opens: one for Standards and one for Spec. What they find goes to a Review round, or to you. See [The Review](learn/the-review.md).
- **Standards**: the half of the Review that checks the change against your repo's rules, such as `CODING_STANDARDS.md` and `CLAUDE.md`. It never sees the Feature. See [The Review](learn/the-review.md#standards-and-spec-two-readers-who-never-meet).
- **Spec**: the half of the Review that checks the change against the Feature and its Tickets: does the code do what they ask, and is it tested? See [The Review](learn/the-review.md#standards-and-spec-two-readers-who-never-meet).
- **Review round**: a Session that fixes what the Review found, after which the Review reads again. See [The Review](learn/the-review.md#a-review-round-the-fix-before-you-read).
- **Choice**: one of the ways the Review offers to settle a question only you can answer. You pick one by replying with its letter. See [The Review](learn/the-review.md#choices-a-decision-only-you-can-make).

## Is the check telling the truth?

- **Flake re-run**: the check run a second time after a red result whose failing tests are all outside the change, to see whether it was a fluke. See [Is the check telling the truth?](learn/trusting-the-check.md#a-flake-re-run-red-once-green-again).
- **Base run**: your check, run once on the code the Feature started from, to tell the Feature's failing tests from ones that already failed. See [Is the check telling the truth?](learn/trusting-the-check.md#a-base-run-was-it-red-before).
- **Base failure**: a test that fails on the code the Feature started from, in a file the Feature did not change. A check whose only failures are Base failures still passes. See [Is the check telling the truth?](learn/trusting-the-check.md#base-failures-red-on-the-base-too).
- **report Feature**: the one Feature per repo that tells you the base is red, made by Nightjar with no Go and rewritten as the failures change. See [Is the check telling the truth?](learn/trusting-the-check.md#the-report-feature-a-red-base-told-once).
- **Proof run**: a Ticket's or a Review round's new tests, run on the code before the change, to show they fail without it. See [Is the check telling the truth?](learn/trusting-the-check.md#a-proof-run-does-the-new-test-fail-without-the-change).
- **Verifier**: a Session that never saw the build and writes a spec for each acceptance criterion, which Nightjar runs on the base and on the branch and then throws away. See [Verifier](verifier.md).
- **property test**: a test that takes something that must hold for every input your code can get, and tries to break it with many made-up ones. See [Ready-made Workflows](shipped-workflows.md#properties-what-must-hold-for-every-input).
- **Tripwire**: a change no Ticket asked for to a file that judges your branch, such as your test config, CI or lint rules. Nightjar's own code spots it, and the Feature waits for you. See [Is the check telling the truth?](learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it).

## Shape the build: Workflows

- **Workflow**: extra Steps a repo adds to a build, chosen per Feature. See [Shape the build: Workflows](learn/shape-the-build.md).
- **Step**: one instruction in a Workflow, given to the Coding agent after each Ticket or after all of them. See [Shape the build: Workflows](learn/shape-the-build.md#steps-work-after-each-ticket-or-after-all-of-them).
- **Helper**: a named piece of work the Coding agent may hand off inside a Session, with its own instructions. It stays inside that Session's sandbox. See [Shape the build: Workflows](learn/shape-the-build.md#helpers-help-inside-one-session).
- **Take**: one build of a Ticket among several from the same commit, each kept on a side branch. The green one that wins becomes the Ticket's commit. See [Shape the build: Workflows](learn/shape-the-build.md#takes-build-a-hard-ticket-more-than-once).

## Beyond one build

- **Preflight**: a Session before the first Ticket that reads the Feature and says whether it can be built, changing nothing. Off unless you switch it on. See [Check a Feature before the Go](preflight.md).
- **Source**: something that makes Features with nobody writing them, such as an alert or a schedule. See [Make Features from Sources](sources.md).
- **Sweep**: one change meant for many repos, written as an issue one level above a Feature. Nightjar makes one Feature under it for each repo it lists. See [One Feature, many repos](many-repos.md#one-change-for-many-repos-a-sweep).
- **Home repo**: the repo you start a run in. A run builds in other repos only where they agree with it on how Features are found and trusted. See [One Feature, many repos](many-repos.md#one-run-many-repos-azure-repos).
- **Exploration**: a Session that finds an issue's cause and posts it as one comment, building nothing. The explore Signal starts one. See [Find a bug's cause](explore.md).
- **Retro**: a Session you start that reads the last 30 days of failures and proposes fixes to your repo's guidance. See [Learn from failures](retro.md).
- **Survey**: a Session you start that ranks up to five refactors of code that is hard to change. See [Find code that is hard to change](survey.md).
- **Case file**: everything Nightjar knows about one stuck Feature, as one document to paste into a conversation. See [Diagnose a stuck Feature](diagnose.md).

## AI-coding words

These are not Nightjar's own words, but these Articles and [`nightjar ui`](reference/cli.md#nightjar-ui) use them. For the rest of the field's vocabulary, see Matt Pocock's [AI Coding Dictionary](https://www.aihero.dev/ai-coding-dictionary).

- **Model**: the AI that the Coding agent runs on, such as `sonnet` or `opus`. You set one for every Session, and a Ticket can pick its own. See [Shape the build: Workflows](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from).
- **Effort**: how hard the model thinks before it answers. More effort costs more and works better on hard Tickets. See [Shape the build: Workflows](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from).
- **token**: the unit a model reads and writes, roughly a word. What a Session costs is counted in tokens.
- **Context window**: everything the model can see at once. A Ticket's Session starts with an empty one, which is why a Ticket must say all it needs.
- **sandbox**: the walled-off place a Session runs in, with no network. The Coding agent can change the Feature's own copy of your repo there, and nothing else. See [One build, start to finish](learn/one-build.md#the-sandbox-what-the-agent-can-reach).
- **skill**: a packaged set of instructions the Coding agent loads when a task needs it. A Workflow Step can name one, such as `/impeccable`.
- **CLAUDE.md** or **AGENTS.md**: a file in your repo that every Session reads first: your project's standing brief to the Coding agent.
- **AFK**: away from keyboard. Nightjar's way of working: you give the Go and leave, and it builds unattended.

### Same idea, different word

If you know the AI Coding Dictionary, these are the words Nightjar uses in their place:

| Elsewhere         | In Nightjar                                                                 |
| ----------------- | --------------------------------------------------------------------------- |
| spec              | **Feature**. In Nightjar, **Spec** is one half of the Review, not a document. |
| ticket            | **Ticket**, built as one commit.                                            |
| session           | **Session**, always one run on one piece of work.                           |
| subagent          | **Helper**.                                                                 |
| automated check   | **check**.                                                                  |
| automated review  | **Review**.                                                                 |
| software factory  | Nightjar itself.                                                            |
