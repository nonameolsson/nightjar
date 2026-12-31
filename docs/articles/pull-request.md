# The draft pull request

Nightjar opens one draft pull request for each Feature. Read it, ask for changes if you want any, and merge it yourself.

## What you get

Each Feature gets one branch with one commit per Ticket, and one draft that [Nightjar never merges](learn/one-build.md#the-draft-pull-request). The branch is named `factory/<id>-<title-slug>`, or as [`branchPrefix`](configure.md#branchprefix-name-nightjars-branches) says. When the Review is on, its summary is the draft's first comment.

## How it closes your Tickets

Merging the draft closes the Tickets it built. It closes the Feature too, once every Ticket is built and the check passes ([how each Tracker lists them](learn/one-build.md#the-draft-pull-request)). A check that is red [only on the base](learn/trusting-the-check.md#base-failures-red-on-the-base-too) does not hold the Feature open.

With several drafts open, one merge can give the others conflicts. The Board of [`nightjar ui`](reference/cli.md#nightjar-ui) says which to merge first: [The Merge order](ui.md#the-merge-order).

## Read the body

Start with **Your move**, what the build left for you to do. Then read **Check these choices**, where the agent guessed. The body has these parts, in order:

1. **Why the build ended**, in one line, and at which commit. The Status note on the Feature says where it stands now ([why the body does not](../adr/0049-the-pull-request-body-records-the-build-and-never-says-the-features-state.md)).
2. **[Your move](#your-move)**, a box with what is left for you. There is none when the build left you nothing.
3. **The summary**, a table: **Built** names the Tickets, **Check** says whether it passed, **Review** counts what it found, and **Cost** is an estimate.
4. **Check these choices**, each Ticket's [Assumptions](learn/one-build.md#assumptions-where-the-agent-guessed).
5. **Tests no Ticket asked to change**, each existing test the branch edits or deletes unasked. It stops nothing, so check that each one still tests what it did.
6. **The Workflow**, when the Feature ran one: how each Step ended, and [what it left for you](workflows.md#see-what-a-step-left-for-you).
7. **The Review**, when it is on: its last summary and the acceptance criteria, then up to three lists. The rest is folded under **Review history**.
   - **Still open**: the issues left.
   - **Also noticed**: [advisory issues](learn/the-review.md#the-review-after-a-round-checks-that-round), which nothing waits on.
   - **Settled**: the issues you picked a Choice on.
8. **[Tripwires](#tripwires)**, when there are any.
9. **Cost**, folded, for each Ticket, Step and Review.

A check that failed or could not run has a section of its own. A Conflict fix adds one named **Conflicts**. The first use of a term links to [Words](words.md).

On Azure Repos, a description has no box and no folds. Your move is a plain quote there, and it always fits within the 4000 characters a description can hold.

### Your move

Do what each line of the box says. A line links to where you act, and can be about:

- a [Tripwire](#tripwires) to keep or undo;
- a Review issue with [a Choice to pick](#pick-a-choice), or one its rounds did not fix;
- an acceptance criterion the Review could not verify;
- the items a Workflow's Steps left for you;
- a check that failed, or tests that also fail on the base;
- Tickets left waiting, or a pause;
- a note a Workflow wrote for you.

The last line says how to hand the Feature back, such as "remove [`ready-for-human`](reference/signals.md#ready-for-human) and add [`factory-go`](reference/signals.md#factory-go)". A Pull-check fix or a Conflict fix that needs you adds its own line later.

## Tripwires

A Tripwire holds the Feature for you when its branch changes what judges it, and no Ticket asked for that ([why](learn/trusting-the-check.md#a-tripwire-the-branch-changed-what-judges-it)). The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human), and the draft's **Tripwires** section lists each file or line.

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

Guard more files with [`tripwires`](configure.md#tripwires-guard-more-of-your-files). An edit to an existing test is never a Tripwire: it is listed under **Tests no Ticket asked to change**.

## A secret the Code host refuses

When your Code host's push protection refuses a push that holds a secret, nothing is pushed. The Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) with the Cause **Secret found**. The comment names the file and line, never the value, and says to cancel the key first.

1. Revoke the secret where it was issued, as it has left your hands.
2. Remove it from every commit of the branch, in the checkout Nightjar runs in. The refused work is on the local side branch that ends in `-attempt-secret`.
3. Give the Go again.

Nightjar does not scan for secrets itself, so [turn push protection on](troubleshooting.md#doctor-warns-that-push-protection-is-off).

## Ask for changes

Comment on the draft as you would for a colleague, then give the Feature the Go again. A [Feedback round](learn/talk-back.md#a-feedback-round-nightjar-answers-you) answers your comments in one commit and replies to each. You resolve the threads.

- **Only trusted people's comments count:** the [`trusted`](configure.md#every-key) list when it is set, else people with write access. On Azure Repos that is the project's Contributors group.
- **A comment in a resolved thread does not count**, nor does a reply such as "fixed in abc1234" there. Reopen the thread, and it counts again and starts a round. See [Feedback that needs no change](learn/talk-back.md#a-feedback-round-nightjar-answers-you).

When a round cannot be finished, the Feature gets [`needs-info`](reference/signals.md#needs-info) and a comment that says how to go on. The pull request lists what is unanswered, under **Feedback**. The work is kept on the side branch that ends in `-attempt-feedback`. If the run pauses after that round, the Go goes back on instead, with no comment, and the next run tries your feedback again.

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
