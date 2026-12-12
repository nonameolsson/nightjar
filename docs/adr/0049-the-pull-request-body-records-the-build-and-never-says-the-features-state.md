# The pull request body records the build and never says the Feature's state

A teammate opened a Nightjar pull request and read a status that was no longer true. On [#991](https://github.com/nonameolsson/nightjar/pull/991) Nightjar stopped after 2 Review rounds and wrote the draft's body, which opened with "**Waiting on you**: Its Review still asks for changes after 2 Review rounds." and held a "Conflicts with main" notice. Both were true then. A person then merged `main` into the branch, fixed the Review's issues, pushed, and merged the pull request. The merged pull request still said "Waiting on you" and "Conflicts with main". Nightjar writes the body only while it works on a Feature, and a Feature waiting on a person, or merged by one, gets no other run, so nothing took the old words back.

So the body holds only what stays true once the branch moves:

- **It opens with why the build ended, at the commit it ended on, in the past tense.** "Nightjar's build ended at `7ef6dbb`: its Review still asked for changes after 2 Review rounds." A build that ended complete and green says so the same way. It is a fact about that commit, true whatever happens to the branch after. No state word ("Waiting on you", "Pull request", "Paused") opens the body any more: the Feature's state is its Status note's to say, the one record of it (ADR 0012), and the note keeps its state word and headline as before. A revisit pass that hands the Feature to a person swaps the line for its own, at its commit.
- **No Conflicts notice.** The body no longer says "This pull request conflicts with `main`". Whether a pull request conflicts, and whether it merged, is the Code host's to show: its own page reads it live and is always current, where a body Nightjar wrote is current only until a person acts. What reads whether a draft conflicts (Publish, the Conflict fix pass, the revisit passes) reads the Code host, never the body.
- **What a fix did stays.** Each `### Conflict fix N` block stays, under a plain `## Conflicts` heading, as a record of that fix. "The check fails" and "The check could not run" name the commit the check ran on.

A body written before keeps its notice and headline until Nightjar next writes it: a rebuild writes the body anew, and a Pull-check fix, a Conflict fix or a hand-over drops the old notice and replaces the old headline. No migration runs.

## Considered Options

- **Keep the state word and refresh the body whenever the state changes.** Rejected: the state changes when a person acts, with no run of Nightjar to see it. A refresh on each run, or a CI workflow on each push, narrows the gap without closing it, and the Status note already says the state in one place.
- **Keep the notice, worded as of a time ("conflicted with `main` at 13:57").** Rejected: a reader takes a notice at the top of a pull request as current whatever its date, and the Code host already says it better.
- **Drop the opening line.** Rejected: why the build stopped is what a reviewer needs first, and said of a named commit it stays true.

## Consequences

- The body's first line and the Status note's headline no longer read alike; the comment that hands a Feature to a person still opens with the note's headline.
- A reader of a pull request finds whether it waits on someone on the Feature's Status note, and whether it conflicts on the Code host's page.
- The Code host's optional `conflicts(pull)` is no longer called after a draft opens; the Conflict fix pass reads the `conflicts` its `nightjarDrafts` lists.
