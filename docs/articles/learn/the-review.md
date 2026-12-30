# The Review

The agent that wrote the code is the worst judge of it.

It read the Ticket one way and built it that way. Its tests check what it built, so your check passes. Ask it whether the work is done, and it says yes. So the first real reader is you, and you find the misread spec, the broken house rule and the untested criterion yourself.

So before the draft opens, Nightjar has the whole change read again, by fresh Sessions that did not write it. They fix what they can, and leave you only what is yours to decide.

## The Review: a second reader before the draft

The **Review** reads the Feature's whole change after the last Ticket, before the draft pull request opens. It is on unless you turn it off with [`review.enabled`](../reference/factory-json.md#reviewenabled).

The Review lists **issues**. It changes no file itself. What happens to each issue depends on who should fix it.

## Standards and Spec: two readers who never meet

The Review is two Sessions, each fresh, each with its own cap. Each reads the diff on one **axis**:

- **Standards** holds the diff to your repo's rules, such as `CODING_STANDARDS.md` and `CLAUDE.md`. It never sees the Feature, so it judges the code, not the intent.
- **Spec** asks whether the code does what the Feature and its Tickets ask, correctly and with tests. It never sees your rules.

Kept apart, neither colours the other. A spec that asks for a shortcut cannot talk Standards out of a rule. A tidy diff cannot talk Spec out of a missing behaviour.

Spec also answers each acceptance criterion of each Ticket: `met`, `not met` or `unverified`. `unverified` means the code may do it, but nothing in the change, such as a test, shows that it does. The draft shows the answers as a checklist.

Spec runs nothing itself. So Nightjar tells it when your check passed on the commit it reads. A criterion such as "`npm test` passes" is then `met` when your check runs that command. When Nightjar knows of no such check, as after a restart, the criterion stays `unverified`.

<details>
<summary>What Standards reads, and when it is skipped</summary>

