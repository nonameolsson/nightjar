# The Nightjar guide

Nightjar builds your repo's Features while nobody is at the keyboard, and opens a draft pull request for you to review: [What Nightjar solves](learn/what-nightjar-solves.md) says how. The examples use a made-up repo, `acme/widgets`, and a word with a dotted underline is one of Nightjar's own: point at it or tap it to see what it means.

## Get started

- [Install](install.md): what your machine needs, then one command
- [Upgrade Nightjar](upgrade.md): get the new release, and update what an older one copied into your repo
- [Your first Feature](first-feature.md): on GitHub, one small build from start to finish. Then read [Learn](learn/what-nightjar-solves.md) in order for each idea it used
- [Your first Feature on Azure DevOps](azure-devops.md): the same build, with your work on Azure DevOps Boards
- [Your first Feature from Claude Code](claude-code.md): the same build, without leaving a conversation

## Learn

- [What Nightjar solves](learn/what-nightjar-solves.md): what Nightjar is for, and which problem each Learn Article answers
- [Features and Tickets](learn/features-and-tickets.md): how to cut work so an agent builds it well
- [Signals and the Go](learn/signals-and-the-go.md): what starts a build, and how Nightjar tells you it is stuck
- [One build, start to finish](learn/one-build.md): what happens between the Go and the draft, and why you can trust it
- [Why a build stopped: the Cause](learn/the-cause.md): whose move it is when a Feature comes back to you
- [Watching from afar](learn/watching.md): what happened while you were away, and what needs you
- [What it may spend, and when it waits](learn/spending-and-waiting.md): what stops a run from burning money, why it paused, and how to go on sooner
- [Talk back on the draft](learn/talk-back.md): how Nightjar answers your review, and keeps its drafts green and mergeable
- [The Review](learn/the-review.md): how the draft is read and fixed before you read it, with only your decisions left
- [Is the check telling the truth?](learn/trusting-the-check.md): how a red check comes to be the Feature's fault, and a green one to prove something
- [Shape the build: Workflows](learn/shape-the-build.md): more than build and check, such as a bug repro first or a changelog entry

## Write work

- [Write a Feature](write-a-feature.md): real work, written so Nightjar can build it
- [Make Features from Sources](sources.md): alerts, webhooks or a schedule that make Features
- [Fix errors from Sentry](sentry.md): a Feature for each error Sentry alerts on
- [Fix red dependency bumps](dependency-bots.md): Dependabot's or Renovate's pull requests that go red
- [Investigate Alertmanager alerts](alertmanager.md): the cause of a Prometheus alert, looked into
- [One Feature, many repos](many-repos.md): build in several repos, or name which repo a Feature builds in
- [Onboard a repo](onboard.md): for a repo with issues from before Nightjar
- [Join a repo that uses Nightjar](joining.md): for a repo someone else already set up

## Build

- [The Go](the-go.md): what starts a build, on GitHub or Azure DevOps
- [Run it](run.md): start a build, and follow along
- [The draft pull request](pull-request.md): read the draft, or ask for changes on it
- [Limits](limits.md): what a Ticket or a day may spend, and what no setting changes
- [Run unattended](unattended.md): [`--watch`](reference/cli.md#nightjar-build) overnight, on one Claude login or several
- [When the check is red](red-check.md): a check that fails on tests the Feature did not touch
- [Proof](proof.md): each Ticket's new tests, shown to fail without the change
- [Verifier](verifier.md): each acceptance criterion, tested by a spec Nightjar runs

## Watch the builds

- [`nightjar ui`](ui.md): the page and its views, such as Today and the Board
- [A Feature's drawer and page](feature-page.md): what one Feature asks of you, and where you answer
- [Try the factory](try-the-factory.md): every Feature on one page, and the ones that need you in a row
- [The Fleet](fleet.md): Stop, Give the Go again or Take over a Build
- [Measures](measures.md): how well the factory has worked, and what to change first
- [The Logbook](logbook.md): what a build did, Session by Session
- [Open the page on your phone](phone.md): read [`nightjar ui`](reference/cli.md#nightjar-ui) away from your desk
- [Talk to Nightjar from Claude Code](mcp.md): ask about the builds, or give the Go, in a conversation
- [Nightjar in your Claude Code status line](status-line.md): what Nightjar builds now, under your prompt

## Go further

- [Check a Feature before the Go](preflight.md): whether a Feature can be built, before it spends
- [Learn from failures](retro.md): fixes to your repo's guidance, proposed from failed Sessions
- [Decide what to do next](shortlist.md): the finished work that waits on you, and the few issues to build next
- [Find code that is hard to change](survey.md): refactors of your repo, ranked
- [Find a bug's cause](explore.md): an issue investigated and its cause posted, building nothing

## Configure

- [Change `factory.json`](configure.md): change what the repo's `factory.json` says, or look up one of its keys
- [`nightjar init` in full](init.md): what the setup asks and writes, and how to script it
- [Your own settings](settings.md): your daily limit, how many Features build at once, and whose Features to build
- [The Settings page](settings-page.md): change your settings and the repo's in [`nightjar ui`](reference/cli.md#nightjar-ui)
- [The Nightjar App](nightjar-app.md): Nightjar's comments and drafts on GitHub from an App, not from your own login
- [Workflows](workflows.md): extra Steps in a build, or a prompt of your own on every Ticket
- [Ready-made Workflows](shipped-workflows.md): a bug repro, new tests, a security scan or a changelog entry, without writing the Workflow
- [Move to a new library or version](migrate.md): your code moved to a new major version, library or API
- [Show the running app to a build](running-app.md): screenshots in the draft, or an agent that looks at your screens
- [Another Tracker or Code host](another-tracker.md): for a Tracker or Code host that is neither GitHub nor Azure DevOps
- [GitHub Project](github-project.md): each Feature with its Tickets, on GitHub
- [Custom Adapter modules](../custom-adapters.md): write that Adapter module

## Reference

- [Words you'll meet](words.md): a word like Signal or Go, in one line
- [The Ticket contract](../ticket-contract.md): every rule a Feature and its Tickets follow
- [CLI commands](reference/cli.md): every command and its flags
- [`factory.json` keys](reference/factory-json.md): every key, its type and its default
- [Signals](reference/signals.md): each Signal and its default name
- [`@nonameolsson/nightjar`](reference/package.md): every type and contract suite an Adapter module is written with
- [`@nonameolsson/nightjar/run`](reference/package-run.md): every export a client reads a run with
- [`@nonameolsson/nightjar/tickets`](reference/package-tickets.md): every export a client checks Tickets with
- [Read a run from your own code](client.md): show what Nightjar is doing in your own tool, or check Tickets the way it does
- [The `.factory/` folder](factory-folder.md): what Nightjar keeps on disk

## Help

- [Troubleshooting](troubleshooting.md): something stopped or did not start
- [Diagnose a stuck Feature](diagnose.md): its Case file, or the repair of an older ledger
- [Changelog](../../CHANGELOG.md): what each release added, improved and fixed
