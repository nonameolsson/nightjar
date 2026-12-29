# CLI commands

Every command, with the usage it prints.

An item marked Unreleased is on `main` but not in the latest release yet.

## `nightjar --help`

```text
nightjar builds your Features with nobody at the keyboard.

usage: nightjar <command> [options]
       nightjar FEATURE        same as: nightjar build FEATURE

START
  nightjar init [--yes] [--dry-run] [--no-tour] [--skills] [...]
      Write factory.json, create the Signal labels and the Nightjar mark's
      label, check the logins, then make your first Feature and build it once
      you give it the Go.
      --yes         ask nothing
      --dry-run     only show what it would do
      --no-tour     skip the first Feature
      --skills      only copy the nightjar plugin's skills into .claude/skills
      Every other flag (--check, --setup, --tracker-*, ...): init --help
  nightjar doctor [FEATURE]
      Check this machine and list the Features it would build; builds
      nothing (--dry-run is the old name). With FEATURE, check that
      Feature's open Tickets against the Ticket contract instead; exits 1
      when one fails.
  nightjar preflight FEATURE
      Run that Feature's Preflight now, before its Go: setup, then one
      read-only Session that says buildable, questions or out of reach.
      Exits 1 unless buildable.
  nightjar app [--org ORG] [--replace] [--port PORT]
      Make a Nightjar App on GitHub from a page on http://127.0.0.1:4547,
      so Nightjar acts as its bot, not as you, and save it to your
      config.json.
      --org         make it under this organization
      --replace     make a new one in place of the App config.json names
      --port        serve the page on this port, 4547 by default

QUEUE
  nightjar create [--dry-run] FILE
      Make a Feature and its Tickets on the Tracker from a Feature file.
  nightjar sweep ID [--go]
      Make one Feature under a Sweep for each listed repo that has none.
      Never edits a Feature that exists.
      ID            the Sweep: the item above a Feature that lists the repos
      --go          also assign each new Feature to you and give it the Go

BUILD
  nightjar build FEATURE
      Build one Feature now, by its id (42, #42, PROJ-123).
  nightjar build --watch [--poll SECONDS] [--parallel N]
      Build the Features assigned to you with the Go, oldest first, and
      look again every 2 minutes.
      --poll        look again after this many seconds (at least 30)
      --parallel    hold N Slots, so N Features build at once (1 to 8)
  nightjar build --once [--parallel N]
      Build the oldest Feature assigned to you with the Go, then exit.

  Options for build, preflight, retro, survey, shortlist and explore:
    --model M         The model of every Session, over a Ticket's own line
                      and factory.json.
    --effort LEVEL    The effort of every Session, over a Ticket's own line
                      and factory.json.
    --use-api-key     Bill ANTHROPIC_API_KEY instead of your Claude plan.
    --profile NAME    Run the Sessions as the Claude login in ~/.claude-NAME
                      (a path is the folder itself; default is ~/.claude).
  doctor takes --use-api-key and --profile. Each of these flags is over the
  same setting in your config.json.

SEE WHAT HAPPENED
  nightjar ui [--port PORT] [--allow-host NAME]
      Serve a page about this repo's builds on http://127.0.0.1:4545
      (127.0.0.1 only), read from .factory/.
      --port        listen on this port, 4545 by default
      --allow-host  also answer behind a proxy under NAME
  nightjar logbook FEATURE [--follow]
      Print that Feature's Logbook: its Sessions and Nightjar's decisions,
      in order, with each Transcript's path.
      --follow      keep printing new decisions until the build ends
  nightjar logbook --session ID [--full] [--follow]
      Print one Session: the Coding agent's text and a line per Tool call.
      --full        add each tool result
      --follow      keep printing new lines until the Session ends
  nightjar diagnose FEATURE [--out FILE] [--offline]
      Print that Feature's Case file: one Markdown document of what
      Nightjar knows, sized to paste into a conversation.
      --out FILE    write it to FILE
      --offline     make no Tracker or Code host call

INVESTIGATE
  nightjar explore ISSUE
      Investigate an issue assigned to you that carries the explore Signal,
      in one sandboxed Session (at most $3 and 20 minutes), and post its
      cause as one comment. Builds nothing.
  nightjar retro [--create]
      Read the Sessions of the last 30 days that failed or were handed
      back, and propose changes to this repo's guidance as a Feature file
      in .factory/plans/ (at most $5 and 15 minutes).
      --create      make it on the Tracker, with no Signal
  nightjar survey [PATH] [--create]
      Measure this repo from git and rank up to five refactors of code that
      is hard to change, each a Feature file; the top one is written to
      .factory/plans/ and all to a Survey file beside it (at most $3 and
      10 minutes).
      PATH          narrow it to a folder or file
      --create      make the top one on the Tracker, with no Signal
  nightjar shortlist
      Say what to do next: the finished work that waits on you, the next
      three to five issues to build, and the issues that look done,
      replaced or doubled. One read-only Session reads the open issues (at
      most $5 and 15 minutes). Changes nothing on the Tracker.

CONNECT
  nightjar mcp
      Serve this repo's builds to an MCP client over stdio
      (claude mcp add nightjar -- nightjar mcp).
  nightjar intake [--port PORT] [--host HOST]
      Take the webhooks of factory.json's Sources on
      http://127.0.0.1:4546/sources/NAME and make each Feature on the
      Tracker. Builds nothing.
      --port        listen on this port, 4546 by default
      --host        listen on this address, 127.0.0.1 by default

MAINTAIN
  nightjar upgrade [--dry-run]
      Bring the agent section and the copied skills up to this release,
      leaving each one you edited as it is.
      --dry-run     only print what it would change
  nightjar repair-ledger [--dry-run]
      Fix an older .factory/runs.jsonl that counted a resumed Session's
      earlier runs again.
      --dry-run     only print what it would change
  nightjar contract MODULE
      Check a module's own Tracker or Code host against the contract
      suites.

  --version, -v     Print the installed version.
  --help, -h        Print this help; COMMAND --help prints one command's.

Terms (see GLOSSARY.md for the rest)
  Feature     the change one draft pull request builds, with its Tickets
  Go          the Signal you put on a Feature to say "build this"
  Signal      a mark (label or tag) on a Feature or Ticket that steers a build
  Slot        one place for work on one Feature; --parallel sets how many
  Session     one run of the Coding agent; its Transcript is all it did
  Logbook     every Session on a Feature plus Nightjar's decisions, in order
  Case file   one Markdown document of what Nightjar knows about a stuck Feature
Files: factory.json is this repo's; ~/.config/nightjar/config.json is yours.
Exit codes: 0 done, 1 a build that did not end well or a check that failed,
2 bad arguments or a machine that cannot run it.
More: docs/articles/ and README.md in the repo.
```

