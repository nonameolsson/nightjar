# Run unattended

Keep a run going overnight: the login that must not expire, and the Pause when Claude's usage limit is reached.

## Keep the login

Nightjar runs Claude Code as you, on your Claude login. A login can expire. When it does, Nightjar **pauses**: it leaves the labels as they were, and the terminal and [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) say how to sign in again. Run `claude auth login`, then start Nightjar again.

For a run nobody watches, such as [`--watch`](reference/cli.md#nightjar-build) overnight, give Claude Code a long-lived token instead:

1. Make one:

   ```bash
   claude setup-token
   ```

2. On macOS, keep it in your Keychain. This asks for the token; paste it:

   ```bash
   security add-generic-password -a "$USER" -s claude-code-oauth-token -w
   ```

That is all on macOS: when `CLAUDE_CODE_OAUTH_TOKEN` is not set, Nightjar reads the token from this Keychain item itself, so it reaches the Sessions in any shell, including one an app starts without your `~/.zshrc`. A token you set yourself wins. On Linux, set it for Nightjar alone, for example with a function in your shell's startup file: `nightjar() { CLAUDE_CODE_OAUTH_TOKEN="<the token>" command nightjar "$@"; }`, or read the token from your own secret store there. Do not export it for every shell: the token wins over the login of every `claude` you start, so a profile you sign in with `CLAUDE_CONFIG_DIR` no longer picks the account.

Run [`nightjar doctor`](reference/cli.md#nightjar-doctor): it names the account the Sessions run as, and ends that line with "token from the Keychain" when it used the Keychain's. `--profile` (or `profile` in your settings) drops this token, does not read the Keychain, and uses that profile's folder. `--use-api-key` does not read the Keychain either. To sign a profile in again, run `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. See [When the run pauses](limits.md#when-the-run-pauses).

## A Pause on the usage limit

A run that reaches Claude's usage limit pauses, and the Pause belongs to the Claude login, not to the repo (ADR 0019). Nightjar stores it in the login's config folder (`CLAUDE_CONFIG_DIR`, else `~/.claude`; `--profile` and `profile` pick another) as `nightjar-pause.json`, so every repo's run on that login, and [`nightjar ui`](reference/cli.md#nightjar-ui) with no run going, sees which limit it was and when it ends. A run you start before that time says it is paused, which limit and until when, and starts no Session: [`--watch`](reference/cli.md#nightjar-build) waits and goes on at the reset, [`--once`](reference/cli.md#nightjar-build) and `nightjar <id>` end with exit code 1. A Pause whose reset has passed is forgotten. The daily limit's Pause stays in the repo's `.factory/`. [`nightjar ui`](reference/cli.md#nightjar-ui) finds the login from the terminal's environment and the `profile` in `config.json`; a run started with `--profile` on another login than that is shown only through its own repo's page.

A Pause on the usage limit loses no work (ADR 0019). The Session the limit cut off, in a Ticket's build, a Quick round, a fix round, a Step, a Review round or a Feedback round, leaves the Feature's worktree as it was, and a note beside it in git's own folder for the worktree (`nightjar-cut`) records the Session, what its piece of work had spent and how many fix rounds and Quick rounds it had begun. While that note is there, a run opens the worktree as it stands, without cleaning it or taking in the remote branch. After the reset, the next build goes straight to that piece of work and resumes the same Session (`claude --resume`) with a prompt to go on from where it stopped. It runs under what is left of the same cap, and the fix rounds and Quick rounds go on counting from where they were, so the resumed Session spends no fix round, retry or attempt. The Logbook shows the Pause between the Session's two halves, followed by "Session resumed".

A Session that can no longer be resumed has its work thrown away onto an attempt branch, and its piece of work runs again from the start, as any other Pause's does. That happens when Claude Code no longer has the Session on this machine, or when the build no longer goes to its piece of work next, such as a Ticket that lost its ready Signal. The daily limit's Pause comes before a Session starts, so a Session it holds up is not cut off: work in flight goes as before, unless it was resumed from a cut, which stays kept. A Usage reserve also comes before a Session starts, but it is the Claude login's limit: when it refuses a Quick round or a fix round of work whose Session already ran, that work is kept and its Session resumed after the reset, as for a cut.

Other pauses and retries: [Limits](limits.md#when-the-run-pauses).
