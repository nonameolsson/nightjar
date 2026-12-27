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

To pick an account by name instead, use [`--profile`](reference/cli.md#nightjar-build) (or `profile` in [your settings](settings.md#every-key)). It drops this token, does not read the Keychain, and uses that profile's folder. The `claude` line then names the account's email and organization. `--use-api-key` does not read the Keychain either.

### Which account each profile uses

[`nightjar doctor`](reference/cli.md#nightjar-doctor) lists each profile that is signed in, with its account. `default` is `~/.claude`, and `work` is `~/.claude-work`:

```text
  ok    profile default: ann@home.example (Ann), config /home/ann/.claude
  ok    profile work: ann@work.example (Acme), config /home/ann/.claude-work
  ok    saved token: used in place of the login of /home/ann/.claude, which is ann@home.example (Ann); --profile default uses that account
```

The `saved token` line shows only when the Sessions use a token. It names the account you would use without one, not the token's own.

To sign a profile in again, or to another account, run `CLAUDE_CONFIG_DIR=<its folder> claude auth login`. For `default`, run `claude auth login` alone. Nightjar never signs you in or out itself.

If two profiles are signed in to one account, `doctor` warns: see [Two profiles are one Claude account](troubleshooting.md#two-profiles-are-one-claude-account).

## A Pause on the usage limit

A run that reaches Claude's usage limit pauses until the limit resets, loses no work, and goes on by itself: see [The Usage limit](learn/spending-and-waiting.md#the-usage-limit-what-your-claude-plan-allows).

### Go on with another account

You need not wait if another of your Claude accounts has room. The terminal, and the notice on Today in [`nightjar ui`](reference/cli.md#nightjar-ui), say whose limit it is and give a command for each profile on another account:

```text
This is ann@work.example's limit (Acme). To go on now, stop this run and start it on another account:
  nightjar --watch --profile personal (ann@home.example)
```

1. [Stop the run](run.md#stop-and-restart-a-run).
2. Run the command. On the page, press **copy** beside it.

What it says depends on what is signed in on the machine:

- **A profile has a Pause of its own.** Its line says when that ends.
- **No other account is signed in.** It gives the command that signs one in to a new profile, then the one that starts the run there. Put a name of your own in place of `NAME`, the same in both.
- **The Sessions use a saved token.** It says the limit is a saved token's, whose account is not known, and lists every signed-in profile. One of them may be the token's own account.

With no run going, the page still names the account of a stored Pause, and gives no command.
