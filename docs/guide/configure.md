# Configure

Change how Nightjar builds your repo. There are two files: `factory.json`, which belongs to the repo and is committed, and your own settings, which stay on your machine.

## `factory.json`

`nightjar init` writes it at the root of the repo. The smallest one:

```json
{
	"$schema": "https://unpkg.com/@nonameolsson/nightjar/schema/factory.schema.json",
	"tracker": { "type": "github" },
	"codeHost": { "type": "github" },
	"check": "make check",
	"allowedCommands": ["make check", "make test *"]
}
```

The `$schema` line gives you completion and errors in your editor. Nightjar refuses to start on a wrong field and names it.

The keys you are most likely to touch:

### `check`: is the work good?

The command Nightjar runs after every Ticket, such as `npm test`, `make check` or `pytest`. Exit 0 means good. Anything else means the agent gets rounds to fix it.

Make it the same thing your CI runs. A check that can never fail, such as `true`, means nothing is checked.

### `allowedCommands`: what the agent may run

The commands the Coding agent may run while it works, so it can test its own changes:

```json
"allowedCommands": ["npm test", "npm test *", "npm run lint"]
```

- A command without `*` allows **exactly** that command. `npm test` does not allow `npm test src/button.test.ts`.
- End a pattern in ` *` to let the agent add arguments, such as one test file.
- Committing, pushing, switching branches, `gh` and the network are always denied, whatever you list.

### `setup`: install what the build needs

The agent has no network, so `npm install` in `allowedCommands` can't fetch anything. Put installs in `setup` instead. Nightjar runs it outside the sandbox, with the network, in each new worktree:

```json
"setup": "npm ci"
```

### `tests`: do the new tests prove anything?

A test that passes without the change shows nothing. List your test files and how to run some of them, and Nightjar runs each Ticket's new and changed test files on the base commit, outside the sandbox, once its check is green:

```json
"tests": [
  { "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" },
  { "files": ["e2e/**/*.test.ts"], "run": "npx playwright test {files}", "support": ["e2e/fixtures/**"] }
]
```

- `{files}` gets only the files to run, quoted and relative to the repo's root. A `run` without it is refused.
- `support` lists the helpers a test needs beside it, copied onto the base with the tests.
- A file that fails on the base is **proven**, one that passes there **not proven**, and one that fails with no failing test named in it **not run**. When a command ran several files, such a file runs again alone first, and that run gives its verdict. The draft's Proof section lists each.
- A Ticket with a file not proven gets one **Proof round**: its Session is asked to make the test fail on the base, or say why it cannot. The round counts toward the Ticket's money cap, not its fix rounds.
- With `tests` set, the build Session is asked to name each test file it writes with the acceptance criterion it shows. The Proof section lists the criterion beside the file's verdict.
- Nightjar reads which tests failed with `gate`. A runner whose output has no Vitest-style `FAIL name` lines needs a `gate.failingTest` that names its failing tests with their file.

Proof changes no Signal and no verdict. See [Proof](../../README.md#proof-a-tickets-tests-run-on-the-base).

### `model` and `effort`: how hard the agent works

The defaults for every Session:

```json
"model": "sonnet",
"effort": "high"
```

A Ticket can override them with its own `**Model:**` and `**Effort:**` lines. For a one-off, `nightjar --watch --model opus` overrides both.

### `signals`: rename the labels

If your repo already uses other label names, map them:

```json
"signals": { "go": "build-it", "ready": "agent-ready" }
```

Leave out the ones you keep. The defaults are `factory-go`, `ready-for-agent`, `agent-working`, `needs-info`, `ready-for-human` and `factory-explore`.

### On Azure DevOps

The Tracker and Code host name your organization and project:

```json
"tracker": { "type": "azure-devops", "organization": "acme", "project": "Widgets", "featureType": "Feature" },
"codeHost": { "type": "azure-devops", "organization": "acme", "project": "Widgets", "repo": "widgets" }
```

`init` fills these in from your `origin` and reads the work item types from your project.

## Your own settings

What is yours rather than the repo's lives in `~/.config/nightjar/config.json`. The file and every key are optional:

```json
{
	"dailyUsd": 25,
	"parallel": 2
}
```

| Key           | Default | What it does                                                         |
| ------------- | ------- | -------------------------------------------------------------------- |
| `dailyUsd`    | `60`    | The most Nightjar may spend per day in one repo. Then it pauses.     |
| `parallel`    | `1`     | How many Features one run builds at once, from 1 to 8.               |
| `pollSeconds` | `120`   | How often `--watch` looks for new work when idle. Give the Go in `nightjar ui` starts the Build at once. |
| `assignee`    | you     | Whose Features to build, if not the signed-in person's.              |

## Everything else

`factory.json` has more: the review, Workflows, Sources, ports, a quick check, rules for the agent and more. All of it is in [README: Configure](../../README.md#configure-factoryjson) and [README: Your own settings](../../README.md#your-own-settings-confignightjarconfigjson).

After any change, run `nightjar doctor` to check it.

Next: [Workflows](workflows.md)
