# The draft pull request

What Nightjar opens for each Feature, what its body tells you, and how to ask for changes.

## What you get

- **One branch** per Feature, named `factory/<id>-<title-slug>` (or under [`branchPrefix`](configure.md#branchprefix-name-nightjars-branches)). It has one commit per Ticket. On GitHub it is pushed to `origin`; on Azure Repos, to the repo `factory.json` names.
- **One draft pull request** per Feature. When the Review is on, its summary is the first comment.

Nightjar never merges, completes or abandons the pull request. It stays a draft unless you turn on [`publish`](configure.md#publish-take-ready-drafts-out-of-draft).

## How it closes your Tickets

On GitHub, each built issue is listed as `Closes #N`, so merging closes it. An Azure DevOps work item is listed as `AB#N`, which the [Azure Boards app](https://learn.microsoft.com/azure/devops/boards/github/) links once it is installed on the repo. A Tracker module's Ticket is listed in that module's own words.

On Azure Repos, each built Ticket from Azure DevOps Boards in the same organization is attached as a linked work item. A Ticket from anywhere else is linked by its page, because Azure Repos reads `#N` as one of its own work items. Azure Repos keeps 4000 characters of a description; Nightjar cuts a longer one, but never its references.

When every Ticket is built and the check passes, the Feature is listed too, so it closes with its Tickets. That is also true when the check is red only on the base.

## Read the body

Read **Your move** first, when there is one: it is what the build left for you to do. Then read **Check these choices**: it is where you check what the agent guessed. The body has these parts, in order:

1. **Why the build ended**, in one line, at the commit it ended on. For example: "Nightjar's build ended at `7ef6dbb`: it built 3 of 3 Tickets, and the check passed." It never says where the Feature stands now, as that changes once you push or merge. The Status note on the Feature says that ([ADR 0049](../adr/0049-the-pull-request-body-records-the-build-and-never-says-the-features-state.md)).
2. **Your move**, a box with one line for each thing the build left to you, and how to hand the Feature back. Each line links to where you act. A build that left you nothing has no box. See [Your move](#your-move).
3. **The summary**: the Feature's title, then a table. **Built** names the Tickets built, **Check** says whether the check passed and at which commit, **Review** counts the Reviews, the Review rounds, the criteria met and the issues left to a person, and **Cost** gives the run's estimated cost.
4. **Check these choices**: the choices each Ticket's Session made where the Ticket left the answer open. They are listed by Ticket, in build order. Nightjar keeps them in each commit message, so a later run still lists them.
5. **Tests no Ticket asked to change**: each existing test the branch edits or deletes that no Ticket or the Feature names. It refuses nothing: check that each one still tests what it did. A new test is not listed.
6. **The Review**, when it is on. The last Review comes first, with its summary and its acceptance criteria. Then **Still open** lists what it left, and **Settled** lists the issues you picked a Choice on. The rest is folded under **Review history**: each earlier Review and each Review round on one line, with its cost, and each issue the rounds declined once, with why.
7. **[Tripwires](#tripwires)**, when there are any.
8. **Cost**, folded: what each Ticket, Step, Review and Review round cost. The total is in the summary's **Cost** row. The models and tokens are in the Logbook and on [`nightjar ui`](reference/cli.md#nightjar-ui), not in the body.

When the check fails or could not run, a section says so and names the commit. A Conflict fix adds its record under **Conflicts**.

On Azure Repos, which shows neither GitHub's alert box nor its folds in a description, Your move is a plain quote that opens with **Your move**. Each fold's title is a bold line, with what it held under it. Nightjar rewrites them before it cuts the description to 4000 characters, so Your move is never cut.

### Your move

The box lists, one line each:

- each [Tripwire](#tripwires), to keep or undo;
- each Review issue left for a person, with the Choice the Review recommends and a link to its thread (see [Pick a Choice](#pick-a-choice));
- the Review's other issues, when its rounds ran out;
- each acceptance criterion the Review could not verify;
- a check that failed or could not run;
- tests that fail on the base too;
- Tickets left waiting;
- a note a Workflow wrote for you to read;
- a pause.

Its last line says how to hand the Feature back, such as "remove [`ready-for-human`](reference/signals.md#ready-for-human) and add [`factory-go`](reference/signals.md#factory-go)". The full sections stay further down the body. The box adds no Signal to the Feature.

## Tripwires

A **Tripwire** is a change no Ticket asked for to what judges the branch. Nightjar's own code looks for them on every push. No Session or Review decides it, so nothing in the diff can talk Nightjar out of one ([ADR 0050](../adr/0050-a-tripwire-holds-a-feature-for-a-person.md)).

Two things trip one:

- **A guarded file the branch changes, adds or deletes.** That is a file the check reads (`package.json`, `tsconfig*.json`, test runner, linter and formatter config, `pyproject.toml`, `Makefile` and the like), anything under `.github/workflows/`, `factory.json`, and the rules the Review reads (`CODING_STANDARDS.md` or the file [`review.standards`](reference/factory-json.md#reviewstandards) names, `CLAUDE.md`, `AGENTS.md` and the `rules` file). Add your own globs with [`tripwires`](configure.md#tripwires-guard-more-of-your-files).
- **An added line that skips a test or quiets a check**: `.skip(`, `.only(`, `xit(`, `xdescribe(`, `@pytest.mark.skip`, `t.Skip`, `eslint-disable`, `@ts-expect-error` or `@ts-ignore`. Prose files (`.md`, `.txt`) are not read.

A Tripwire refuses nothing. The push goes up and the Review runs. Then:

- The draft's **Tripwires** section lists each one, with the file and why it is guarded, or the line that tripped it.
- The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with the Cause **Tripwire**.
- `publish` never takes the draft out of draft while one holds.
- The Logbook records a `tripwire` entry for each.

A Pull-check fix or Conflict fix that adds one hands the Feature back the same way. When a build stops for another reason, such as a red check, the draft still lists the Tripwires, but they fire again at the next Go.

**To lift one**, pick one of these:

- Name the file in the Feature or a Ticket before the build.
- Undo the change on the branch, then give the Go again.
- Read it and give the Go again as it is. A file with the same content does not fire twice. A file that changed since does.

An edit to an existing test is never a Tripwire. It is listed under **Tests no Ticket asked to change**.

## A secret the Code host refuses

Nightjar does not scan for secrets. The Code host's push protection (on GitHub, secret scanning) does. When it refuses a push of a Feature's branch:

- Nothing is pushed. Nightjar keeps its work on the local `-attempt-secret` side branch.
- The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with the Cause **Secret found**. Its comment names each file and line the Code host gave, never the secret's value. Nothing Nightjar writes holds the value.
- A Pull-check fix or Conflict fix that was refused is set aside, and the body is left as it was.

**What to do.** Remove the secret from every commit of the branch in the checkout Nightjar runs in. Revoke the secret where it was issued, as it has left your hands. Then give the Go again.

## Ask for changes

Comment on the draft as you would for a colleague, then give the Feature the Go again. Nightjar runs one **Feedback round** before the Review: one commit that answers your comments, and a reply to each.

What counts as feedback:

- a review comment, on a line or in the conversation;
- a review with a body;
- a failed check on the head commit.

A comment in a resolved Review thread is not feedback, the one that starts the thread and every reply in it. So a reply such as "fixed in abc1234" in a resolved thread costs no round. This holds for a thread Nightjar resolved too: a later build's Review resolves the earlier Review's threads that no person replied in, and a reply in one of them afterwards is not feedback. Reopen the thread and its comments count again. A reply that [picks a Choice](#pick-a-choice) counts even in a resolved thread. A plain reply in a thread you left open, or in the conversation, is still feedback and starts a round on the next Go.

Only trusted people's feedback reaches the agent: the [`trusted`](configure.md#every-key) list when set, else people with write access (on Azure Repos, the project's Contributors group).

The round runs the check and its fix rounds. Its commit has a `Factory-Feedback:` trailer naming what it answered. You resolve the threads.

If the round's check stays red, it reports itself blocked, or it answers nothing, Nightjar throws it away. It keeps the work on the `-attempt-feedback` side branch, gives the Feature [`needs-info`](reference/signals.md#needs-info) and comments on what it left unanswered. The body's Feedback section lists the rounds, their cost and what is still unanswered.

A Code host module without `feedback` and `reply` skips Feedback rounds.

### Without a Go

Under [`--watch`](reference/cli.md#nightjar-build) and [`--once`](reference/cli.md#nightjar-build), a **Request changes** review starts a round on its own. It does so when no Feature with the Go is waiting, and the Feature is assigned to you and carries neither working nor needs info. The commit also gets a `Factory-Feedback-Asked:` trailer. A Feature that carries [`ready-for-human`](reference/signals.md#ready-for-human) loses it when the round starts, as your request answers what it waited on. On Azure Repos, the request is a vote of **Waiting for author**.

After 5 such rounds on one pull request, a request starts no round. The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human), and only a new Go starts another. [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists these Features as `would answer feedback on #N`. This needs a Code host with `openPulls`; GitHub and Azure Repos have it.

## Pick a Choice

When the [Review](configure.md#review) leaves an issue for a person with **Choices** (A, B, C), reply in its thread with the letter: `b) keep the log line` picks **B**, with "keep the log line" as your note. The letter may be either case, followed by `.`, `)`, `:` or `,`. A pick from someone who is not trusted picks nothing.

An issue on a line the diff does not have gets its own place. On GitHub that is a comment headed `Decision N`; you pick with `2B` or `2 b keep the log line`. On Azure Repos it is a thread with no file. A later Review leaves earlier Decision comments as they are.

The next Feedback round carries out each pick and nothing more, and replies with what it did: `Answered in abc1234: B, Write the entry. …`. A round of picks only may change no file, for "accept it as is". If you pick twice before a round, the later pick counts.

Once you have picked on every person's issue, a round starts without a Go, as above. It counts toward the same 5. An advisory Review ([`review.fixRounds`](reference/factory-json.md#reviewfixrounds) 0) starts one too.

A picked issue stays **settled**. Every later Review is told your pick and does not raise the issue again, even after a new Go. The body's Review section lists it under **Settled**. This needs a Code host module with `questions`.

After a round has answered your pick, a later reply in that thread is ordinary feedback.