## `nightjar build`

```text
usage: nightjar build <FEATURE | --watch | --once> [--poll SECONDS] [--parallel N]
                     [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  FEATURE     build that Feature now, by its id (42, #42, PROJ-123); "nightjar FEATURE" does the same
  --watch     build the Features assigned to you with the Go, oldest first, and look again every 2 minutes
  --once      build the oldest Feature assigned to you with the Go, then exit
  --poll SECONDS  with --watch only: look again after this many seconds (at least 30), over your config.json's pollSeconds
  --parallel N    with --watch or --once only: hold N Slots, so N Features build at once (1 to 8), over your config.json's parallel
  --model M       the model of every Session, over a Ticket's own line and factory.json
  --effort LEVEL  the effort of every Session, over a Ticket's own line and factory.json
  --use-api-key   bill ANTHROPIC_API_KEY instead of your Claude plan
  --profile NAME  run the Sessions as the Claude login in ~/.claude-NAME (a path is the folder itself; default is ~/.claude), over your config.json's profile or its profiles, the Login pool
```

## `nightjar doctor`

```text
usage: nightjar doctor [FEATURE] [--use-api-key] [--profile NAME]

  doctor          check this machine and list the Features it would build, building nothing (--dry-run is the old name)
  doctor FEATURE  check that Feature's open Tickets against the Ticket contract, changing nothing; exits 1 when one fails
  --use-api-key   check with ANTHROPIC_API_KEY instead of your Claude plan
  --profile NAME  check the Claude login in ~/.claude-NAME (a path is the folder itself; default is ~/.claude), and not those of your config.json's profiles, the Login pool
```

