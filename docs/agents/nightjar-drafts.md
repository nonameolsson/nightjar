# Working on a Nightjar draft

A draft pull request that Nightjar opened is still Nightjar's build. Its run reads the pull request again on the next Go. Work on it so that the next run does what you expect.

## Settling the Review's items

The Review posts its comments under the person's login, signed "Built by Nightjar". Items tagged "(a person's to settle)" block the draft. The body's Still open lists them.

- **Resolve the thread once an item is settled.** A reply in a resolved Review thread is not Feedback, so a note such as "fixed in abc123" there costs no round. Settle an item by replying with its Choice letter (a pick counts even in a resolved thread), or by resolving the thread. Resolve the thread before the Go, not after: a thread you leave open keeps its replies as Feedback. A thread Nightjar resolved itself (a later Review resolves the earlier Review's threads that no person replied in) hides its replies the same way: reopen it before you reply in it if the reply is a request.
- **A plain reply in an open thread, or in the conversation, still counts as Feedback.** A comment without the "Built by Nightjar" footer starts a Feedback round on the next Go. A reply that asks for nothing, such as "thanks", does not fail the Feature: the Session answers it as needing no change, and the round lands as a commit with no file in it. It still costs a Session and a check, so resolve the thread before the Go when nothing is left to do there.
- Show the person every reply you draft before you post it.
- Before you act on a finding that something is "new", read main's copy with `git show origin/main:<path>`. The Review can compare against an old base: on PR 1065 it called a `NO_SPEC_CHANGE` entry new when main already had it.

## Before the Go

Check each of these on the pull request's head commit:

1. CI is green.
2. It has no merge conflict. A draft that waits in the Merge order needs no fix by hand: its card in `nightjar ui` names the pull request to merge first, and a Conflict fix resolves it at its turn. Neither does a handed-back draft whose card says "Nightjar resolves the conflict", with the pull request that goes first. Where the drawer lists the conflict as a step, it is the person's to resolve.
3. Every "(a person's to settle)" item has an answer.

To give the Go, take `needs-info` or `ready-for-human` off the Feature and add `factory-go` (`issue-tracker.md`). Only do it when the person asks. Expect a Review round within minutes, even on a build whose body says it is paused.

## A conflict

A pull request with a merge conflict gets no CI at all: no check runs on its head. Merge `main` into the branch to start CI again, unless Nightjar resolves it at its turn (above). Never report a conflicting draft as "waiting on review".

## A merge while the run goes on

If a Feature's pull request merges while its run still goes on, the run opens no new draft, pushes nothing and writes **Merged** on the Status note. A late commit, often from a Feedback or Review round, stays on the Feature's local branch, unpushed, in the checkout Nightjar runs in; the note says so. To keep that work, compare the local branch with `main` and move the late commit onto a fresh branch.
