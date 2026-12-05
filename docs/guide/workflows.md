# Workflows

Add your own work to a build, such as reproducing a bug first or a design review at the end.

## The idea

Nightjar's build is fixed: Tickets, the check, the review, the draft pull request. A **Workflow** adds to it without changing it. It can:

- add a **prompt** to every Ticket's Session ("reproduce the bug with a test first");
- add **Steps**: extra instructions for the agent, after each Ticket or once after all of them.

A Workflow lives in `factory.json` under `workflows`, and a Feature picks one with a line in its body:

```markdown
**Workflow:** bug
```

A Feature with no such line gets `defaultWorkflow`, if you set one. Otherwise it builds as usual.

## Use a shipped Workflow

Nightjar ships two. Copy one into `factory.json` and pick it in a Feature.

### `bug`: prove it, then fix it

The agent writes a test that shows the bug, sees it fail, fixes the code, sees it pass, and keeps the test. The pull request names the test.

Copy the `bug` entry from [`templates/workflows/bug.json`](../../templates/workflows/bug.json) into your `workflows`:

```json
{
	"workflows": {
		"bug": {
			"prompt": "This Ticket is a bug. Reproduce it with a test before you fix it: ..."
		}
	}
}
```

Then write `**Workflow:** bug` in the Feature.

### `exploration`: answer a question, change no code

For "how should we…?" work. Each Ticket writes a note under `docs/research/` with the question, the findings, the sources and a recommendation. The draft pull request holds the note, and the Feature comes back to you to read it.

Copy it from [`templates/workflows/exploration.json`](../../templates/workflows/exploration.json), and pick it with `**Workflow:** exploration`.

## Write your own

Here is a Workflow with one Step that tidies the docs once every Ticket is built:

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

A Step has:

| Key         | What it does                                                                 |
| ----------- | ---------------------------------------------------------------------------- |
| `name`      | Shows in the commit and the pull request.                                    |
| `prompt`    | What the agent is told. It may name a skill, such as `/impeccable critique`. |
| `point`     | `afterEachTicket`, or `afterAllTickets` (once, with the whole Feature's diff). |
| `model`, `effort` | Optional: the Step's own, instead of the defaults.                     |
| `budgetUsd` | Optional: the most the Step may spend.                                       |

What a Step changes goes through your check and lands as its own commit. A Step that fails is listed as "not done" in the pull request, and the rest of the build carries on.

Run `nightjar doctor` after adding one: it checks that every skill a Step names can be found.

## A scan that must pass doesn't go in a Step

A Step can't stop a Feature: if it fails, the pull request still opens. If something must hold the build back, such as a security scan, add it to your `check` instead:

```json
"check": "npm test && npm audit --audit-level=high"
```

## More

Steps can also start your app (`serve`), reach localhost (`localNetwork`), repeat until a condition holds (`until`, `maxRounds`) or keep their prompt in a file (`"prompt": "@factory/steps/review.md"`). A Workflow with `serve` can have Nightjar take screenshots of the running app for the draft pull request (`capture`). All of that is in [README: Workflows](../../README.md#workflows).

Next: [Join a repo that uses Nightjar](joining.md)
