# Troubleshooting

Something stopped, or nothing started. Start here.

## First: run `doctor`

```bash
nightjar doctor
```

It checks your machine, your sign-ins and `factory.json`, and lists the Features it would build, without building anything. Every line is `ok`, `FAIL` (with how to fix it) or `skip`. Fix the `FAIL` lines from the top.

To check one Feature's Tickets:

```bash
nightjar doctor 42
```

## Nightjar won't start

| You see                                     | Do this                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------- |
| It refuses because `ANTHROPIC_API_KEY` is set | Unset it, or pass `--use-api-key` to pay through the API on purpose. |
| `sandbox` fails (Linux, WSL2)               | Install `bubblewrap` and `socat`.                                       |
| It says Windows is not supported            | Use WSL2. Native Windows and WSL1 can't run Claude Code's sandbox.      |
| It stops because git can't sign             | Unlock your signing key (for example, start your GPG or SSH agent).     |
| A field in `factory.json` is wrong          | The message names it. Fix it and run `doctor` again.                    |

## A Feature isn't being built

Check, on the Tracker:

- Is the Feature **assigned to you**?
- Does the **Feature** (not a Ticket) carry the Go, `factory-go`?
- Does each Ticket carry `ready-for-agent`?
- Is a Ticket blocked by something outside the Feature that is still open? It waits until that is closed.
- Did you stop a run earlier? Nightjar takes the Go off when it starts a Feature: put it back.

`nightjar doctor` lists what it would build, and `nightjar doctor 42` says what a Feature's Tickets lack.

## A Ticket came back with `needs-info`

Read Nightjar's comment on it: it ends with a **Next step**. Common reasons:

- **No acceptance criteria.** Add an `Acceptance criteria` checklist to the Ticket.
- **The agent had a question.** Answer it in a comment.
- **The check stayed red.** Read the pull request: it shows the failing tests.

Then take `needs-info` off, put `ready-for-agent` back on the Ticket, and give the Feature the Go again.

## A Feature stopped because GitHub or the network was unreachable

Nothing in the Feature is wrong, and you need not do anything yet: Nightjar tries it again by itself. A build that stops on a **passing fault** (the network, a service that is overloaded or unreachable) gets the Go back, a Status note that says **Paused** until its next try, and a comment that names the fault and the time. It takes the Feature again on its own, 5 and then 15 minutes later, three tries in all.

In `nightjar ui`, the Feature is not in **Your move**. **Running** lists it beside the Queue with its Cause, **Passing fault**, the fault's first line, the try that comes (`next try 2 of 3`) and a countdown, and the Board's Queue shows the same line. Its Logbook page (`/features/42`) lists each try with its fault.

If the third try stops on a passing fault too, the Feature gets `needs-info` and lands in Your move under **Passing fault**, and its comment says the tries ran out. The outage is lasting: check that the machine can reach GitHub, then give the Go again. To build a Feature before its next try, run `nightjar 42`; to stop the retries, take the Go off.

## The check stayed red after a Ticket

The Feature gets `needs-info` and a comment that opens **The check still fails after Ticket #N**, then says why Nightjar stopped its fix rounds: it ran all of them, a round left the same failure as before, or the money cap was reached. Under **What failed** it names the check command, the branch and the failing tests, and quotes the end of the output; the pull request holds more.

Do what its **Next step** says: run the check on that branch yourself, fix what fails, and push the fix to the branch. Then take `needs-info` off the Feature and give it the Go. Nightjar takes in your push and goes on from there.

## The check fails on every Ticket

Run your check yourself on a clean checkout. If it fails there, Nightjar can't make it pass either. Fix it first, then give the Go again.

A draft with a "Red on the base too" section is this case: Nightjar ran the check on the base commit, and it fails the same tests there. The Feature kept building, and stays incomplete until the base is fixed.

## The agent couldn't run a command

To see which commands were refused, run `nightjar logbook 42`: each refused call has a `refused:` line under its session. In `nightjar ui`, the session's page has a **Refused** field, and the call is tagged refused in the transcript ([The Logbook](../../README.md#the-logbook)).

- **An install, such as `npm install`.** The agent has no network. Put installs in `setup` ([Configure](configure.md#setup-install-what-the-build-needs)).
- **A test command with a file name.** `npm test` allows only exactly `npm test`. Add `npm test *` to `allowedCommands`.

## My comments are ignored

Only comments from people with write access (or on the `trusted` list in `factory.json`) reach the agent. On Azure DevOps, that means the project's Contributors.

## Nothing is happening, and the terminal says it paused

The daily limit (or your Claude plan's limit) was reached. Nightjar waits and carries on by itself. Raise `dailyUsd` in your own settings if you want it to do more each day ([Configure](configure.md#your-own-settings)).

If it says the Claude Code login **failed to authenticate**, your login expired or was signed out. Nightjar left the labels as they were. A `--watch` run stops on it rather than trying again every 30 minutes. Sign in again with `claude auth login`, then start Nightjar again. For unattended runs, see [Keep the login for unattended runs](run.md#keep-the-login-for-unattended-runs).

## The costs look about twice what they should

A Nightjar from before the fix recorded each Quick round and fix round at the whole session's cost so far, so the ledger counted a build's dollars again for every round. Repair the ledger once in each repo, with no run going there: `nightjar repair-ledger --dry-run` shows what it would change, and `nightjar repair-ledger` changes it, keeping the old file beside it ([the README](../../README.md#repair-an-older-ledger-nightjar-repair-ledger) has the details).

## Still stuck?

Read what happened, step by step:

```bash
nightjar logbook 42
```

Or open `nightjar ui` and click the Feature. The [README](../../README.md) has the full detail of every command.

To ask Claude Code why, give it the Feature's Case file, one Markdown document of everything Nightjar knows of the Feature (this machine's Logbook, transcripts and gate report, and what the Tracker and the Code host say of its Signals, Tickets and pull request), rather than pasting them one at a time:

```bash
nightjar diagnose 42 --out case.md
```

With the `nightjar` plugin, `/nightjar:diagnose 42` in Claude Code does this for you: on the machine that builds it runs `nightjar diagnose 42` itself, and in a cloud session it asks you for the file. Without the plugin, `nightjar init --skills` copies it as `nightjar-diagnose`.

In `nightjar ui`, the same Case file is one press away: open the Feature's page and press **Copy Case file** at the top, then paste it into the conversation. The button reads "Copying…" while it works, then "Copied"; if your browser refuses the copy, the page shows the text selected, so press Ctrl+C (Cmd+C on a Mac). It needs no terminal, and it holds the same sections as `nightjar diagnose 42`.

If the Tracker or your login is the trouble, `--offline` makes the Case file without calling either. Tokens and your home folder are taken out, and it is capped near 60 KB, so paste or attach it as it is ([Diagnose a stuck Feature](../../README.md#diagnose-a-stuck-feature-nightjar-diagnose)).
