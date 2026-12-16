# Your first Feature

Set up Nightjar in your repo and watch it build one small Feature, start to finish. It takes about ten minutes, and the build runs on your Claude plan.

## Before you start

- [Install](install.md) is done: [`nightjar --version`](reference/cli.md#nightjar---help) prints a version.
- You are in a git checkout whose `origin` is on GitHub or Azure DevOps, and you may create issues there.
- You have a command that checks your repo, such as `npm test` or `make check`, and it passes on a clean checkout.

## Steps

1. Go to the repo you want built and start the setup:

   ```bash
   cd ~/code/widgets
   nightjar init
   ```

2. **Confirm the setup.** `init` checks your machine, then guesses from your `origin` remote:
   - the Tracker and Code host (for `acme/widgets` on GitHub: GitHub Issues and GitHub);
   - the **check command** your repo already has, such as `npm test` or `make check`;
   - the commands the Coding agent may run;
   - an install command, such as `npm ci`.

   It shows one summary. Answer **yes**, or **no** to go through the questions one by one.

3. **Say yes or no to the agent file.** `init` shows a short Nightjar section, on how to file work Nightjar can build, and the file it goes in: your `AGENTS.md`, else your `CLAUDE.md`, else a new `AGENTS.md`. Answer **yes** to add it; **no** leaves the file as it is and the rest of the setup goes on.

4. **Let it check your repo.** `init` writes `factory.json`, adds `.factory/` to `.gitignore` and the section to your agent file, creates the Signal labels and the Nightjar mark's label on GitHub, then runs your check once. If the check fails now, fix that first: a check that fails on a clean checkout will stop every Ticket.

5. **Take the skills, or not.** `init` asks whether to copy the `nightjar-setup`, `nightjar-feature` and `nightjar-diagnose` skills into `.claude/skills`, so your Coding agent can write Features with you. A no copies nothing.

6. **Type one sentence.** `init` asks what to build and offers a safe first one: *"Add a short 'Built with Nightjar' note to the README"*. Press Enter to take it. It shows the Feature and its one Ticket, and asks before it makes them on your Tracker.

7. **Give the Go.** `init` prints a link to the new Feature. Open it on GitHub and:
   - assign it to yourself;
   - add the label [`factory-go`](reference/signals.md#factory-go).

   `init` waits, and notices within a few seconds.

8. **Watch it build.** The terminal shows each step live: the Session, the check, the review. A small Feature takes a few minutes.

9. **Open the draft pull request.** `init` ends with its link and a short recap of what to do next.

10. **Commit the setup** so it is there for next time and for your team:

    ```bash
    git add factory.json .gitignore AGENTS.md
    git commit -m "Set up Nightjar"
    ```

    Name `CLAUDE.md` instead of `AGENTS.md` if the section went there, leave it out if you said no, and add `.claude/skills` if you took the skills.

## What you'll see

- A new branch, `factory/<id>-<title>` ([`branchPrefix`](reference/factory-json.md#branchprefix) in `factory.json` changes the prefix), with one commit.
- A **draft** pull request that closes the Feature's issue when merged, once every Ticket is built and the check passes.
- A **Status note** comment on the Feature, saying what happened.

Nightjar worked in its own folder under `~/.nightjar/worktrees/`. Your checkout was never touched.

## If you stop halfway

Pressing Ctrl-C while `init` waits for the Go is fine. The Feature stays as it is. Give it the Go later and run [`nightjar --once`](reference/cli.md#nightjar-build).

## On Azure DevOps

It goes the same way, except that Signals are tags, which appear the first time they are used, and `init` reads your project's work item types for you ([`nightjar init` in full](init.md#an-azure-devops-origin)).

## Next

- Write real work: [Write a Feature](write-a-feature.md).
- Every question, file and flag of `init`, and how to script it: [`nightjar init` in full](init.md).
- A word you did not know on the way: point at it or tap it, as each word with a dotted underline shows what it means, or read [Words you'll meet](words.md).
