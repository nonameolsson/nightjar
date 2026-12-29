# Shape the build: Workflows

Your repo needs more than build and check: a bug repro first, a changelog entry, a design review.

Nightjar's build is the same for every Feature: the Tickets, the check, the Review, the draft. But a bug fix should start with a test that shows the bug. Every Feature should leave a line in your changelog. A change to a screen wants a second look.

You could write each of these into every Ticket, and forget it once.

So you write it down once, in `factory.json`, and each Feature picks what it needs. That is a **Workflow**.

## A Workflow: your own work, picked per Feature

A **Workflow** is a named set of additions to the build. It lives in `factory.json` under [`workflows`](../reference/factory-json.md#workflows). A Feature picks one with a line anywhere in its body:

```markdown
**Workflow:** bug
```

A Workflow can add:

- a **prompt** that every Ticket's Session reads, such as "reproduce the bug with a test first";
- **Steps**: more work for the agent, after each Ticket or once after all of them;
- its own **model and effort**, so its Features build on a stronger model;
- **Takes**, so each of its Tickets is built more than once.

It adds to the build, and changes none of it. The Tickets, the check, the Review and the draft all still run. No Workflow can loosen [the sandbox](one-build.md#the-sandbox-what-the-agent-can-reach) either: a Session still cannot commit or push, and reaches no network. The one exception is [`localNetwork`](../reference/factory-json.md#workflowsnamelocalnetwork), which lets a Workflow's Steps reach your app on localhost and nothing else ([Serve the app and reach localhost](../running-app.md#serve-the-app-and-reach-localhost)).

A Feature with no `**Workflow:**` line builds on [`defaultWorkflow`](../reference/factory-json.md#defaultworkflow), when you set one. Otherwise it builds as usual. A line that names no Workflow stops the Feature before it builds: it gets [`needs-info`](../reference/signals.md#needs-info), with a comment that lists the Workflows you have.

<details>
<summary>A Workflow that writes a note, not code</summary>

Some work is a question, not a change: "how should we cache this?". A Workflow can make each Ticket write its findings as a note under `docs/research/`, and change no code. The draft holds the note, and the Feature comes back to you to read it, with the Cause **Note to read** ([Five families](the-cause.md#five-families-what-kind-of-move)).

Such a Workflow has no Steps and no Takes. The shipped `exploration` Workflow works this way: [Findings, not code](../workflows.md#findings-not-code-output-note).

</details>

## Steps: work after each Ticket, or after all of them

A **Step** is one instruction to the Coding agent, at a fixed point in the build. It runs after each Ticket is built and checked, or once after every Ticket, with the whole Feature's diff in front of it.

A Step works like a Ticket. Its Session changes files in the sandbox. Your check runs on its change, with its fix rounds, and the change gets a commit of its own on the draft. Its prompt can name a skill, such as `/impeccable critique`.

A Step cannot stop a Feature. If it fails, its changes are thrown away, the later Steps still run, and the draft lists it as not done. That is on purpose: a Step is help, not a gate. A scan that must pass belongs in your check, where a finding fails the build ([A scan that must pass](../workflows.md#a-scan-that-must-pass-doesnt-go-in-a-step)).

<details>
<summary>A Step that runs until it is done</summary>

- A Step can carry a condition in plain words, such as "the critique's list is empty". Nightjar runs it again, in the same Session, until the condition holds or its rounds run out.
- What a Step leaves for you to decide goes in the draft ([See what a Step left for you](../workflows.md#see-what-a-step-left-for-you)).
- Steps share one notes folder, never committed. It is how one Step, such as a critique, hands its findings to the next, such as a fix.
- A Step costs money like a Ticket, and counts toward the Daily limit.

Every key a Step takes, and the full list of how one runs: [Write your own](../workflows.md#write-your-own).

</details>

## Helpers: help inside one Session

A Session that reads a long red check fills its head with log lines. It has less room left for the fix.

A **Helper** is a named piece of work a Session hands off, with its own instructions, tools and model. It hands back only its answer, so what it read stays out of the Session's context. It runs inside the Session's sandbox, and what it spends counts toward the Session's cap.

Nightjar ships one, `nightjar-session:check-reader`. It reads a red check's saved output, and answers with the failing tests and their likely cause, on the smallest model. A fix round gets it when the check's output was too long to show whole. A Step can name it in its prompt.

Your repo can add its own Helpers, from a plugin that `factory.json`'s [`plugins`](../reference/factory-json.md#plugins) lists. Each one's name starts with its plugin's, so yours never replace Nightjar's. The steps: [Helpers](../workflows.md#helpers-a-sessions-own-help).

<details>
<summary>Which Sessions get Helpers</summary>

Every Session that builds gets them: a Ticket's build and its rounds, Steps, Feedback rounds, Pull-check fixes, Conflict fixes and Review rounds.

The Review's own readers and the judge of Takes load none. Neither do the [Preflight](../preflight.md), the [Verifier](../verifier.md), the [Retro](../retro.md), the [Survey](../survey.md) or the [Shortlist](../shortlist.md). So the branch under review has no say in how it is reviewed.

</details>

## Takes: build a hard Ticket more than once

Some Tickets have more than one road, and a wrong one is costly. One build picks one road. You see the result, not the roads it did not take.

**Takes** build the Ticket a few times, from the same commit, one after another. Nightjar keeps the Takes whose check is green. When more than one is green, a judge picks the best: one read-only Session, run as the Review is. It reads each green Take's diff against the Ticket, and never learns which model built it.

A Ticket asks for Takes with a line in its body:

```markdown
**Takes:** 3
```

A number builds that many Takes on the Ticket's model. A list of models, such as `**Takes:** opus, sonnet`, builds one Take on each. A Workflow can give Takes to every Ticket of its Features, with [`workflows.<name>.takes`](../reference/factory-json.md#workflowsnametakes). A Ticket's own line wins over it, and `**Takes:** 1` builds the Ticket once.

The winner becomes the Ticket's commit. Each other Take stays on a side branch of its own, and the draft's Takes section lists them all, with each model and why the winner won.

Each Take may spend as much as the Ticket's whole cap ([The caps on a Ticket](spending-and-waiting.md#the-caps-on-a-ticket-what-one-ticket-may-spend)). So three Takes can cost three times one build. Save them for the Tickets that need them. How many Takes a Ticket may have, and every rule of the pick, are in [the Ticket contract](../../ticket-contract.md#takes).

## Model and Effort: where a Session's model comes from

Every Session runs on a **model**, at an **effort**: how hard the model thinks before it answers. A stronger model and more effort do better on hard work, and cost more. You can set them in several places, and the most specific wins.

For each Session, Nightjar reads this table from the top and takes the first model that is set. It picks the effort the same way, on its own:

| | The model | The effort |
| --- | --- | --- |
| **1. The command line**, for a one-off run | [`--model`](../reference/cli.md#nightjar-build) | [`--effort`](../reference/cli.md#nightjar-build) |
| **2. A Take**, from the Ticket's own list | `**Takes:**` | |
| **3. The Ticket** | `**Model:**` | `**Effort:**`, for each of its Takes too |
| **3. A Step** | [`model`](../reference/factory-json.md#workflowsnamestepsmodel) | [`effort`](../reference/factory-json.md#workflowsnamestepseffort) |
| **4. A Take**, from the Workflow's list | [`takes`](../reference/factory-json.md#workflowsnametakes) | |
| **5. The Workflow** | [`model`](../reference/factory-json.md#workflowsnamemodel) | [`effort`](../reference/factory-json.md#workflowsnameeffort) |
| **6. The top of `factory.json`** | [`model`](../reference/factory-json.md#model) | [`effort`](../reference/factory-json.md#effort) |

A Workflow's model and effort reach every Session that builds its Feature: the Tickets, their Takes, the Steps, Feedback rounds, Pull-check fixes and Conflict fixes. A Ticket's fix rounds and Quick rounds stay on the model the Ticket was built with.

The Sessions that read the build have settings of their own, and never use a Workflow's. So a Workflow can make the build stronger without changing who reads it:

| The Session | Its model | Its effort |
| --- | --- | --- |
| The Review, its rounds and the judge of Takes | [`review.model`](../reference/factory-json.md#reviewmodel) | [`review.effort`](../reference/factory-json.md#revieweffort) |
| The [Preflight](../preflight.md) | [`preflight.model`](../reference/factory-json.md#preflightmodel) | [`preflight.effort`](../reference/factory-json.md#preflighteffort) |
| The [Verifier](../verifier.md) | [`verifier.model`](../reference/factory-json.md#verifiermodel) | [`verifier.effort`](../reference/factory-json.md#verifiereffort) |

Where one is not set, the top of `factory.json` counts. The command line wins over all of them.

To see what a Feature will run on before you give the Go, run [`nightjar create --dry-run`](../reference/cli.md#nightjar-create) on its file: it prints `on the Workflow security, on opus at high`. The Workflows page of [`nightjar ui`](../reference/cli.md#nightjar-ui) shows it as **Runs on**, and the draft's Workflow section names it.

## A Workflow at work

`acme/widgets` keeps one Workflow for bugs:

```json
{
	"model": "sonnet",
	"workflows": {
		"bug": {
			"prompt": "This Ticket is a bug. Reproduce it with a test before you fix it.",
			"steps": [
				{
					"name": "changelog",
					"prompt": "Add this Feature to CHANGELOG.md under the unreleased section.",
					"point": "afterAllTickets",
					"model": "haiku"
				}
			]
		}
	}
}
```

Feature #57, "The date filter is off by one day", carries `**Workflow:** bug`. Its one Ticket carries `**Effort:** high`. Here is what the Workflow changes:

| What runs | What it runs on | What the Workflow added |
| --- | --- | --- |
| The Ticket's Session | `sonnet`, from the top level, at `high`, from its own line | the prompt: it writes a test that fails on the bug, then fixes the code |
| Your check and its fix rounds | `sonnet`, the Ticket's model | nothing: they run as for any Ticket |
| The `changelog` Step | `haiku`, its own | a line in `CHANGELOG.md`, checked and committed on its own |
| The Review | the repo's Review settings | nothing: it reads the whole change, the Step's commit too |

The draft's Workflow section names `bug`, and lists the `changelog` Step as done.

## What it unlocks

Your repo's own habits run on every Feature that needs them, with nobody to remember them. A bug comes with the test that shows it. A changelog entry is never forgotten.

You pick the model where it matters: one hard Ticket, one Workflow, or the whole repo. A hard Ticket can be built more than once, and the best green Take kept. And none of it loosens the sandbox, or skips the check and the Review.

Nightjar ships Workflows ready to copy, from `bug` to `design-review`: [Workflows](../workflows.md).

## Where next

Learn ends here. These topics keep their own pages, each for a problem Learn leaves open.

Work that starts outside a person's head:

- [Make Features from Sources](../sources.md): an alert, a red dependency bump or Monday morning makes a Feature with nobody writing it, and a Source can give the Go too.

An answer before you spend, from a Session that builds nothing:

- [Check a Feature before the Go](../preflight.md): learn whether its Tickets can build in the sandbox.
- [Find a bug's cause](../explore.md): have an issue investigated and its cause posted as a comment.
- [Decide what to do next](../shortlist.md): get the few open issues to build next, each with its evidence.
- [Find code that is hard to change](../survey.md): get a few refactors ranked, each as a Feature file.
- [Learn from failures](../retro.md): get changes to your repo's guidance, so later Sessions fail less.

Why a Feature keeps stopping, and how well the factory works:

- [The Fleet](../fleet.md): find a stuck or failing Build, and Stop it, give the Go again or take it over.
- [Diagnose a stuck Feature](../diagnose.md): print everything Nightjar knows of it as one Case file to paste into Claude Code.
- [Measures](../measures.md): see what the factory spent, lost and merged over a period you pick.

The same change in many places:

- [One Feature, many repos](../many-repos.md): choose a Feature's repo, build in many from one run, or make one change in fifty with a Sweep.