## `nightjar init`

```text
usage: nightjar init [--yes] [--dry-run] [--no-tour] [--skills] [--use-api-key] [--profile NAME]
                     [--check CMD] [--setup CMD] [--quick-check CMD] [--allowed-commands LIST]
                     [--tracker TYPE] [--tracker-repo R] [--tracker-organization O] [--tracker-project P]
                     [--tracker-feature-type T] [--tracker-ticket-type T] [--tracker-path PATH]
                     [--code-host TYPE] [--code-host-repo R] [--code-host-organization O]
                     [--code-host-project P] [--code-host-path PATH]

  --skills   copy the nightjar plugin's skills into .claude/skills as nightjar-setup, nightjar-feature, nightjar-diagnose and nightjar-today, and stop
  --yes, -y  take every default and ask nothing; a value with no default must be given by its flag
  --dry-run  check the machine, show what init would write and create, taking each answer as --yes does,
             and name each value that lacks a flag; asks, writes and creates nothing
  --no-tour  stop once factory.json and .gitignore are written, with the recap of how to go on,
             making no first Feature
  a flag sets its answer and skips its question; --allowed-commands is comma separated, or none;
  --setup is the install a new worktree needs, such as npm ci; init offers what your files name;
  --quick-check is a fast typecheck or lint run before the check, a formatter first if you like; init offers
  the repo's typecheck and lint scripts, after its format script where it has a format check too
```

## `nightjar upgrade`

```text
usage: nightjar upgrade [--dry-run]

  Brings what an older release copied into this repo up to the running one: the Nightjar section
  in AGENTS.md or CLAUDE.md, and the skills in .claude/skills that init --skills copied. It shows
  each diff, then rewrites each copy you have not edited. A copy you edited, or one with no record
  of its release, is left as it is, with a line on how to update it by hand. A copy a newer release
  wrote is left as it is. It adds nothing the repo does not have.

  --dry-run  print what it would change, and change nothing
```

## `nightjar app`

```text
usage: nightjar app [--org ORG] [--replace] [--port PORT]

  --org ORG    make the App under the organization ORG, which you administer, as for a company's server
  --replace    make a new App in place of the one your config.json names; the old one stays on GitHub
  --port PORT  serve the page on this port, 4547 by default
```

## `nightjar preflight`

```text
usage: nightjar preflight FEATURE [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  FEATURE  run that Feature's Preflight now, before its Go: setup in the worktree a build would use, then one read-only Session (preflight.usd and preflight.minutes, $1 and 10 by default) that says buildable, questions or out of reach; it changes no Signal and posts no comment, and exits 1 unless buildable
```

## `nightjar retro`

```text
usage: nightjar retro [--create] [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  retro     read the Sessions of the last 30 days that failed or were handed back, and have one read-only Session (at most $5 and 15 minutes) propose changes to this repo's guidance as a Feature file in .factory/plans/
  --create  make it on the Tracker, with no Signal
```

## `nightjar survey`

```text
usage: nightjar survey [PATH] [--create] [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  survey    measure this repo from git (the largest files, the most changed of the last 90 days, the pairs that change together, the source files no test names), and have one read-only Session (at most $3 and 10 minutes) rank up to five refactors of code that is hard to change, each a Feature file, the top one in .factory/plans/
  PATH      narrow it to a folder or file
  --create  make the top one on the Tracker, with no Signal
```

## `nightjar shortlist`

Unreleased.

```text
usage: nightjar shortlist [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  shortlist  read the open issues, Nightjar's open pull requests and what this machine recorded, and have one read-only Session (at most $5 and 15 minutes) say what to do next: the finished work that waits on you, the next three to five issues to build, and the issues that look done, replaced or doubled; it is written to .factory/plans/, and nothing changes on the Tracker or the Code host
```

## `nightjar explore`

