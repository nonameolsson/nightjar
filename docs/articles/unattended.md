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

Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) to see that the Sessions use the token. Claude does not say whose token it is, so the `claude` line reads "a saved token, account not known". It ends with where the token came from: "token from the Keychain" or "token from CLAUDE_CODE_OAUTH_TOKEN".

To pick an account by name instead, use `--profile` (or `profile` in your settings). It drops this token, does not read the Keychain, and uses that profile's folder. The `claude` line then names the account's email and organization. `--use-api-key` does not read the Keychain either. To sign a profile in again, run `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. See [When the run pauses](limits.md#when-the-run-pauses).

## A Pause on the usage limit

A run that reaches Claude's usage limit pauses until the limit resets, loses no work, and goes on by itself: see [The Usage limit](learn/spending-and-waiting.md#the-usage-limit-what-your-claude-plan-allows).