- Standards reads your rules from the base branch, not from the Feature's branch. A Feature that edits `CLAUDE.md` is reviewed against the old one, so no Feature can loosen its own Review.
- The rules are the file [`review.standards`](../reference/factory-json.md#reviewstandards) names (`CODING_STANDARDS.md` when the base branch has one), `CLAUDE.md`, `AGENTS.md` and the [`rules`](../reference/factory-json.md#rules) file.
- When the base branch has none of them, Standards is skipped. It starts no Session, and holds nothing back.
- Nightjar adds no reviewer from another vendor. A second opinion is your Code host's to add ([ADR 0013](../../adr/0013-a-second-opinion-is-the-code-hosts-not-nightjars.md)).

</details>

## What changed: the branch in a few sentences

You open the draft and have not read the Tickets. What is this change for?

Spec has just read the Feature and the whole change, so it writes that down: two or three plain sentences, on the problem and then on what is different now. The draft shows them under [**What changed**](../pull-request.md#what-changed). They change no verdict and make no issue.

Each Review of a build writes them for the whole branch as it then stands. A later Review gets the last words, and corrects what a Review round changed. When its Spec axis does not finish, the draft keeps the last ones. The Logbook keeps each Review's words with that Review.

## Issues: whose fix is it?

Each issue names its axis and who should fix it:

- **`agent`**: a Session can fix it, such as a missing test or a rule the code breaks.
- **`person`**: only you can settle it, such as a decision or a trade-off.

The Review's findings are never Feedback. They go to a Review round, or to you.

## The verdict: Nightjar decides, not the model

The Review **approves** only when both axes finished, found no issue that holds it back, and left no criterion `not met`. Otherwise it asks for **changes**. Nightjar works this out from what the axes listed. No Session gets to say "close enough".

After a round, some new issues [do not hold it back](#the-review-after-a-round-checks-that-round).

An `unverified` criterion is not let through either. It becomes an `agent` issue, so a Session adds what shows it.

<details>
<summary>A criterion met on tests that prove nothing</summary>

A criterion Spec calls `met` can rest only on tests that pass with or without the change. [Proof](trusting-the-check.md#proof-and-the-reviews-spec-verdict) finds those. When every test that names a criterion is found not to prove it, the criterion counts as `unverified`, and becomes an `agent` issue too.

</details>

## A Review round: the fix before you read

You should not have to ask for what a Session can fix. So an `agent` issue starts a **Review round** before the draft opens.

A Review round is a Session that gets the Review's `agent` issues and fixes them. Your check runs, with its fix rounds, as for a Ticket. It lands as one commit on the branch, with a `Factory-Review:` trailer. Then both axes read again.

A round may decline an issue, with its reason. The next Review is told why, and the draft lists it. A round never gets a `person` issue, and a Review with only those runs no round.

A build gets only so many rounds ([Limits](../limits.md#every-limit-its-default-and-its-key)), and [`review.fixRounds`](../reference/factory-json.md#reviewfixrounds) changes how many.

<details>
<summary>When a round fails, and when rounds do not run</summary>

- A round whose check stays red, that reports itself blocked, or that changes no file is thrown away. Its work is kept on the branch's `-attempt-review` side branch, and no more rounds run.
- Rounds run only on a complete Feature, with every Ticket built. The Review of a partial build is advisory: it reports, and fixes nothing.
- With [`review.fixRounds`](../reference/factory-json.md#reviewfixrounds) at `0`, every Review is advisory.

</details>

## The Review after a round checks that round

A fresh read of a large change nearly always finds something new. So a Review that follows a round does not judge the whole change again. Each axis gets the issues the last Review raised on it, how the round answered each, and what the round changed. It still sees the whole change, for context.

It answers each of those issues: **fixed** or **still there**. For one still there it says why, and the next round is told. Then it lists what is new:

| What it finds | Does it hold the Review back? |
| --- | --- |
| An issue of the last Review, still there | Yes |
| A new issue on lines the round changed | Yes, as the round made it |
| A new issue anywhere else | No. It is **advisory** |
| A criterion `not met` or `unverified` | Yes, wherever it sits |

Spec says who fixes a `not met` criterion. One that needs your decision is a `person` issue, and no round gets it.

An advisory issue is shown and nothing more. No round gets it, and the Feature does not wait on it. The draft's Review fold lists it under **Also noticed**, and so does the Review on the Feature's page in [`nightjar ui`](../ui.md). Fix it or leave it.

The first Review of a build reads the whole change. So does the first one after a [Feedback round](talk-back.md#a-feedback-round-nightjar-answers-you) or a new Go. No Review runs after a [Conflict fix](talk-back.md#a-conflict-fix-nightjar-merges-your-base-in), so the next build's first Review reads what it merged.

## When rounds run out

The draft opens anyway. It lists every issue left in view, under **Review issues still open**, and an issue on a line gets a **Review thread** there. The comment on the pull request carries the last Review, and the body's Review fold lists each Review and round in order.

If any issue is still open, the Feature gets [needs a person](signals-and-the-go.md#needs-info-and-needs-a-person-nightjar-hands-it-back) with the Cause **Review not satisfied** ([Every Cause](the-cause.md#five-families-what-kind-of-move)). A `person` issue goes straight there, with no round. An open issue also keeps the draft from being [Published](talk-back.md#publish-out-of-draft) on its own.

Then the move is yours:

1. Settle each `person` issue on the draft.
2. For the `agent` issues left, give the Go.

The new build starts with a Review round that fixes the `agent` issues. If you already fixed one, the round says so and leaves it. Then the Review reads the whole change again.

## Choices: a decision only you can make

A `person` issue is often a choice between a few known ways. Then the Review offers them as **Choices**, lettered **A** onward. **A** is always the one it recommends. Each says what follows from it.

You pick one by replying in the issue's Review thread with its letter, such as `b`. The rest of your reply is a note to the Session. A pick is Feedback, so a [Feedback round](talk-back.md#a-feedback-round-nightjar-answers-you) carries it out, and does nothing more. "Accept it as is" can be a pick that changes no file.

Under [`--watch`](../reference/cli.md#nightjar-build) or [`--once`](../reference/cli.md#nightjar-build), that round starts with no Go once every `person` issue of the last Review has a pick ([A request for changes](talk-back.md#a-request-for-changes-no-go-needed)). The steps, and where to reply on an issue with no line: [Pick a Choice](../pull-request.md#pick-a-choice).

## Settled: asked once

Once a Feedback round has carried out your pick, the issue is **settled**. Every later Review is told your pick and your note, and does not raise the issue again, even in a build after a new Go.

So you make a decision once. The draft's Review fold lists the issue under **Settled**, with the Choice, who picked it and the commit that carried it out. Why it was built this way: [ADR 0020](../../adr/0020-a-persons-issue-offers-choices-and-a-pick-outlasts-the-build.md).

## One Review, start to finish

Nightjar built both Tickets of #42 in `acme/widgets`, a dark theme and its toggle. The Review reads the change:

| What the Review found | Axis, who fixes | What happened |
| --- | --- | --- |
| The toggle's colors are written out, where `CODING_STANDARDS.md` says use the theme's | Standards, `agent` | a Review round uses the theme's colors |
| "The toggle remembers your choice after a reload" is `unverified`: no test reloads | Spec, `agent` | the same round adds the test |
| Should new users start in dark or in light? A: follow the system setting. B: light. | Spec, `person` | the draft opens with it under Review issues still open, and the Feature gets needs a person |

The second Review finds nothing more for a Session. You reply `a` in the thread. The Feedback round makes the toggle follow the system setting, and the issue is settled. The next Review approves.

## What it unlocks

The draft you open has already been read twice, against your rules and against your spec, by Sessions that did not write it. What a Session could fix is fixed.

What is left is what only you can decide, each with its Choices and the one recommended. You reply with a letter, and the decision holds for every Review after.

Next: [Is the check telling the truth?](trusting-the-check.md)
