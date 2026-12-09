# Going further

Once the basics run, these are worth knowing about. Each has a short note on what it's for and a link to the full detail.

## Make Features automatically: Sources

A **Source** makes Features with nobody writing them: from an alert (such as Sentry), a webhook from a tool like Zapier, a weekly schedule ("update the dependencies"), or a dependency bot's pull request whose check went red. Run them with `nightjar intake`. By default you still give the Go yourself.
[README: Make Features from Sources](../../README.md#make-features-from-sources)

## Ask Claude about your builds: `nightjar mcp`

Add Nightjar to Claude Code with `claude mcp add nightjar -- nightjar mcp`, in the repo, and ask in a conversation what is building, why a Feature failed, or to give it the Go again. It reads what `nightjar logbook` and `nightjar diagnose` print, and does only what the page's Give the Go, Take over and Stop buttons do.
[README: nightjar mcp](../../README.md#talk-to-nightjar-from-claude-code-nightjar-mcp)

## Check a Feature before the Go: `nightjar preflight`

Asks one read-only Session whether a Feature can be built as written: a missing library, a command that isn't allowed, a decision the Tickets leave open. Costs at most $1.
[README: nightjar preflight](../../README.md#check-a-feature-before-the-go-nightjar-preflight)

## Learn from failures: `nightjar retro`

Reads the last 30 days of failed or handed-back Sessions, the Review's issues, the Preflight's questions and your Corrections, and proposes changes to your repo's guidance (CLAUDE.md, standards, a lint rule) as a Feature file you can read and build. Once a Retro's Feature has merged, the next Retro says whether it helped. Costs at most $5 and runs at most 15 minutes.
[README: nightjar retro](../../README.md#learn-from-failures-nightjar-retro)

## Find code that is hard to change: `nightjar survey`

Measures your repo from git (its largest files, the ones changed most, the pairs that always change together, the code no test names), and has one read-only Session propose one refactor of the worst of it as a Feature file you can read and build, the other candidates ranked inside it. Name your source and test files with `survey.sourceFiles` and `survey.testFiles` in `factory.json`, or it guesses them and says so. `nightjar survey src/ui` looks at one folder. Costs at most $3.
[README: nightjar survey](../../README.md#find-code-that-is-hard-to-change-nightjar-survey)

## Tune the review

Every build ends with a review of the whole change, from two angles: does it follow your coding standards, and does it do what the Feature asked? Give it a stronger model than the build, or switch it off.
[README: `review`](../../README.md#review-model)

## Let Nightjar fix its own red pull requests: `pullChecks`

With `pullChecks` on, `--watch` fixes the failed CI checks on its own draft pull requests, until a person starts reviewing.
[README: Configure](../../README.md#configure-factoryjson)

## Take ready pull requests out of draft: `publish`

With `publish` on, `--watch` marks a pull request ready for review once every Ticket is built, the review approved and CI is green. It never merges.
[README: Configure](../../README.md#configure-factoryjson)

## Build several Features at once

Set `parallel` in your own settings, or pass `--parallel 3`, to build up to 8 Features side by side.
[README: Your own settings](../../README.md#your-own-settings-confignightjarconfigjson)

## Many repos (Azure DevOps)

On Azure Repos, one run can build in every repo of a project: a Feature names its repo with a `**Repo:**` line. A **Sweep** makes the same change in many repos, one Feature per repo, with `nightjar sweep`.
[README: Write a Feature](../../README.md#write-a-feature)

## See the hierarchy in a GitHub Project

GitHub's issue list is flat. A GitHub Project with three views shows each Feature with its Tickets and what is waiting on you.
[README: See your Features in a GitHub Project](../../README.md#see-your-features-in-a-github-project)

## Nightjar in your Claude Code status line

The `nightjar-status` plugin shows what Nightjar is building and the day's spend in Claude Code's status line, with a toast when it opens a pull request or needs you.
[README: Status line plugin](../../README.md#status-line-plugin-optional)

## Another Tracker or Code host

Using something other than GitHub or Azure DevOps? Write your own adapter as a module and test it with `nightjar contract`.
[README: Another Tracker or Code host](../../README.md#another-tracker-or-code-host) and [docs/custom-adapters.md](../custom-adapters.md)
