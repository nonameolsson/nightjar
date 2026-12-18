# The Nightjar guide

Nightjar builds your repo's Features while nobody is at the keyboard. You write what you want on your Tracker (GitHub Issues or Azure DevOps Boards), say "go", and Nightjar has Claude Code build it and opens a draft pull request for you to review.

These Articles are the whole of Nightjar's docs: each starts with the short path, and goes on to every command, flag and key of its topic. The [README](../../README.md) is a short pitch, with the platforms Nightjar runs on.

How it works:

1. **You write a Feature**: an issue with a spec, split into small Tickets, each with acceptance criteria.
2. **You give it the Go**: assign the Feature to yourself and add the [`factory-go`](reference/signals.md#factory-go) label.
3. **Nightjar builds it**: one Ticket at a time, on its own branch, running your repo's check after each one.
4. **You get a draft pull request**: one per Feature, with a commit per Ticket and a review already done.
5. **You review it**: merge it, or comment and give the Go again to have Nightjar answer.

Nightjar never merges, never closes your issues by hand, and never starts work you did not give the Go.

New to all of it? Read [Install](install.md), then [Your first Feature](first-feature.md). The examples use a made-up repo, `acme/widgets`: a small web app in any language. A word with a dotted underline is one of Nightjar's own: point at it or tap it to see what it means.

## Get started

- [Install](install.md): you are setting up your machine
- [Your first Feature](first-feature.md): you want to see one build end to end
- [Words you'll meet](words.md): a word like Signal or Go is new to you
- [`nightjar init` in full](init.md): you want every question, file and flag of the setup, or to script it
- [Read a run from your own code](client.md): your own tool should show what Nightjar is doing, or check Tickets the way it does

## Learn

- [Features and Tickets](learn/features-and-tickets.md): you want to know how to cut work so an agent builds it well
- [Signals and the Go](learn/signals-and-the-go.md): you want to know what starts a build, and how Nightjar tells you it is stuck
- [One build, start to finish](learn/one-build.md): you want to know what happens between the Go and the draft, and why you can trust it
- [Why a build stopped: the Cause](learn/the-cause.md): a Feature came back to you, and you want to know whose move it is
- [Watching from afar](learn/watching.md): you left it running, and want to know what happened and what needs you
- [What it may spend, and when it waits](learn/spending-and-waiting.md): you want to know what stops a run from burning money, and why it paused
- [Talk back on the draft](learn/talk-back.md): you want Nightjar to answer your review, and keep its drafts green and mergeable
- [The Review](learn/the-review.md): you want the draft read and fixed before you read it, and only your decisions left
- [Is the check telling the truth?](learn/trusting-the-check.md): you want a red check to be the Feature's fault, and a green one to prove something
- [Shape the build: Workflows](learn/shape-the-build.md): your repo needs more than build and check, such as a bug repro first or a changelog entry

## Write work

- [Write a Feature](write-a-feature.md): you are writing real work for Nightjar
- [Make Features from Sources](sources.md): you want alerts, webhooks or a schedule to make Features
- [One Feature, many repos](many-repos.md): you build in several repos, or name which repo a Feature builds in
- [Onboard a repo](onboard.md): your repo has issues from before Nightjar
- [Join a repo that uses Nightjar](joining.md): someone else already set it up

## Build

- [The Go](the-go.md): you want to know what starts a build, on GitHub or Azure DevOps
- [Run it](run.md): you want Nightjar to build, and to follow along
- [The draft pull request](pull-request.md): you want to read the draft, or ask for changes on it
- [Limits](limits.md): you want what a Ticket or a day may spend, and what no setting changes
- [Run unattended](unattended.md): you want [`--watch`](reference/cli.md#nightjar-build) to run overnight without the login expiring
- [When the check is red](red-check.md): the check fails on tests the Feature did not touch
- [Proof](proof.md): you want each Ticket's new tests shown to fail without the change

## Watch the builds

- [`nightjar ui`](ui.md): you want the page, its Fleet and its Measures
- [The Fleet](fleet.md): you want to Stop, Give the Go again or Take over a Build
- [Measures](measures.md): you want how well the factory has worked, and what to change first
- [The Logbook](logbook.md): you want to see what a build did, Session by Session
- [Open the page on your phone](phone.md): you want [`nightjar ui`](reference/cli.md#nightjar-ui) on your phone
- [Talk to Nightjar from Claude Code](mcp.md): you want to ask about the builds, or give the Go, in a Claude conversation
- [Nightjar in your Claude Code status line](status-line.md): you want what Nightjar builds now in Claude Code's status line

## Go further

- [Check a Feature before the Go](preflight.md): you want to know a Feature can be built before it spends
- [Learn from failures](retro.md): you want Nightjar to propose fixes to your repo's guidance
- [Find code that is hard to change](survey.md): you want Nightjar to propose refactors of your repo, ranked
- [Find a bug's cause](explore.md): you want Nightjar to investigate an issue and post its cause, building nothing

## Configure

- [Change `factory.json`](configure.md): you want to change what the repo's `factory.json` says, or look up one of its keys
- [Your own settings](settings.md): you want to change your daily limit, how many Features build at once, or whose Features to build
- [The Nightjar App](nightjar-app.md): you want Nightjar's comments and drafts on GitHub to come from an App, not from your own login
- [Workflows](workflows.md): you want extra Steps in a build, such as a bug repro, new tests, a security scan or a changelog entry
- [Another Tracker or Code host](another-tracker.md): your Tracker or Code host is neither GitHub nor Azure DevOps
- [GitHub Project](github-project.md): you want to see each Feature with its Tickets on GitHub
- [Custom Adapter modules](../custom-adapters.md): you are writing that Adapter module

## Reference

- [The Ticket contract](../ticket-contract.md): you want every rule a Feature and its Tickets follow
- [CLI commands](reference/cli.md): you want every command and its flags
- [`factory.json` keys](reference/factory-json.md): you want every key, its type and its default
- [Signals](reference/signals.md): you want each Signal and its default name
- [`@nonameolsson/nightjar`](reference/package.md): you want every type and contract suite an Adapter module is written with
- [`@nonameolsson/nightjar/run`](reference/package-run.md): you want every export a client reads a run with
- [`@nonameolsson/nightjar/tickets`](reference/package-tickets.md): you want every export a client checks Tickets with
- [The `.factory/` folder](factory-folder.md): you want what Nightjar keeps on disk

## Help

- [Troubleshooting](troubleshooting.md): something stopped or did not start
- [Diagnose a stuck Feature](diagnose.md): you want its Case file, or to repair an older ledger
- [Changelog](../../CHANGELOG.md): you want what each release added, improved and fixed
