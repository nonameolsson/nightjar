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

Nightjar ships three. Copy one into `factory.json` and pick it in a Feature.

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

### `docs`: bring the docs in line with the Feature

Two Steps run once every Ticket is built. `find` reads the Feature's diff and your docs and lists, in the notes folder, each place the diff made wrong or left out. `update` fixes each one, in the doc's own words, and changes only docs. It repeats (up to 3 rounds) until the list is empty or only things a person must decide remain.

It is the shipped example of Steps that runs on every machine: no skill, no `serve`, no `localNetwork`. It does not replace the review, which holds the diff to your rules and to the Feature's Tickets; this catches docs that no Ticket named.

Copy it from [`templates/workflows/docs.json`](../../templates/workflows/docs.json), and pick it with `**Workflow:** docs`.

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

## Build every Ticket more than once

A Workflow can give its Tickets **Takes**: Nightjar builds each Ticket several times from the same commit, keeps the ones whose check is green, and a judge picks the best. Add `takes` to the Workflow, a number from 2 to 4, or a list of 2 to 4 models to build one Take on each:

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

- It applies to every Ticket of a Feature on that Workflow (picked with `**Workflow:**`, or through `defaultWorkflow`) that has no `**Takes:**` line of its own. For every Feature, set it on your `defaultWorkflow`.
- A Ticket's own `**Takes:**` line wins. `**Takes:** 1` builds the Ticket once, so a Ticket can opt out.
- A Ticket with a `**Model:**` line gets as many Takes as the list has, all on its own model.
- It is refused on a Workflow with `"output": "note"`, which writes no code.

Each Take has its own budget, and the cost adds up: the README says how much ([README: Workflows](../../README.md#workflows)).

The judge does not see which model built a Take, since a model tends to favour its own work. The draft pull request's `## Takes` section does name each Take's model, and says when the Takes came from the Workflow. How a Take is built and judged is in [the Ticket contract](../ticket-contract.md).

## A scan that must pass doesn't go in a Step

A Step can't stop a Feature: if it fails, the pull request still opens. If something must hold the build back, such as a security scan, add it to your `check` instead:

```json
"check": "npm test && npm audit --audit-level=high"
```

## More

Steps can also start your app (`serve`), reach localhost (`localNetwork`), repeat until a condition holds (`until`, `maxRounds`) or keep their prompt in a file (`"prompt": "@factory/steps/review.md"`). A Workflow with `serve` can have Nightjar take screenshots of the running app for the Review's Spec axis and the draft pull request (`capture`). Give a Step a `description` to say in plain words what it does: the Workflow's page in `nightjar ui` shows it when you open the Step's box, as it says what each of Nightjar's own boxes does. All of that is in [README: Workflows](../../README.md#workflows).

Next: [Join a repo that uses Nightjar](joining.md)
