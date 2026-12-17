# The Verifier proves each criterion with a spec Nightjar runs

The Review's Spec axis says per acceptance criterion whether the diff meets it (#399), but it reads: it never runs anything. The Proof run (ADR 0029) runs a Ticket's own tests on the base, and those tests are written by the Session that built the code, so they show what that Session thought to test. Neither says whether a criterion holds when an independent check is run against the branch.

So a repo may switch on the **Verifier** (`verifier.enabled`, off by default). Before the Review, one new Session that never saw the build writes a spec for each acceptance criterion a test can show, from the Tickets alone. Nightjar runs each spec itself, outside the sandbox as it runs the check (ADR 0005), in the base worktree (ADR 0029) at the base commit and again at the branch's head. Red on the base and green on the branch is `met`; green on both is `not verified`, as the spec shows nothing of the change; red on the branch is `not met`, unless the spec failed to load there and so ran no test, which is `not verified`. A criterion no test can show, or one the Session wrote no usable spec for (one at a path that matches no `tests` entry, that another spec took, or that already holds a test of the repo, which the spec would replace), is `not verified` with the reason, and is no failure.

- **The Session writes no file.** It has Read, Glob and Grep, and answers each spec's path and whole text; its settings take no argument, so no Workflow or `factory.json` input loosens them. Nightjar writes the text to a throwaway folder, copies it into the worktree for the run, and removes both. The specs are never committed, and live in memory for the build, so the Review after each Review round runs the same specs again without another Session.
- **It sees the Tickets and the repo, not the build.** Its request holds the Tickets' criteria and the repo's `tests` entries and nothing else: no diff, no Review, no Session of the build. It can read the repo, so it is not blind to the code, and its prompt says to test what a criterion states, never how the code does it.
- **The specs run with the repo's `tests` entries.** A spec's path must match an entry's `files`, which gives the command that runs it. A repo with no `tests` has no way to run a spec, so its criteria are `not verified` and no Session starts.
- **A check a person wrote is used instead.** A criterion that names, in backticks, a test file an entry runs is held to that file as the Ticket has it, and no spec is written for it.
- **The result joins the Review.** The Review section names each spec and its result beside its criterion. A `not met` result turns the criterion `not met`, holds the Review's verdict at `changes` and becomes an `agent` issue for a Review round, with what the spec reported, as the specs are thrown away. The draft opens as it does for any Review that asks for changes.
- **It never stops a build.** A Session that fails, a worktree that does not open or a command that cannot run leaves the criteria `not verified`, with why; only a pause of the Session pauses the run.
- **Out of scope:** a check that needs a running app (#194, #207, #184).

## Considered Options

- **A Workflow Step.** A Step edits the Feature's branch and commits its result, and its Session may run commands in the sandbox. The Verifier changes no file and commits nothing, and its Session reads only, so it shares the Preflight's shape: a closed Session set by a `factory.json` key no Workflow reaches.
- **Let the Session write the files and run them in the sandbox.** Rejected: the sandbox has no network and opens no port, so a spec that needs either would fail there for that reason alone. Nightjar runs them where it runs the check.
- **Run each spec once, on the branch alone.** Rejected: a spec green on the branch proves nothing when it is green on the base too. The base run is what makes `met` mean the change did it.

## Consequences

- A Verifier costs a Session, up to `verifier.usd` (default 2), once in a build, and two runs of the specs before each Review.
- A badly written spec can read `not met` for a criterion the code meets, as one that asserts the wrong thing does. A spec that cannot load on the branch (the gate's `loadFailure` names it) ran no test, so it is `not verified`, not `not met`. The `not met` issue carries the spec's report so a Review round, or a person, can see and decline it; a declined one still holds the Review at `changes`, as any `not met` criterion does.
