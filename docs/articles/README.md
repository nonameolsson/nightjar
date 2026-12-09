# The Nightjar guide

Nightjar builds your repo's Features while nobody is at the keyboard. You write what you want on your Tracker (GitHub Issues or Azure DevOps Boards), say "go", and Nightjar has Claude Code build it and opens a draft pull request for you to review.

This guide is the short path, and its Configure pages hold every key of `factory.json` and your own settings. The [README](../../README.md) is the full reference for the rest, with every command and flag.

How it works:

1. **You write a Feature**: an issue with a spec, split into small Tickets, each with acceptance criteria.
2. **You give it the Go**: assign the Feature to yourself and add the `factory-go` label.
3. **Nightjar builds it**: one Ticket at a time, on its own branch, running your repo's check after each one.
4. **You get a draft pull request**: one per Feature, with a commit per Ticket and a review already done.
5. **You review it**: merge it, or comment and give the Go again to have Nightjar answer.

Nightjar never merges, never closes your issues by hand, and never starts work you did not give the Go.

New to all of it? Read [Install](install.md), then [Your first Feature](first-feature.md). The examples use a made-up repo, `acme/widgets`: a small web app in any language.

## Get started

- [Install](install.md): you are setting up your machine
- [Your first Feature](first-feature.md): you want to see one build end to end
- [Words you'll meet](words.md): a word like Signal or Go is new to you

## Write work

- [Write a Feature](write-a-feature.md): you are writing real work for Nightjar
- [The Ticket contract](../ticket-contract.md): you want every rule a Feature and its Tickets follow
- [Join a repo that uses Nightjar](joining.md): someone else already set it up

## Run

- [Run it](run.md): you want Nightjar to build, and to follow along
- [Open the page on your phone](phone.md): you want `nightjar ui` on your phone

## Configure

- [`factory.json`](configure.md): you want to change what the repo's `factory.json` says, or look up one of its keys
- [Your own settings](settings.md): you want to change your daily limit, how many Features build at once, or whose Features to build
- [Workflows](workflows.md): you want extra Steps in a build, such as a bug repro
- [Another Tracker or Code host](another-tracker.md): your Tracker or Code host is neither GitHub nor Azure DevOps
- [GitHub Project](github-project.md): you want to see each Feature with its Tickets on GitHub
- [Custom Adapter modules](../custom-adapters.md): you are writing that Adapter module

## Help

- [Troubleshooting](troubleshooting.md): something stopped or did not start
- [Going further](going-further.md): you want alerts, schedules, many repos and more
