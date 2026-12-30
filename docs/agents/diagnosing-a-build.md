# Diagnosing a build

A person asks why a Feature's build went wrong, often from a screenshot of `nightjar ui`, or asks you to fix or rebase a Feature's branch. The build ran on their machine; most of what it knew stays there.

## What you can read

From GitHub (`gh api`, see `issue-tracker.md`):

- **The Status note**: Nightjar's one comment on the Feature, with its state, Tickets and earlier runs.
- **The draft pull request's body**: why it ended, what changed, what is red, waiting or open, the Tests, Review and Build folds (Built, Tripwires, Conflicts, Pull checks and Cost are in the last), and the `nightjar-publish` mark (`complete`, `approved`, `tripwire`).
- **The Feature's branch**, `factory/<id>-<slug>`: each commit's `Factory-` trailers say which Ticket, round or fix made it. Fetch it by name and compare it with `main`:
  - `git merge-base origin/<branch> origin/main`: the release it was cut from.
  - `git rev-list --count origin/<branch>..origin/main`: how far `main` has moved since.
  - the branch's pull requests, merged or open: a merged one means the branch's work is already on `main`, squashed, and the branch still holds the originals (#408). A Go on such a branch that cannot take `main` in (the catch-up or the Base merge clashes) is handed back before any Session, with the Cause Out of reach and a comment that links the merged pull request (#1351); the Logbook says which clashed: a `catchUp` entry with `end: 'conflicts'` for the catch-up, or a `baseMerge` entry with `end: 'undone'` and `handedBack: true` for the Base merge (git's worktree replays every branch whose merged work is not taken in, so expect the `catchUp` one). A branch that took the base in on an earlier Go, was rebuilt from the base, whose pull request was merged with a merge commit (the base holds its head), or whose base lacks the merge commit (merged into another branch) is not handed back for a clashing Base merge: it builds, and a Conflict fix takes the clash. Close the Feature, write a new one, or delete the branch and its worktree and give the Go again.

Only on the person's machine:

- **The Logbook**, `.factory/logbook/<id>.jsonl`: each Session, each check with how it ended and how long it took (`kind: 'check'`), each gate report a fix round got, each Review's issues, each Signal.
- **The Session Transcripts**, `.factory/logs/`, and `.factory/runs.jsonl` for cost and outcome.
- **The worktree**, `~/.nightjar/worktrees/<repo>-<hash>/<id>-<slug>`, with any commits not yet pushed. A Feature handed back with the Cause *secret found* has its commits there, unpushed, and a copy on the local `<branch>-attempt-secret`: the Code host's push protection refused the push (the file and line are in the Status note), so the secret has to leave the branch's history before the Go is given again.

When the cause is on the machine, ask for the Case file: `nightjar diagnose <id> --out case-file.md` (or **Copy Case file** on the Feature's page in `nightjar ui`). It holds the Logbook, the last gate report, the refused calls, the end of each failed Session, the faults, the cost, the worktree and the branch against `main`, and the Tracker and pull request. Say so, rather than guessing from a screenshot. `nightjar logbook --session <id> --full` shows one Session whole when the Case file cut it. A Session whose summary says a tool or command was denied had it refused by its settings: the `Refused calls` section names the command `allowedCommands` did not allow.

The general playbook (where each command runs, a refused command, a fault, a Stranded Feature, a stale branch, handing a Feature back) is the `/nightjar:diagnose` skill in `plugin/nightjar/skills/diagnose/SKILL.md`. This page keeps what is about Nightjar's own source.

## Where each command runs

Sessions run in the sandbox: no network, no port (`src/settings.ts`, ADR 0005). Nightjar's own `setup`, check and `serve` run outside it (`src/check.ts`). A check a Session runs can fail where Nightjar's passes, so "Check red" in the Logbook is Nightjar's own run, and its gate report is the real cause. A "check could not run" comment means the shell found no command or could not start it, which no fix round can mend: look at the worktree (`node_modules`, the Node version), not the code. Before a build or a revisit, Nightjar reruns the repo's `setup` when the worktree was never set up, or when a folder the last setup left (any top-level folder git ignores, such as `node_modules`) is gone, or when a lock file, `.nvmrc` or `mise.toml` changed after it ran (`SETUP_INPUTS` in `src/worktree.ts`), as a merge of `main` that bumped a dependency does (a Conflict fix reruns it after its own merge of the base too, before the check); so a "could not run" check, or a check that refuses a stale `node_modules`, is rarer on a reused worktree now. When that rerun itself fails, the Feature stops with a "the setup command … could not run again" comment (a draft's revisit is left alone) before any Session or check, with the end of the setup's output: read that, and fix the machine or the `setup` command.

## Stopped on a fault

"Stopped on a fault" with a stack trace is Nightjar's own code failing, not the Session's work or the check. The trace names the line in `src/` (`src/cli.ts` turns on source maps); a trace from a release before that names `dist/<file>.js`, whose source is `src/<file>.ts`.

1. Read the trace in `src/` and find which call failed.
2. A git or shell fault often turns on the person's worktree or repo, which only they can read: give them the command to run in `~/.nightjar/worktrees/<repo>-<hash>/<id>-<slug>` and ask for its output, rather than settling on a cause from the code alone.
3. Fix it test-first: a spec that fails with the person's exact message. `src/worktree.spec.ts` runs the worktree over a real git repo.

## A Session's command was refused

The skill says how to read a refused command. In this repo, `CLAUDE.md` names the commands a Session may run and `factory.json`'s `allowedCommands` lists them (`src/settings.ts`, `defaultMode: dontAsk`); `CLAUDE.md` or a Ticket naming a command the list refuses is the cause as often as the list: fix whichever is wrong.

## What you can't do from a cloud session

A cloud session pushes only to its own branch, or to a Feature's branch when the person says to (below): deleting a Feature's branch, removing a worktree, or stopping a run are the person's to do. Give them the commands.

## Fixing a Feature's branch from a cloud session

A person may ask you to rebase a Feature's branch or fix what its review found. Their worktree keeps the branch's old head, so a branch you rewrite is one their next run builds on top of the old head. Nightjar then fails to push, reads it as "a person has pushed", sets its own work aside on a local `<branch>-attempt-push`, and stops.

1. Tell the person to remove the Feature's worktree before they run Nightjar again: `git worktree list` finds it, `git worktree remove --force <path>` removes it. Their Tickets built on the old head are on the `-attempt-push` branch; ask them to push it under another name, and rebase its commits onto the new head like the rest.
2. Check out the branch detached, then rebase: `git checkout --detach origin/<branch>`, `git rebase origin/main`. A `git reset --hard` of your own branch is refused here.
3. Run the whole `npm run check`: a cloud session binds ports, so the `ui` and CLI specs run, which a Nightjar Session's sandbox cannot do. It needs Node 24, and `mise` is not on the machine; the environment's setup script installs Node 24 over the image's Node 22, and `node -v` says which is running.
4. Push with a lease on the head you rebuilt from, to the Feature's branch and to your own: `git push --force-with-lease=<branch>:<old-sha> origin HEAD:refs/heads/<branch>`. Ask the person first, since this rewrites a branch they and Nightjar build on.
5. Once pushed, the person hands the Feature back: remove `needs-info` or `ready-for-human`, add the Go, keep it assigned to them.
