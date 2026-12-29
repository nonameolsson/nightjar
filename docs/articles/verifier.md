# Verifier: each acceptance criterion tested by a spec

See in the draft whether each acceptance criterion passed a real test.

The [Review](learn/the-review.md) reads the code and says whether it meets each criterion, but it runs nothing. The **Verifier** adds a test. An agent that never saw the build writes a spec (a test file) for each criterion, and Nightjar runs it.

## Turn it on

The Verifier is off by default. Add both of these to `factory.json`:

```json
"tests": [{ "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" }],
"verifier": { "enabled": true }
```

`tests` tells Nightjar how to run a spec. Without it, every criterion stays not verified. If your test runner's output is not one Nightjar knows, set `gate` too, as [Proof](proof.md) says.

[Configure](configure.md#verifier-test-each-acceptance-criterion) says how to limit what the Verifier costs.

## What the draft shows

The Review section lists each criterion with its spec and its result:

```markdown
- [x] #2 it escapes (src/escape.ts:3) [Verifier, spec `verify/escape.spec.ts`: met]
- [ ] #3 not met: it keeps marks [Verifier, spec `verify/marks.spec.ts`: not met, FAIL verify/marks.spec.ts]
- [ ] #3 unverified: its wording is plain [Verifier, no spec: not verified, prose about wording]
```

- **met**: the spec failed on the old code and passes on the new code. The Feature made the difference.
- **not met**: the spec fails on the new code. The Review then asks for changes. Nightjar gives the spec's output to a [Review round](learn/the-review.md), a Session that fixes what the Review found. The draft still opens.
- **not verified**: no spec could tell. Check this criterion yourself. It is not a failure, and it asks for nothing.

## What it does

The Verifier runs once in a build, after the last Ticket and its Steps and before the Review.

1. A new Session, a single run of the agent, reads the Tickets' acceptance criteria and your repo. It can read and search files, but not change them or run commands. It does not get the diff, the Review or anything from the Sessions that built the code.
2. It writes a spec for each criterion that a test can show.
3. Nightjar runs each spec twice, outside the sandbox: on the code before the Feature, then on the Feature's branch.
4. Nightjar throws the specs away. It never commits or pushes them.

The two runs give the result:

| Before the Feature | On the branch | The criterion is |
| --- | --- | --- |
| red | green | **met** |
| green | green | **not verified** |
| any | red: a test failed | **not met** |
| any | red: the spec did not load | **not verified** |

A spec that is green both times says nothing about the Feature's change. A spec that did not load, such as one with a bad import, ran no test. [`gate.loadFailure`](reference/factory-json.md#gateloadfailure) says how Nightjar tells a spec that did not load from a failed test.

After a Review round changes the code, Nightjar runs the same specs again before the next Review. It starts no new Session for that.

## When a criterion has no spec

The draft gives the reason beside each criterion that is not verified. These are the usual ones:

- **A test can't show it.** The criterion is about wording or design, needs a person's judgement, or needs a running app.
- **The spec has a path Nightjar can't use.** The path must match `files` in one of your `tests` entries. It must be free, too: not used by another spec, or by a test the repo already has.
- **The Verifier itself failed.** Its Session failed, Nightjar could not open a copy of the repo to test in, or the test command could not run. The build goes on.

**To choose the test yourself**, name a test file in backticks in the criterion, such as `` `src/escape.spec.ts` passes ``. Nightjar runs that file as the Ticket has it, in place of a new spec.

## What it costs

The Verifier costs one Session in each build. The draft's cost lines show it as `Verifier`, and it counts as part of the Review's cost.

It runs only when the Review does. It does not run when [`review.enabled`](reference/factory-json.md#reviewenabled) is false, or when the Feature's Workflow has `output: "note"`, which makes no code. A Workflow can't change the Verifier's settings.
