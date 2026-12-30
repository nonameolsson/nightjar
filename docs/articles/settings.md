# Your own settings

Set what is yours alone: how much Nightjar may spend a day, how many Features it builds at once, and which Claude login it uses.

These settings are not in the repo, so they never change anything for your colleagues. They hold for every repo you build on this machine.

## Change a setting

Open [the Settings page of `nightjar ui`](settings-page.md) and change it there. On your phone the page has fewer fields ([What your phone can change](phone.md#what-your-phone-can-change)).

You can also edit the file by hand. It is `~/.config/nightjar/config.json`, or `nightjar/config.json` under `$XDG_CONFIG_HOME` if you set that:

```json not factory.json: your own settings, config.json
{
	"dailyUsd": 25,
	"parallel": 2
}
```

You don't need the file, and every key in it is optional. If the file is not valid JSON, or a key is wrong or unknown, Nightjar says so and refuses to start. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) to see what it read.

## Every key

### Money

| Key | Default | What it does |
| --- | --- | --- |
| `dailyUsd` | `60` | The most a run may spend in one repo in a day, in dollars. The run then pauses until midnight, your time. The spend is an estimate. |
| `usageReserve` | none | How much of your Claude plan to keep for yourself, in percent, from `0` to `99`. With `20`, the run pauses when a usage limit is 80% used, until that limit resets. See [the Usage reserve](learn/spending-and-waiting.md#the-usage-reserve-room-you-keep-for-yourself). |
| `useOverage` | `false` | Set it to `true` to let Nightjar go on past your plan, for extra money. Without it, the run pauses until your plan has room again. See [Paid overage](learn/spending-and-waiting.md#paid-overage-past-your-plan). |

### What a run builds, and how often it looks

| Key | Default | What it does |
| --- | --- | --- |
| `parallel` | `1` | How many Features to build at once, from `1` to `8`. Each one takes a [Slot](learn/watching.md#a-slot-one-feature-at-a-time). |
| `parallelChecks` | `3` | How many checks to run at once, a whole number from `1` to `8`. See [Slots and Turns](#slots-and-turns). |
| `pollSeconds` | `120` | How often [`--watch`](reference/cli.md#nightjar-build) looks for new work when it has none, in seconds. The least is `30`. |
| `assignee` | the signed-in person | Whose Features to build, as a login on your Tracker. Nightjar leaves Features assigned to anyone else. You must set it if you use a [Nightjar App](nightjar-app.md). |
| `app` | none | The [Nightjar App](nightjar-app.md) that Nightjar uses on GitHub instead of your `gh` login. [`nightjar app`](reference/cli.md#nightjar-app) writes this key for you. |

`app` holds the App's ID and the full path of its private key file. It needs both:

```json not factory.json: your own settings, config.json
{
	"app": { "id": 123456, "keyFile": "/home/you/.config/nightjar/app.pem" }
}
```

On a server you can give the App in two environment variables instead ([Set it up on a company server](nightjar-app.md#set-it-up-on-a-company-server)).

### Slots and Turns

`parallel` sets your Slots and `parallelChecks` your **Turns**. They limit different things:

- A **Slot** holds one build from start to end. A build mostly waits for Claude, and loads your machine little.
- A **Turn** runs one check. A check can load the whole machine.

When every Turn is taken, the next check waits in line and its build keeps its Slot. Sessions in the other Slots go on meanwhile. All the repos a run builds in share its Turns.

Waiting uses up no time limit. A [Pull-check fix or Conflict fix](limits.md#every-limit-its-default-and-its-key) has a number of minutes, and they leave out its waits: for a Turn, for the base worktree and for another build's Base run.

A build in line says so, such as `Waiting to run the check, 2 ahead`, or `next in line`. You read it in [`nightjar ui`](reference/cli.md#nightjar-ui), the terminal and the Claude Code status line. It is [never Stuck](troubleshooting.md#a-build-shows-as-stuck) while it waits.

To choose the two numbers:

1. Set `parallel` to how many Features you want built at once. More Slots spend more money at once.
2. Leave `parallelChecks` at its default to begin with.
3. Lower it if your machine is slow while several builds check. Raise it if checks wait while your machine has room to spare.

With one Slot, `parallelChecks` changes nothing.

[`quickCheck`](reference/factory-json.md#quickcheck) and [`setup`](reference/factory-json.md#setup) never wait for a Turn. Checks of the base branch go to the front of the line, as one answer can help several builds.

### Your Claude login

| Key | Default | What it does |
| --- | --- | --- |
| `profile` | the login your terminal uses | The one Claude login to use. |
| `profiles` | none | Several Claude logins, the one you prefer first, such as `["work", "default"]`. When one reaches its limit, the work goes on with the next. See [Use more than one Claude login](unattended.md#use-more-than-one-claude-login). |

Set one of the two, not both. Write a login in one of these ways:

- a name: `work` means the folder `~/.claude-work`
- `default`, which means `~/.claude`
- the path of its config folder

### Waiting after a limit

Claude sometimes stops a Session without saying when to try again. These keys say how long to wait then. Both must be above `0`.

| Key | Default | What it does |
| --- | --- | --- |
| `backoffSeconds` | `60` | The first wait after Claude says there are too many requests (a rate limit), in seconds. Each wait after that is twice as long. |
| `pauseMinutes` | `30` | The longest that wait can get, in minutes. [`--watch`](reference/cli.md#nightjar-build) also waits this long after any other pause that gave no time. |

### Warnings in the Fleet

These two change only what [the Fleet](fleet.md) shows. They never stop a build.

| Key | Default | What it does |
| --- | --- | --- |
| `stuckMinutes` | `10` | Show a build as Stuck after this many minutes with no sign of life. Above `0`. |
| `costlyShare` | `0.8` | Show a build as Costly when the work it is doing has used this share of its limit. `0.8` is 80%. Above `0`, at most `1`. |

## When a change counts

A run that is going with [`--watch`](reference/cli.md#nightjar-build) picks up most changes by itself within seconds:

| Key | What a running [`--watch`](reference/cli.md#nightjar-build) does |
| --- | --- |
| `dailyUsd`, `usageReserve`, `useOverage` | uses the new value |
| `parallel`, `parallelChecks`, `pollSeconds`, `pauseMinutes`, `backoffSeconds` | uses the new value |
| `assignee`, `profile`, `profiles`, `app` | keeps the old value until you [stop it and start it again](run.md#stop-and-restart-a-run), and says so |
| `stuckMinutes`, `costlyShare` | nothing: the Fleet uses the new value at once |

- **Work in progress finishes.** A Session keeps the settings it started with. If you lower `parallel`, no new Feature starts until enough of the running ones are done.
- **Turns change at once.** Raise `parallelChecks`, and waiting checks start. Lower it, and running checks finish; no other starts until fewer than the new number run.
- **A flag wins.** If you started the run with [`--parallel`](reference/cli.md#nightjar-build), [`--poll`](reference/cli.md#nightjar-build), [`--profile`](reference/cli.md#nightjar-build) or [`--use-api-key`](reference/cli.md#nightjar-build), that beats the file until the run ends.
- **A mistake in the file changes nothing.** The run keeps the last settings that worked, but a new run refuses to start. Today and the Settings page say what is wrong until you fix it.

[`--once`](reference/cli.md#nightjar-build) and [`nightjar <id>`](reference/cli.md#nightjar-build) read the file once, when they start.

To end a pause with one of these keys, see [A Pause](learn/spending-and-waiting.md#a-pause-the-run-waits-and-loses-nothing).

Next: [The Nightjar App](nightjar-app.md)
