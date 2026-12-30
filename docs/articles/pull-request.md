# The draft pull request

Nightjar opens one draft pull request for each Feature. Read it, ask for changes if you want any, and merge it yourself.

## What you get

Each Feature gets one branch with one commit per Ticket, and one draft that [Nightjar never merges](learn/one-build.md#the-draft-pull-request). The branch is named `factory/<id>-<title-slug>`, or as [`branchPrefix`](configure.md#branchprefix-name-nightjars-branches) says. When the Review is on, its summary is the draft's first comment.

## How it closes your Tickets

Merging the draft closes the Tickets it built. It closes the Feature too, once every Ticket is built and the check passes ([how each Tracker lists them](learn/one-build.md#the-draft-pull-request)). A check that is red [only on the base](learn/trusting-the-check.md#base-failures-red-on-the-base-too) does not hold the Feature open.

With several drafts open, one merge can give the others conflicts. The Board of [`nightjar ui`](reference/cli.md#nightjar-ui) says which to merge first: [The Merge order](ui.md#the-merge-order).

## Read the body

What you can see at once is what changed, and what asks something of you. The rest is a record, in three folds at the end. A part with nothing to say is left out, so a small change has a short body.

Start with **Your move**, what the build left for you to do. Then read **What changed**, and **Check these choices**, where the agent guessed. The parts in view, in order:

1. **Why the build ended**, in one line, and at which commit. When every Ticket is built and the check passed, it also says what the Review came to.
2. **Your move**, [a box](#your-move) with what is left for you.
3. **What changed**, [two or three sentences](#what-changed) on the problem and what is different now.
4. **Check these choices**, each Ticket's [Assumptions](learn/one-build.md#assumptions-where-the-agent-guessed).
5. **The check fails**, with the names of the failing tests, and the end of its output in a fold. A check that could not start is under **The check could not run**.
6. **Waiting**, the Tickets not built, and what each waits on.
7. **A note, not code**, when the Workflow wrote a note for you to read.
8. **Review issues still open**, each issue the last Review left.
9. **Tests not proven**, each test file that passes without the change too, when no Session said why ([Proof](proof.md#when-a-test-is-not-proven)).

The body records the build. The Status note on the Feature says where it stands now ([why the body does not](../adr/0049-the-pull-request-body-records-the-build-and-never-says-the-features-state.md)).

Then come the folds. Each title gives the result, such as "Review: approved after 2 Reviews, 9 of 9 criteria met", so open one only when you want its details:

- **Tests**: what the build's tests show:
  - the [Proof](proof.md) of each test file, a test that shows a bug, and flaky tests;
  - **Tests no Ticket asked to change**, each existing test the branch edits or deletes unasked. It stops nothing, so check that each one still tests what it did.
- **Review**: its last summary and the acceptance criteria, and what no longer asks anything of you:
  - **Also noticed**: [advisory issues](learn/the-review.md#the-review-after-a-round-checks-that-round), which nothing waits on.
  - **Settled**: the issues you picked a Choice on.
  - **Review history**: each Review and round before the last.
- **Build**: what was built, and how:
  - the Tickets, those What changed had no room for, and [how each Step ended](workflows.md#see-what-a-step-left-for-you);
  - each Conflict fix, Pull-check fix and Feedback round;
  - the Takes, the [Tripwires](#tripwires) in full, and the tests that are red on the base too;
  - a pause, and the [Evidence](running-app.md);
  - the cost, an estimate, for each Ticket, Step and Review.

A fix that runs after the build adds its record and its cost to the Build fold, never above Your move. A link in the box may not open a closed fold, so its line names the fold too. The first use of a term links to [Words](words.md).

On Azure Repos, a description has no box and no folds. Your move is a plain quote there, and it always fits within the 4000 characters a description can hold. Each fold's title is a line in bold above what it holds.

### Your move

Do what each line of the box says. A line links to where you act. The lines come in this order:

1. [Tripwires](#tripwires) to keep or undo, one line for each file. It gives how many added lines tripped and which patterns, or says that the branch changed the file.
2. Review issues with [a Choice to pick](#pick-a-choice), with the Choice the Review recommends.
3. Issues the Review's rounds did not fix, and acceptance criteria it could not verify.
4. What a Workflow's Steps left for you, one line for each item.
5. A check that failed, and tests that also fail on the base.
6. Tickets left waiting, a note a Workflow wrote for you, and a pause.

The box shows five lines. A last line counts the rest and says where they are, such as "and 3 more, under Build below".

A Step's item longer than 160 characters shows only its first sentence. When that sentence is too long as well, it is cut at a word and ends in "…". The Build fold holds the whole text.

The box ends by saying how to hand the Feature back, such as "remove [`ready-for-human`](reference/signals.md#ready-for-human) and add [`factory-go`](reference/signals.md#factory-go)".

A Pull-check fix or a Conflict fix that needs you puts its lines first. The limit still holds, so the lines it pushes out join the count.

Only the box is limited. The Status note, the Feature's steps and [`nightjar ui`](reference/cli.md#nightjar-ui) still list every move.

### What changed

Read it before you open the diff. You need not have read the Tickets.

The Review writes it, from the whole branch ([how](learn/the-review.md#what-changed-the-branch-in-a-few-sentences)). After a Review round, the next Review corrects it, so it describes the branch as the build left it.

Without the Review's words, it lists the first line of each built Ticket's own summary. That is so when the Review is off or paused, or did not say. The list shows six Tickets. A last line counts the rest, and the Build fold has them under **What the other Tickets changed**.

## Tripwires

A Tripwire holds the Feature for you when its branch changes what judges it, and no Ticket asked for that ([why](learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it)). The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human), and Your move has a line for each file. The draft's Build fold lists every Tripwire in full, under **Tripwires**.

**To lift one**, open the Feature's page in [`nightjar ui`](reference/cli.md#nightjar-ui), then its **To settle** tab and the Tripwire's step. Press a button for each file ([A Feature's page: its steps](feature-page.md#settle-its-steps)):

- **Keep this change** accepts the file as it is. A later change to it raises the Tripwire again.
- **Undo it** has the next build put the file back as the base has it, before any Ticket. If no Ticket is left, Nightjar runs the check on the result.

Then give the Go. Until that build starts, you can press the other button to change your mind.

Without the page, you can also:

- name the file in the Feature or a Ticket;
- undo the change on the branch yourself;
- give the Go again as it is, which accepts every file. This works only when the Tripwire is [all the build asks of you](the-go.md#when-a-build-leaves-you-more-than-one-move).

### What trips one

- **A guarded file that the branch changes, adds or deletes:**
  - what the check reads, such as `package.json`, `tsconfig*.json`, `pyproject.toml`, `Makefile`, and test runner, linter and formatter config;
  - anything under `.github/workflows/`;
  - `factory.json`;
  - the rules the Review reads: `CODING_STANDARDS.md` (or the file [`review.standards`](reference/factory-json.md#reviewstandards) names), `CLAUDE.md`, `AGENTS.md` and the [`rules`](reference/factory-json.md#rules) file.
- **An added line that skips a test or quiets a check:** `.skip(`, `.only(`, `xit(`, `xdescribe(`, `@pytest.mark.skip`, `t.Skip`, `eslint-disable`, `@ts-expect-error` or `@ts-ignore`. Lines in `.md` and `.txt` files do not count.
  - Text inside quotes on the line does not count.
  - A quote in a `/* */` comment pairs only with one in the same comment. A quote in a regular expression opens nothing.
  - Outside a test file, `.skip(` and `.only(` count only after `it`, `test`, `describe`, `suite`, `context` or `bench`, as in `test.describe.skip(` or `(it as any).skip(`. They also count on a chain that began on a line above, as in `] as const).skip(`.
  - Each line is read alone, and one that can be read two ways counts. So quoted text that runs over several lines may trip one.

A file that is the same as on the base branch now never trips one, even when the base got it after the branch was cut.

Guard more files with [`tripwires`](configure.md#tripwires-guard-more-of-your-files). An edit to an existing test is never a Tripwire: the draft's Tests fold lists it under **Tests no Ticket asked to change**.

## A secret the Code host refuses

When your Code host's push protection refuses a push that holds a secret, nothing is pushed. The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with the Cause **Secret found**, and the comment names the file and line, never the value.

1. Revoke the secret where it was issued, as it has left your hands.
2. Remove it from every commit of the branch, in the checkout Nightjar runs in. The refused work is on the local side branch that ends in `-attempt-secret`.
3. Give the Go again.

Nightjar does not scan for secrets itself, so [turn push protection on](troubleshooting.md#doctor-warns-that-push-protection-is-off).

## Ask for changes

Comment on the draft as you would for a colleague, then give the Feature the Go again. A [Feedback round](learn/talk-back.md#a-feedback-round-nightjar-answers-you) answers your comments in one commit and replies to each. You resolve the threads.

- **Only trusted people's comments count:** the [`trusted`](configure.md#every-key) list when it is set, else people with write access. On Azure Repos that is the project's Contributors group.
- **A comment in a resolved thread does not count**, nor does a reply such as "fixed in abc1234" there. Reopen the thread, and it counts again and starts a round. See [Feedback that needs no change](learn/talk-back.md#a-feedback-round-nightjar-answers-you).

When a round cannot be finished, the Feature gets [`needs-info`](reference/signals.md#needs-info) and a comment that says what is unanswered. The work is kept on the side branch that ends in `-attempt-feedback`.

### Without a Go

Submit a review with **Request changes**, and [`--watch`](reference/cli.md#nightjar-build) or [`--once`](reference/cli.md#nightjar-build) starts a Feedback round [with no Go](learn/talk-back.md#a-request-for-changes-no-go-needed). On Azure Repos, vote **Waiting for author**.

It starts when no Feature with the Go is waiting. The Feature must be assigned to you, and must not be working or need info. [`nightjar doctor`](reference/cli.md#nightjar-doctor) lists it as `would answer feedback on #N`.

After 5 such rounds on one pull request, the Feature gets [`ready-for-human`](reference/signals.md#ready-for-human), and only a new Go starts another.

## Pick a Choice

When the Review leaves you an issue with [Choices](learn/the-review.md#choices-a-decision-only-you-can-make), reply in its thread with the letter. Add a note after it if you like: `b) keep the log line` picks **B**.

An issue with no line on the diff has a place of its own:

- **On GitHub**, a comment headed `Decision N`. Comment with the number and the letter, such as `2B` or `2 b keep the log line`.
- **On Azure Repos**, a thread with no file. Reply there with the letter.

Once every such issue has a pick, a round starts without a Go, and counts toward the same 5. It does what you picked and nothing more, then replies with the commit. If you pick twice before it starts, the later pick counts.

The issue is then [settled](learn/the-review.md#settled-asked-once), and no later Review asks it again. A new reply in that thread is ordinary feedback.
