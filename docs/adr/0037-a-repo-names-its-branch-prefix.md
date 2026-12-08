# A repo names its branch prefix

Every branch Nightjar built on started with `factory/`, and that prefix was how it told its own branches and drafts from a person's: the Pull-check fix, the Conflict fix, Publish and Feedback rounds all list the open pull requests under it. A team whose branch rules or naming conventions want another prefix could not have one.

So `factory.json` may name `branchPrefix`, such as `nightjar/`. A new Feature's branch starts with it.

A change of prefix must not orphan the work already open. Nightjar keeps `factory/` as one of its prefixes whatever `branchPrefix` says: a draft opened before the change is still found by every pass, and a Feature whose Logbook says its last build was on its `factory/` branch goes on there, so a feedback round or a new Go adds to the open draft rather than opening a second one. Only a Feature with no build on its `factory/` branch takes the new prefix. A worktree folder under `factory/` keeps its old name; one under another prefix is named for the whole branch, its slashes as dashes, so two prefixes never share a folder.

With many repos in one run, each repo's `branchPrefix` must match the Home repo's, as its Signal names do (ADR 0022): the run lists drafts across the repos under one set of prefixes.

A Code host module written before this lists drafts under `factory/` alone. It may expose `branchPrefixes` to follow the repo's prefix.
