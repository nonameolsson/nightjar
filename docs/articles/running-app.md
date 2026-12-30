# Show the running app to a build

Start your app during a build, so an agent can look at its screens, and get screenshots in the draft.

## Serve the app and reach localhost

Add `serve` to a [Workflow](workflows.md), with a port for it:

```json
"ports": { "count": 1, "env": ["APP_PORT"] },
"workflows": {
	"design-review": {
		"prompt": "This Feature changes screens. Keep them in line with the design system.",
		"serve": "npm run dev -- --port $APP_PORT"
	}
}
```

Nightjar starts the command before the Workflow's Steps and stops it after them. What you can add to it:

- [`capture`](#screenshots-as-evidence-capture) takes screenshots, on every machine.
- `localNetwork` lets the Steps reach the app on localhost, and nothing else. **It works on macOS**, but on Linux and WSL2 a Step may not reach the app, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns about it.
- `allowedCommands` and `allowedTools` are what the Steps may use besides the usual, such as Playwright.

None of them loosens [the sandbox's fixed rules](learn/one-build.md#the-sandbox-what-the-agent-can-reach): no commits, no pushes and no outside network.

## Screenshots as Evidence: `capture`

Add `capture`, and the draft's Build fold gets an **Evidence** section with a screenshot of each page. The [Review](learn/the-review.md) checks them against the acceptance criteria.

```json
"ports": { "count": 1, "env": ["APP_PORT"] },
"workflows": {
	"design-review": {
		"prompt": "This Feature changes screens. Keep them in line with the design system.",
		"serve": "npm run dev -- --port $APP_PORT",
		"capture": {
			"paths": ["/", "/settings"],
			"viewports": [{ "name": "desktop", "width": 1280, "height": 800 }],
			"changed": ["src/ui/**", "src/**/*.css"]
		}
	}
}
```

- `paths` are the pages to capture on every build. Each Ticket's Session can also name up to 5 pages that show its work.
- `viewports` are the screen sizes. Left out, they are `desktop` (1280×800) and `phone` (390×844).
- `changed` names your UI files, so a Feature that touches none of them takes no screenshots.

Nightjar needs Chrome or Chromium on the machine, and [`nightjar doctor`](reference/cli.md#nightjar-doctor) warns when it finds none. If yours is in an unusual place, set `CHROME_PATH`.

Nightjar captures at most 12 pages, and only once every Ticket is built and the check is green.

A page that keeps a request open, such as an event stream, gets a screenshot too. It takes up to 10 seconds longer, and the pages after it usually do not.

### When a screenshot is missing

The draft says `not taken:` and why, for example when a page took more than 30 seconds. A missing screenshot never holds a Feature back.

`taken but not attached:` means Nightjar could not upload it. On GitHub, it pushes the screenshots to a branch of their own, `factory-evidence/<name>`, which is never merged.

## Set up `design-review`

The shipped [`design-review`](../../templates/workflows/design-review.json) looks at the changed screens at phone and desktop width, lists what is wrong, and polishes them.

1. Copy its entry into `factory.json`'s [`workflows`](reference/factory-json.md#workflows).
2. Add `"ports": { "count": 1, "env": ["APP_PORT"] }` at the top of `factory.json`.
3. Change `serve` to the command that starts your app, and `capture.paths` to the screens worth a screenshot.
4. Add Playwright to your dependencies, and have [`setup`](configure.md#setup-install-what-the-build-needs) install Chromium.
5. Run [`nightjar doctor`](reference/cli.md#nightjar-doctor).

Where its Steps can't reach the app, they judge the screens from the code alone.

### Use a design skill

To have a skill do the work, name it in the prompts. This one uses [Impeccable](https://github.com/pbakaus/impeccable):

```json
{
	"ports": { "count": 1, "env": ["APP_PORT"] },
	"workflows": {
		"design-review": {
			"serve": "npm run dev -- --port $APP_PORT",
			"localNetwork": true,
			"allowedCommands": ["npx playwright test *"],
			"steps": [
				{
					"name": "critique",
					"description": "Looks at the changed screens and lists what is wrong, worst first.",
					"prompt": "/impeccable critique the screens this Feature changed. Write what is wrong, worst first, to the notes folder.",
					"point": "afterAllTickets",
					"model": "opus"
				},
				{
					"name": "polish",
					"description": "Fixes what the critique found, round after round, until its list is empty.",
					"prompt": "/impeccable polish the screens, fixing what the critique in the notes folder found.",
					"point": "afterAllTickets",
					"until": "the critique's list is empty or only things a person must decide remain",
					"maxRounds": 3,
					"budgetUsd": 8
				}
			]
		}
	},
	"defaultWorkflow": "design-review"
}
```

Next: [Another Tracker or Code host](another-tracker.md)
