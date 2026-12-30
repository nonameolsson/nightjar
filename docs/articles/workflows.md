# Workflows

Add your own work to a build, such as reproducing a bug first or a security scan at the end. A **Workflow** holds that work, and each Feature picks one ([Shape the build](learn/shape-the-build.md)).

## The idea

Name the Workflow on a line of its own in the Feature's body:

```markdown
**Workflow:** bug
```

A Feature picks one Workflow. For the Features that name none, set `factory.json`'s [`defaultWorkflow`](reference/factory-json.md#defaultworkflow).

To see what a Workflow adds, open the [Workflows page](ui.md#the-workflows-page) of [`nightjar ui`](reference/cli.md#nightjar-ui). It draws the build as a map, with the Workflow's own Steps tinted.

## Use a shipped Workflow

Nightjar ships sixteen, from `bug` to `design-review`. [Ready-made Workflows](shipped-workflows.md) says which to pick.

1. Copy the Workflow's entry into `factory.json`'s [`workflows`](reference/factory-json.md#workflows). The Workflows page of [`nightjar ui`](reference/cli.md#nightjar-ui) has a **Copy JSON** button for each.
2. Name it in a Feature.

## Write your own

A Workflow can add a prompt to every Ticket, Steps after them, or both. This one has a single Step that updates the docs after the last Ticket:

```json
{
	"workflows": {
		"tidy-docs": {
			"steps": [
				{
					"name": "docs",
					"prompt": "Update the README and any docs this Feature's change made out of date.",
					"point": "afterAllTickets"
				}
			]
		}
	}
}
```

`point` says when the Step runs: `afterEachTicket`, or `afterAllTickets` with the whole Feature's diff. Every key a Step takes, such as its `model` and `budgetUsd`, is under [`workflows`](reference/factory-json.md#workflows) in the Reference.

> [!TIP]
> Run [`nightjar doctor`](reference/cli.md#nightjar-doctor) after you change a Workflow. It also checks that a skill you name in a prompt, such as `/impeccable critique`, loads with nobody at the keyboard.

### What happens when a Step runs

- Its changes go through the check, then get a commit of their own.
- Its cost counts toward your daily limit and the pull request's cost.
- **A Step is help, not a gate.** If it fails, its changes are thrown away, the later Steps still run, and the draft lists it as not done.

### Run a Step until it is done

Give the Step an `until`, a condition in plain words. Nightjar runs it again, in the same Session, until the condition holds or it reaches `maxRounds` (3 by default).

### See what a Step left for you

A Step may finish with something only you can decide, such as a bug older than the Feature. It names each one in its answer, and the draft's Build fold lists them under the Step. A Step that ran out of rounds lists what is still to do there too.

The draft's [Your move](pull-request.md#your-move) box has [a line for each](pull-request.md#your-move), and shows a long one in short. They hold nothing back: the Feature stays complete, and [Publish](learn/talk-back.md#publish-out-of-draft) goes on as before.

### Pass findings to the next Step

Tell one Step to write to the notes folder, and the next to read it. The Steps share `.factory/notes/` in the worktree, and Nightjar never commits it.

### Say why a Step changed nothing

A Step that writes a changelog may find that no entry is due. Ask it to answer with a line `Changelog: none, <why>`. Nightjar puts that line in a commit message, for a check that looks for it.

## A prompt in its own file

Start a Step's `prompt` with `@` to read it from a Markdown file, such as `"prompt": "@factory/steps/design-review.md"`. The path is from the repo's root.

Keep the files in `factory/steps/`, not in `.factory/`, which holds run output. Nightjar reads the file from the Feature's branch, so a Feature can change it.

## A Workflow's own prompt

Set `prompt` on the Workflow itself to add it to every Ticket's build Session. A Workflow can have a prompt and no Steps, as `bug` does.

## A Workflow's description

Set `description` to one line on when to pick the Workflow. People see it on the [Workflows page](ui.md#the-workflows-page), and `/nightjar:feature` reads it to suggest one. The agent that builds never sees it.

## A Workflow's model and effort

Set `model` and `effort` to build every Ticket of a Workflow on them:

```json
{
	"model": "sonnet",
	"workflows": {
		"security": {
			"prompt": "This Feature changes how the app handles untrusted input.",
			"model": "opus",
			"effort": "high"
		}
	}
}
```

A Ticket's own `**Model:**` line still wins ([Model and Effort](learn/shape-the-build.md#model-and-effort-where-a-sessions-model-comes-from)). To see what a Feature will run on, use [`nightjar create --dry-run`](reference/cli.md#nightjar-create).

## A scan that must pass doesn't go in a Step

Put it in the [`check` command](configure.md#check-is-the-work-good), after the tests:

```json
{
	"check": "npm test && npm audit --audit-level=high"
}
```

A finding then fails the check, as a failing test does, and the fix rounds work on it. If it stays red, the Feature gets [`needs-info`](reference/signals.md#needs-info). Nightjar runs the check outside the sandbox, so a scanner there can reach the network.

## Findings, not code: `output: "note"`

Set `"output": "note"` when you want an answer and no code. Each Ticket's Session may then write only under `docs/research/`. The draft holds the note, and the Feature gets [`ready-for-human`](reference/signals.md#ready-for-human) for you to read it.

Such a Workflow can't have Steps or Takes. The shipped [`exploration`](shipped-workflows.md#exploration-answer-a-question-change-no-code) works this way.

## Build every Ticket more than once

Set `takes` to build each Ticket several times and keep the best green one ([Takes](learn/shape-the-build.md#takes-build-a-hard-ticket-more-than-once)). Give a number from 2 to 4, or a list of 2 to 4 models:

```json
{
	"workflows": {
		"hard-bug": {
			"prompt": "This Ticket is a bug. Reproduce it with a test before you fix it.",
			"takes": ["opus", "sonnet"]
		}
	}
}
```

To build one of its Tickets once, write `**Takes:** 1` in that Ticket. Every rule of Takes is in [the Ticket contract](../ticket-contract.md#takes).

## Helpers: a Session's own help

A **Helper** does a piece of work inside a Session's sandbox, so what it reads stays out of the Session's context ([Helpers](learn/shape-the-build.md#helpers-help-inside-one-session)).

- **Use Nightjar's own.** Name `nightjar-session:check-reader` in a Step's prompt, to have it read long check output.
- **Add yours.** Put an `agents/` folder of Helper definitions in a plugin that `factory.json`'s [`plugins`](reference/factory-json.md#plugins) lists. Its name is then `<plugin>:<helper>`.

Next: [Ready-made Workflows](shipped-workflows.md)
