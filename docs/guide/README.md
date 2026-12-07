# The Nightjar guide

Nightjar builds your repo's Features while nobody is at the keyboard. You write what you want on your Tracker (GitHub Issues or Azure DevOps Boards), say "go", and Nightjar has Claude Code build it and opens a draft pull request for you to review.

This guide is the short path. The [README](../../README.md) is the full reference, with every flag and key.

## How it works

1. **You write a Feature**: an issue with a spec, split into small Tickets, each with acceptance criteria.
2. **You give it the Go**: assign the Feature to yourself and add the `factory-go` label.
3. **Nightjar builds it**: one Ticket at a time, on its own branch, running your repo's check after each one.
4. **You get a draft pull request**: one per Feature, with a commit per Ticket and a review already done.
5. **You review it**: merge it, or comment and give the Go again to have Nightjar answer.

Nightjar never merges, never closes your issues by hand, and never starts work you did not give the Go.

## Pages

| Page                                     | Read it when                                          |
| ---------------------------------------- | ----------------------------------------------------- |
| [Words you'll meet](words.md)            | A word like Signal or Go is new to you                |
| [Install](install.md)                    | You are setting up your machine                       |
| [Your first Feature](first-feature.md)   | You want to see one build end to end                  |
| [Write a Feature](write-a-feature.md)    | You are writing real work for Nightjar                |
| [Run it](run.md)                         | You want Nightjar to build, and to follow along       |
| [Phone](phone.md)                        | You want `nightjar ui` on your phone                  |
| [Configure](configure.md)                | You want to change what `factory.json` says           |
| [Workflows](workflows.md)                | You want extra Steps in a build, such as a bug repro  |
| [Join a repo that uses Nightjar](joining.md) | Someone else already set it up                    |
| [Troubleshooting](troubleshooting.md)    | Something stopped or did not start                    |
| [Going further](going-further.md)        | You want alerts, schedules, many repos and more       |

New to all of it? Read [Install](install.md), then [Your first Feature](first-feature.md).

The examples use a made-up repo, `acme/widgets`: a small web app in any language.
