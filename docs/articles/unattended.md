# Run unattended

Keep a run going overnight: a Claude login that does not expire, and more than one login when one is not enough.

## Keep the login

Nightjar runs Claude Code as you, on your Claude login. A login can expire. When it does, the run stops until you [sign in again](#sign-in-again), and leaves the labels as they were.

For a run nobody watches, such as [`--watch`](reference/cli.md#nightjar-build) overnight, give Claude Code a long-lived token instead. First make one:

```bash
claude setup-token
```

**On macOS**, keep it in your Keychain. This command asks for the token, so paste it there:

```bash
security add-generic-password -a "$USER" -s claude-code-oauth-token -w
```

That is all. Nightjar reads the token from the Keychain itself, also when an app starts it without your `~/.zshrc`. If you set `CLAUDE_CODE_OAUTH_TOKEN` yourself, that token wins.

**On Linux**, set the token for Nightjar alone. For example, add this function to your shell's startup file, or have it read the token from your own secret store:

```sh
nightjar() {
	CLAUDE_CODE_OAUTH_TOKEN="<the token>" command nightjar "$@"
}
```

> [!WARNING]
> Do not export the token for every shell. It wins over the login of every `claude` you start, so a profile you sign in with `CLAUDE_CONFIG_DIR` no longer picks the account.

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

If two profiles are signed in to one account, `doctor` warns: see [Two profiles are one Claude account](troubleshooting.md#two-profiles-are-one-claude-account).

### Sign in again

Do this when a login expired, or to move a profile to another account. The terminal and [`nightjar logbook 42`](reference/cli.md#nightjar-logbook) also give the command.

- **For `default`**, run `claude auth login`.
- **For another profile**, run `CLAUDE_CONFIG_DIR=<its folder> claude auth login`.

Then start Nightjar again. It never signs you in or out itself.

## Use more than one Claude login

List the Claude logins you may use for this work, the one you prefer first. This list is your **Login pool**. A run works on the first login in it that has room. When that login reaches a limit, the work goes on at once on the next.

1. Sign each login in to a profile of its own, with a name you choose:

   ```bash
   CLAUDE_CONFIG_DIR=~/.claude-work claude auth login
   ```

   Your login in `~/.claude` is the profile `default`. Sign it in with `claude auth login` alone.

2. List them as `profiles` in [your own settings](settings.md), and take `profile` out if you set it:

   ```json not factory.json: your own settings, config.json
   {
   	"profiles": ["work", "default"]
   }
   ```

3. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor). It lists each login with its account:

   ```text
     ok    login work: ann@work.example (Acme), config /home/ann/.claude-work
     warn  login default: not signed in, config /home/ann/.claude, so a run passes over it. To sign it in: claude auth login
   ```

4. If a run is going, [stop it and start it again](run.md#stop-and-restart-a-run). It keeps the logins it started with.

### What happens when a login cannot go on

| What happened | What the run does | What you do |
| --- | --- | --- |
| One login reached its limit or your Usage reserve | Goes on at once on the next login, and uses this one again once its limit resets | Nothing |
| Every login reached one | Pauses until the first of them is free | Nothing |
| One login is signed out | Goes on at once on the next login, and skips this one from then on | Sign it in, then start the run again when it suits you |
| Every login is signed out | Ends, and the Feature keeps its Go | Sign one in, then start the run again |
| Your Daily limit is reached | Pauses, even while a login has room: the limit is the repo's | [Go on sooner](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing), or wait |

What the terminal shows you is under [When a login reaches its limit](#when-a-login-reaches-its-limit) and [When a login is signed out](#when-a-login-is-signed-out).

### When a login reaches its limit

Nightjar picks the login as each Session starts: the first in your list that is not paused. So two [Slots](learn/watching.md#a-slot-one-feature-at-a-time) may work on two logins at once.

When a login reaches its usage limit or your [Usage reserve](learn/spending-and-waiting.md#the-usage-reserve-room-you-keep-for-yourself), only that login is paused. A Session the limit cut off goes on at once on the next login, in the same worktree. It costs no extra fix round or try. The terminal says so:

```text
the login work is paused on Claude's five-hour usage limit until 14:05; its Session goes on with the login default
```

A Session can also start on another login than the work's last one did. The terminal then says why, once:

```text
the login work is paused on Claude's five-hour usage limit until 14:05; the work goes on from the login work to the login default
```

Once that login's window resets, new Sessions start on it again.

The run itself [pauses](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) only when every login in the pool is paused, and goes on when the first one is free. The Pause names each login as you wrote it in `profiles`, never by email:

```text
No login in your Login pool is free: work on Claude's weekly usage limit until Thu 3 Dec 09:00; default on Claude's five-hour usage limit until 14:05. The login default is free first, at 14:05 (in 2 h 10 min), and the run goes on then.
```

- **The reserve holds for each login.** One `usageReserve` is kept on every login in the pool.
- **Paid overage comes last.** With `useOverage`, Nightjar spends it only once every login is paused: see [Paid overage](learn/spending-and-waiting.md#paid-overage-past-your-plan).

### See which login a Session runs on

- **Today, in [`nightjar ui`](reference/cli.md#nightjar-ui)**: under **Building**, the **Login pool** lists each login: free, paused until when, or signed out. Each build says the login its Session runs on.
- **The Session's page**: its header names the login under **Login**.
- **[The Logbook](logbook.md#which-login-a-session-ran-on)**: each Session names its login, and each move says why the work moved.
- **Your own code**: [`readRun`](client.md) gives the pool and each running Session's login.

Your Tracker, pull requests and the Logbook name a login only as you wrote it in `profiles`. Its email and organization stay on your machine: in the terminal, on the page and in `.factory/status.json`.

### When a login is signed out

A login in the pool can expire while a run is going. The run then skips it, and the work goes on at once on the next free login. A Session that was running on it is resumed there where it can be. The terminal says so, with the command that signs the login in again:

```text
the login work failed to authenticate, so this run skips it from now on. Sign it in again, and the next run you start uses it: CLAUDE_CONFIG_DIR=/home/ann/.claude-work claude auth login
the login work is signed out; its Session goes on with the login default
```

1. Run the command it gives.
2. [Stop the run and start it again](run.md#stop-and-restart-a-run) when it suits you. A run that is going does not take the login back.

- **While the other logins are paused**, the run pauses too, until the first of them is free. The Pause names only the logins that are still signed in.
- **Only this run skips it.** Nightjar writes nothing to the login's folder, so another run may still use it.

### What to know about the pool

- **A login that is signed out from the start is a warning.** `doctor` and a run refuse only when no login in the pool is signed in.
- **Two logins on one account count as one.** Nightjar uses the first, and says so in `doctor` and as a run starts. A Pause in either folder holds both, and a run that skips the first does not use the second.

  The same email in two organizations is two accounts.
- **A Session goes on under another login.** Claude Code keeps each Session in the folder of the login that started it. Nightjar looks for it in the folder of every login in the pool, so keep a login in the list while its work is unfinished.

  A Session that cannot be resumed [starts its work again](learn/spending-and-waiting.md#the-usage-limit-what-your-claude-plan-allows).
- **A saved token is not in the pool.** If you only have a token from `claude setup-token`, sign a profile in to that account first. A run on the pool does not use `CLAUDE_CODE_OAUTH_TOKEN` or the Keychain's token.
- **A flag wins.** [`--profile`](reference/cli.md#nightjar-build) uses the one login it names, and [`--use-api-key`](reference/cli.md#nightjar-build) your API key. Both ignore the pool.

### Who the pool is for

List only logins you are entitled to use for this work, such as your personal plan and your seat in a work Team or Enterprise plan. The pool is not for stacking personal subscriptions.

Anthropic's [Claude Code legal page](https://code.claude.com/docs/en/legal-and-compliance.md) says the advertised Pro and Max limits "assume ordinary, individual usage". It says nothing about one person who uses several accounts. Nightjar cannot tell you that it is allowed, so check the terms of each plan you list.

## Go on with another account

A run that reaches Claude's usage limit [pauses](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing) until the limit resets. You need not wait if another of your Claude accounts has room. The terminal, and the notice on Today in [`nightjar ui`](reference/cli.md#nightjar-ui), say whose limit it is and give a command for each profile on another account:

```text
This is ann@work.example's limit (Acme). To go on now, stop this run and start it on another account:
  nightjar --watch --profile personal (ann@home.example)
```

1. [Stop the run](run.md#stop-and-restart-a-run).
2. Run the command. On the page, press **copy** beside it.

What it says depends on what is signed in on the machine:

- **A profile has a Pause of its own.** Its line says when that ends.
- **The run is on a Login pool.** It lists only accounts outside the pool, as the run goes on with those in it by itself. It leaves out a login of the pool that you signed in again too.
- **No other account is signed in.** It gives the command that signs one in to a new profile, then the one that starts the run there. Put a name of your own in place of `NAME`, the same in both.
- **The Sessions use a saved token.** It says the limit is a saved token's, whose account is not known, and lists every signed-in profile. One of them may be the token's own account.

With no run going, the page still names the account of a stored Pause, and gives no command.
