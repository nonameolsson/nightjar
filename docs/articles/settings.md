# Your own settings

What is yours rather than the repo's, such as how much Nightjar may spend a day or how many Features it builds at once, lives outside the repo, in `config.json` under `$XDG_CONFIG_HOME/nightjar/` (`~/.config/nightjar/` when `XDG_CONFIG_HOME` is not set). The file is optional, and so is each key:

```json not factory.json: your own settings, config.json
{
	"dailyUsd": 25,
	"parallel": 2
}
```

Nightjar refuses to start when the file is not JSON or a key is wrong or unknown, and names each one. `doctor` lists what it read.

## Change a setting

Use [the Settings page of `nightjar ui`](ui.md#settings), or edit `config.json` by hand. Your phone has fewer fields: see [What your phone can change](phone.md#what-your-phone-can-change).

## When a change counts

A [`--watch`](reference/cli.md#nightjar-build) run picks up most changes by itself, within seconds, from the page or by hand:

| Key | A running [`--watch`](reference/cli.md#nightjar-build) |
| --- | --- |
| `dailyUsd`, `usageReserve`, `useOverage` | takes it up |
| `parallel`, `pollSeconds`, `pauseMinutes`, `backoffSeconds` | takes it up |
| `assignee`, `profile`, `profiles`, `app` | says once that it counts after a restart: [stop the run and start it again](run.md#stop-and-restart-a-run) |
| `stuckMinutes`, `costlyShare` | does not use it; the Fleet follows it at once |

- **Work in progress finishes.** A Session keeps what it started with. With fewer Slots, no new Feature starts until the ones being built fit.
- **A Pause can end early.** Raise `dailyUsd` by at least a dollar over the day's spend, or lower `usageReserve` below what the window has left, and the run goes on. A Pause on paid overage ends once you set `useOverage` to `true`, and the run then spends billed overage. With `profiles`, it does so only [once no login is free](limits.md#paid-overage-past-your-plan). A Pause on Claude's own usage limit, or on paid overage that is itself used up, still waits for its reset.
- **A flag wins.** [`--parallel`](reference/cli.md#nightjar-build) and [`--poll`](reference/cli.md#nightjar-build) beat the file for as long as the run lasts.
- **A file that does not load changes nothing.** The run keeps the last settings that did, and says what is wrong. Today and the Settings page show it until the file loads again. A new run refuses to start on it.

[`--once`](reference/cli.md#nightjar-build) and [`nightjar <id>`](reference/cli.md#nightjar-build) read the file as they start.

## Every key

| Key | Default | What it does |
| --- | --- | --- |
| `dailyUsd` | `60` | The estimated spend per local day in a repo, from its `.factory/runs.jsonl`, at which a run pauses. The Pause runs until the next local midnight, and [`--watch`](reference/cli.md#nightjar-build) goes on then, or once you [raise the limit](#when-a-change-counts). |
| `pollSeconds` | `120` | How often [`--watch`](reference/cli.md#nightjar-build) looks again when idle, at least `30`. [`--poll`](reference/cli.md#nightjar-build) beats it. Give the Go on a Fleet row of [`nightjar ui`](reference/cli.md#nightjar-ui) wakes a running [`--watch`](reference/cli.md#nightjar-build) at once, so it need not wait for this. |
| `parallel` | `1` | How many [Slots](learn/watching.md#a-slot-one-feature-at-a-time) a run holds: how many Features [`--watch`](reference/cli.md#nightjar-build) or [`--once`](reference/cli.md#nightjar-build) builds at once, a whole number from `1` to `8`. [`--parallel N`](reference/cli.md#nightjar-build) beats it. |
| `stuckMinutes` | `10` | How many minutes a Building Build may write no Logbook entry and no Transcript line before [`nightjar ui`](reference/cli.md#nightjar-ui)'s Fleet shows it as Stuck. Above `0`. |
| `costlyShare` | `0.8` | The share of its cap the running work (a Ticket's tries and rounds, the Session in flight estimated from its Transcript) may pass before the Fleet shows its Build as Costly: above `0`, at most `1`. |
| `assignee` | the signed-in person | Whose Features to build: [`--once`](reference/cli.md#nightjar-build), [`--watch`](reference/cli.md#nightjar-build) and `doctor` take the Features assigned to this login with the Go, and `nightjar <id>` refuses one assigned to anyone else. With a [Nightjar App](nightjar-app.md) it is needed, as the App's bot is no person. |
| `app` | none, Nightjar acts through your `gh` login | The [Nightjar App](nightjar-app.md) Nightjar acts on GitHub through: `{ "id": 123456, "keyFile": "/home/you/.config/nightjar/app.pem" }`, the App's ID and the absolute path of its private key file. Both are needed. Two environment variables can give it instead ([Set it up on a company server](nightjar-app.md#set-it-up-on-a-company-server)). There is no flag and no `factory.json` key. [`nightjar app`](reference/cli.md#nightjar-app) writes it, and `doctor` shows where it was set. |
| `profile` | none, the terminal's own login | Which Claude login the sessions use: a name (`work` is `~/.claude-work`), a path to the config folder, or `default` for `~/.claude`. `--profile` beats it. Set this or `profiles`, not both. |
| `profiles` | none, one login | Your [Login pool](unattended.md#use-more-than-one-claude-login): the Claude logins a run may use, such as `["work", "default"]`, the one you prefer first. Each is written as `profile` is. Each Session starts on the first that is signed in and not paused, and [goes on with the next](unattended.md#when-a-login-reaches-its-limit) when one reaches a limit. [`--profile`](reference/cli.md#nightjar-build) and [`--use-api-key`](reference/cli.md#nightjar-build) beat it. There is no `factory.json` key. |
| `usageReserve` | none, no reserve kept | The Usage reserve: the percent of each usage limit window (the five-hour and the weekly one alike) Nightjar leaves for your own use of Claude, a whole number from `0` to `99`. Once a window's latest reading, which Nightjar takes from its Sessions' limit events, is as full as 100 minus the reserve, the run pauses until that window resets: no Slot takes new work, Sessions already running finish, and no Session starts to look again. When Claude gave no reset time, the run waits out the window's full length, five hours or a week, as looking sooner would spend your reserve. The Pause says it is your reserve (`Your weekly usage is at 80%, you keep 20%`) and the day and time it goes on. It is stored for the Claude account, so every run and [`nightjar ui`](reference/cli.md#nightjar-ui) on that account see it. It holds until its window resets, or until you [lower the reserve](#when-a-change-counts) enough to leave the window room. With `profiles` it holds for each login, and the run pauses once every login is paused. There is no flag and no `factory.json` key. `doctor` shows it. |
| `pauseMinutes` | `30` | How long [`--watch`](reference/cli.md#nightjar-build) waits after a Pause that gave no reset time before it looks again, and the longest a Rate limit backoff grows to. Above `0`. |
| `backoffSeconds` | `60` | How long the first Rate limit that gave no reset time pauses the run; each such one after it in the run doubles, up to `pauseMinutes`. Above `0`. |
| `useOverage` | `false`, pause before paid overage | Whether Nightjar may spend past your plan into paid overage, which is billed. When a Session's limit event says your Claude account has moved into overage, Nightjar ends that Session, keeps its work and pauses the run until the window resets, or until you [turn this on](#when-a-change-counts). The Pause says going on would spend past your plan and that `useOverage` allows it. With `useOverage: true` the Session goes on, and the banner at the top of Today, headed "Past your plan.", says the run is spending past your plan until the window resets. Once the paid overage itself is used up (or your plan allows none), the run pauses until the reset with or without `useOverage`, and the Pause says so. With `profiles`, the plan's room on every login is spent first: see [Paid overage](limits.md#paid-overage-past-your-plan). There is no flag and no `factory.json` key. `doctor` shows it when it is on. |

Next: [The Nightjar App](nightjar-app.md)