```text
usage: nightjar explore ISSUE [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  ISSUE  investigate that issue, assigned to you and carrying the explore Signal, in one sandboxed Session (at most $3 and 20 minutes; explore in factory.json raises them) in a worktree thrown away after it, and post its cause as one comment; builds nothing
```

## `nightjar create`

```text
usage: nightjar create [--dry-run] FILE

  FILE       a Feature and its Tickets as Markdown, in the shape of docs/ticket-contract.md
  --dry-run  read the file and say what it would make, making nothing
```

## `nightjar logbook`

```text
usage: nightjar logbook FEATURE [--follow]
       nightjar logbook --session ID [--full] [--follow]

  FEATURE       print that Feature's Logbook: each Session and each decision of Nightjar's, in order, with every Session's Transcript path
  --session ID  print one Session: the Coding agent's text and a line per tool call
  --full        with --session: add each tool call's result
  --follow      with FEATURE: after the Logbook, keep printing each new decision and the running Session's lines, from Session to Session, and exit when the build ends or the run stops; a Feature that is not building prints its Logbook and exits
                with --session: keep printing the lines a running Session gains, and exit when it ends or the run stops
```

## `nightjar ui`

```text
usage: nightjar ui [--port PORT] [--allow-host NAME]

  --port PORT        listen on this port, 4545 by default
  --allow-host NAME  also answer behind a proxy under NAME
```

The page has these views, each at its own address.

### Today

Its address is `/#today`.

### Board

Its address is `/#board`.

### Table

Its address is `/#table`.

### Overview

Its address is `/#overview`.

### Fleet

Its address is `/#fleet`.

### Measures

Its address is `/#measures`.

### Survey

Its address is `/#survey`.

### Shortlist

Unreleased.

Its address is `/#shortlist`.

## `nightjar sweep`

```text
usage: nightjar sweep ID [--go]

  ID    the Sweep, with a **Repos:** line and the Tickets every repo gets: a work item one level above the Feature's type,
        or on GitHub any issue of the owner (owner/name#N outside the Home repo)
  --go  also assign each new Feature to you and give it the Go; without it no Feature gets the Go
```

## `nightjar contract`

```text
usage: nightjar contract MODULE

  MODULE  a module, as a path from here, that exports trackerHarness and/or codeHostHarness;
          runs the Tracker and Code host contract suites over them and names each behaviour that fails
```

## `nightjar diagnose`

```text
usage: nightjar diagnose FEATURE [--out FILE] [--offline]

  FEATURE     print that Feature's Case file: one Markdown document of what Nightjar knows of it (where it stands, its Logbook, the last gate report, refused calls, the end of its failed Sessions, faults, cost, its worktree and branch, what the Tracker and the Code host say, versions), sized and cleaned to paste into a conversation
  --out FILE  write the Case file to FILE instead, and print the file's path
  --offline   make no Tracker or Code host call: the Case file holds this machine alone, and says so in those sections
```

## `nightjar intake`

```text
usage: nightjar intake [--port PORT] [--host HOST]

  --port PORT  the port to listen on, 4546 by default
  --host HOST  the address to listen on, 127.0.0.1 by default; set it for a reverse proxy on another machine
```

## `nightjar mcp`

```text
usage: nightjar mcp

  serve this repo's builds to an MCP client over stdio: read the run's status, a Feature's Case file and Logbook, and a Session; Give the Go, Take over and Stop, as the page's buttons do
  add it to Claude Code, in the repo: claude mcp add nightjar -- nightjar mcp
```

## `nightjar repair-ledger`

```text
usage: nightjar repair-ledger [--dry-run]

  Sets each line of .factory/runs.jsonl that counted a resumed Session's earlier runs again
  (a Quick round or fix round recorded before Nightjar took a resumed run's own spend) to
  what that round spent, read from the Session's Transcript in .factory/logs/. The ledger as
  it was is kept beside it. Run it in the repo, with no run going there.

  --dry-run  print the lines it would change, and change nothing
```

Generated by `npm run reference` from the `*_USAGE` constants of `src/` and `VIEWS` in `src/ui-views.ts`. Do not edit.
