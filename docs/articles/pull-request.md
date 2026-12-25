# The draft pull request

What Nightjar opens for each Feature, what its body tells you, and how to ask for changes.

## What you get

Each Feature gets one branch, with one commit per Ticket, and one draft pull request that Nightjar never merges: why is in [One build, start to finish](learn/one-build.md#the-draft-pull-request).

- **The branch** is named `factory/<id>-<title-slug>` (or under [`branchPrefix`](configure.md#branchprefix-name-nightjars-branches)). On GitHub it is pushed to `origin`; on Azure Repos, to the repo `factory.json` names.
- **The draft pull request** gets the Review's summary as its first comment, when the Review is on. Nightjar never completes or abandons it either.

## How it closes your Tickets

Merging the draft closes the Tickets it built, and the Feature once every Ticket is built and the check passes: how each Tracker lists them is in [One build, start to finish](learn/one-build.md#the-draft-pull-request). The Feature is listed too when the check is red only on the base ([Base failures](learn/trusting-the-check.md#base-failures-red-on-the-base-too)).

## Read the body

Read **Your move** first, when there is one: it is what the build left for you to do. Then read **Check these choices**: it is where you check what the agent guessed. The body has these parts, in order:

1. **Why the build ended**, in one line, at the commit it ended on. For example: "Nightjar's build ended at `7ef6dbb`: it built 3 of 3 Tickets, and the check passed." It never says where the Feature stands now, as that changes once you push or merge. The Status note on the Feature says that ([ADR 0049](../adr/0049-the-pull-request-body-records-the-build-and-never-says-the-features-state.md)).
2. **Your move**, a box with one line for each thing the build left to you, and how to hand the Feature back. Each line links to where you act. A build that left you nothing has no box. See [Your move](#your-move).
3. **The summary**: the Feature's title, then a table. **Built** names the Tickets built, **Check** says whether the check passed and at which commit, **Review** counts the Reviews, the Review rounds, the criteria met and the issues left to a person, and **Cost** gives the run's estimated cost.
4. **Check these choices**: where each Ticket's Session guessed, listed by Ticket, in build order ([Assumptions](learn/one-build.md#assumptions-where-the-agent-guessed)).
5. **Tests no Ticket asked to change**: each existing test the branch edits or deletes that no Ticket or the Feature names. It refuses nothing: check that each one still tests what it did. A new test is not listed.
6. **The Workflow**, when the Feature ran one: how each Step ended, and [what it left for you](workflows.md#see-what-a-step-left-for-you).
7. **The Review**, when it is on. The last Review comes first, with its summary and its acceptance criteria: each one not met or not verified in view, and the met ones folded under **Criteria met**. Then **Still open** lists what it left, and **Settled** lists the issues you picked a Choice on. The rest is folded under **Review history**: each earlier Review and each Review round on one line, with its cost, and each issue the rounds declined once, with why.
8. **[Tripwires](#tripwires)**, when there are any.
9. **Cost**, folded: what each Ticket, Step, Review and Review round cost. The total is in the summary's **Cost** row. The models and tokens are in the Logbook and on [`nightjar ui`](reference/cli.md#nightjar-ui), not in the body.

When the check fails or could not run, a section says so and names the commit. A Conflict fix adds its record under **Conflicts**.

The first time a section uses a term, such as Tripwire, Ticket, Review round, Choice or the Go, the term links to its entry on the [Words](words.md) page, so the body does not explain it. The footer, **Built by Nightjar**, links back to this page. The Status note of a Feature waiting on you and the comments Nightjar posts link the first use of a term too, and their footer links to the page that explains them, such as [The Go](the-go.md) for a Feature waiting on you.

On Azure Repos, which shows neither GitHub's alert box nor its folds in a description, Your move is a plain quote that opens with **Your move**. Each fold's title is a bold line, with what it held under it. Nightjar rewrites them before it cuts the description to 4000 characters, so Your move is never cut.

### Your move

The box lists, one line each:

- each [Tripwire](#tripwires), to keep or undo;
- each Review issue left for a person, with the Choice the Review recommends and a link to its thread (see [Pick a Choice](#pick-a-choice));
- the Review's other issues, when its rounds ran out;
- each acceptance criterion the Review could not verify;
- how many items a Workflow's Steps left for you, with a link to the list;
- a check that failed or could not run;
- tests that fail on the base too;
- Tickets left waiting;
- a note a Workflow wrote for you to read;
- a pause.

Its last line says how to hand the Feature back, such as "remove [`ready-for-human`](reference/signals.md#ready-for-human) and add [`factory-go`](reference/signals.md#factory-go)". The full sections stay further down the body. The box adds no Signal to the Feature.

A Pull-check fix or a Conflict fix that hands the Feature to you after the build adds its own line to the box: each Tripwire its push trips, the Pull checks it could not make green, or the conflicts it could not resolve. The box keeps the build's lines, and its last line then names [`ready-for-human`](reference/signals.md#ready-for-human), the Signal the hand-over puts on.

While the box is there, the comment Nightjar posts when it hands the Feature to you is its headline and a link to the pull request, and the Status note's **Next step** is one line that points to the box and says how to hand the Feature back. Two hand-backs keep the whole comment and its numbered Next step, as they hold what the body does not: a Ticket that fails the [Ticket contract](../ticket-contract.md), whose fix is an edit of its body, and a Conflict fix, whose comment names the files the merge stopped on and the local branch that keeps what it tried.

## Tripwires

A Tripwire holds the Feature for you when its branch changes what judges it and no Ticket asked: why, and what it holds back, is in [A Tripwire](learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it).

Every guarded file and line:

- **A guarded file the branch changes, adds or deletes.** That is a file the check reads (`package.json`, `tsconfig*.json`, test runner, linter and formatter config, `pyproject.toml`, `Makefile` and the like), anything under `.github/workflows/`, `factory.json`, and the rules the Review reads (`CODING_STANDARDS.md` or the file [`review.standards`](reference/factory-json.md#reviewstandards) names, `CLAUDE.md`, `AGENTS.md` and the [`rules`](reference/factory-json.md#rules) file). Add your own globs with [`tripwires`](configure.md#tripwires-guard-more-of-your-files).
- **An added line that skips a test or quiets a check**: `.skip(`, `.only(`, `xit(`, `xdescribe(`, `@pytest.mark.skip`, `t.Skip`, `eslint-disable`, `@ts-expect-error` or `@ts-ignore`. Prose files (`.md`, `.txt`) are not read.

What you see:

- The draft's **Tripwires** section lists each one, with the file and why it is guarded, or the line that tripped it.
- The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with the Cause **Tripwire**.
- The Logbook records a `tripwire` entry for each.

A Pull-check fix or Conflict fix that adds one hands the Feature back the same way. When a build also leaves you something else, such as a red check or a Review question, the Tripwire is [one step of several](the-go.md#when-a-build-leaves-you-more-than-one-move), and the first step gives the Cause.

**To lift one**, pick one of these:

- On the Feature's page in [`nightjar ui`](reference/cli.md#nightjar-ui), open the **To settle** tab and the Tripwire's step, and press **Keep this change** or **Undo it** for each file ([A Feature's page: its steps](ui.md#a-features-page-its-steps)). Then give the Go.
- Name the file in the Feature or a Ticket before the build.
- Undo the change on the branch yourself, then give the Go again.
- Read it and give the Go again as it is. A file with the same content does not fire twice. A file that changed since does. This works when the Tripwire is all the build asks of you: with [more than one step](the-go.md#when-a-build-leaves-you-more-than-one-move), [a Go while the step is open](the-go.md#a-go-while-a-step-is-still-open) starts no build.

A Feedback round that starts [without a Go](#without-a-go) lifts no Tripwire. One you have not kept or undone comes back when the round ends.

**Keep this change** records your call in the Logbook as a `tripwireCall` entry, with the file, its content and who you are. The step is done. The next build raises no Tripwire for that file while it stays as it is. A later change to it raises the Tripwire again.

**Undo it** records your call too. The next build first puts the file back as the branch's base has it, as a commit of its own (`Undo the change to …`), before setup or any Ticket. A file the base lacks is deleted. When no Ticket is left to build, Nightjar runs the check on that commit, and a red check hands the Feature back. The step is done once that commit lands, and the Logbook records a `tripwireUndone` entry. Until then the page shows it as **Undo on the next build**. If a later Session writes the same change again, the Tripwire comes back.

You can press the other button to change your call before the next build. The latest one holds. Both are writes from the page, refused from another site as the Fleet's are.

An edit to an existing test is never a Tripwire. It is listed under **Tests no Ticket asked to change**.

## A secret the Code host refuses

Nightjar does not scan for secrets. The Code host's push protection (on GitHub, secret scanning) does. When it refuses a push of a Feature's branch:

- Nothing is pushed. Nightjar keeps its work on the local `-attempt-secret` side branch.
- The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with the Cause **Secret found**. Its comment names each file and line the Code host gave, never the secret's value. Nothing Nightjar writes holds the value.
- A Pull-check fix or Conflict fix that was refused is set aside, and the body is left as it was.

**What to do.** Remove the secret from every commit of the branch in the checkout Nightjar runs in. Revoke the secret where it was issued, as it has left your hands. Then give the Go again.

## Ask for changes

Comment on the draft as you would for a colleague, then give the Feature the Go again, and a [Feedback round](learn/talk-back.md#a-feedback-round-nightjar-answers-you) answers your comments in one commit.

A comment in a resolved Review thread is not feedback, the one that starts the thread and every reply in it. So a reply such as "fixed in abc1234" in a resolved thread costs no round. This holds for a thread Nightjar resolved too: a later build's Review resolves the earlier Review's threads that no person replied in, and a reply in one of them afterwards is not feedback. Reopen the thread and its comments count again. A reply that [picks a Choice](#pick-a-choice) counts even in a resolved thread. A plain reply in a thread you left open, or in the conversation, is still feedback and starts a round on the next Go.

Only trusted people's feedback reaches the agent: the [`trusted`](configure.md#every-key) list when set, else people with write access (on Azure Repos, the project's Contributors group).

The round's commit has a `Factory-Feedback:` trailer naming what it answered. You resolve the threads.

When Nightjar throws a round away, it keeps the work on the `-attempt-feedback` side branch, gives the Feature [`needs-info`](reference/signals.md#needs-info) and comments on what it left unanswered. The body's Feedback section lists the rounds, their cost and what is still unanswered. When the build also leaves you something else, such as a Tripwire, the unanswered request is [one step of several](the-go.md#when-a-build-leaves-you-more-than-one-move), and the first step gives the Signal.

A Code host module without `feedback` and `reply` skips Feedback rounds.

### Without a Go

Under [`--watch`](reference/cli.md#nightjar-build) and [`--once`](reference/cli.md#nightjar-build), a **Request changes** review starts a Feedback round on its own: see [A request for changes](learn/talk-back.md#a-request-for-changes-no-go-needed).

It does so when no Feature with the Go is waiting, and the Feature is assigned to you and carries neither working nor needs info. The commit also gets a `Factory-Feedback-Asked:` trailer. A Feature that carries [`ready-for-human`](reference/signals.md#ready-for-human) loses it when the round starts, as your request answers what it waited on. On Azure Repos, the request is a vote of **Waiting for author**.

After 5 such rounds on one pull request, a request starts no round. The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human), and only a new Go starts another. [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists these Features as `would answer feedback on #N`. This needs a Code host with `openPulls`; GitHub and Azure Repos have it.

## Pick a Choice

When the Review leaves you an issue with [Choices](learn/the-review.md#choices-a-decision-only-you-can-make) (A, B, C), pick one by replying in its thread with its letter.

`b) keep the log line` picks **B**, with "keep the log line" as your note. The letter may be either case, followed by `.`, `)`, `:` or `,`. A pick from someone who is not trusted picks nothing.

An issue on a line the diff does not have gets its own place. On GitHub that is a comment headed `Decision N`; you pick with `2B` or `2 b keep the log line`. On Azure Repos it is a thread with no file. A later Review leaves earlier Decision comments as they are.

The next Feedback round carries out each pick and nothing more, and replies with what it did: `Answered in abc1234: B, Write the entry. …`. A round of picks only may change no file, for "accept it as is". If you pick twice before a round, the later pick counts.

Once you have picked on every person's issue, a round starts without a Go, as above. It counts toward the same 5. An advisory Review ([`review.fixRounds`](reference/factory-json.md#reviewfixrounds) 0) starts one too.

Once a round has carried out your pick, the issue is [settled](learn/the-review.md#settled-asked-once), and the body's Review section lists it under **Settled**. This needs a Code host module with `questions`.

After a round has answered your pick, a later reply in that thread is ordinary feedback.
