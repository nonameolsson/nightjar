# Verifier: each acceptance criterion tested by a spec

Have a Session that never saw the build write a spec for each acceptance criterion, and Nightjar run it. It is off until `factory.json` has `verifier` with `enabled: true`, and `tests`.

The Review's Spec axis reads the diff and says whether each criterion is met, but it runs nothing. With the **Verifier**, each criterion also gets a check Nightjar runs itself, so the draft shows whether it held when run, not only whether a reader thought so.

```json
"tests": [{ "files": ["src/**/*.spec.ts"], "run": "npx vitest run {files}" }],
"verifier": { "enabled": true }
```

## What it does

Before the Review, after the last Ticket and its Steps, one new Session reads the Tickets' acceptance criteria and the repo, and answers a spec for each criterion a test can show. It has Read, Glob and Grep only, in the sandbox, and writes no file: it answers each spec's path and text. It is given the Tickets and your `tests` entries, and none of the diff, the Review or the Sessions that built the code. Its caps, model and effort are in [Configure](configure.md#verifier-test-each-acceptance-criterion). A Workflow cannot change any of this.

Nightjar then runs each spec itself, outside the sandbox, as it runs your check, in the base worktree the [Proof run](proof.md) uses:

- on the base commit the branch holds, and
- on the branch as it stands.

Each spec's path must match one of your `tests` entries' `files`, and that entry's `run` runs it, with `{files}` replaced by the spec's path. Its output is read with your `gate`, as a red check's is. A runner whose output the default pattern does not read needs a `gate`, as [Proof](proof.md) says.

| On the base | On the branch                | The criterion is |
| ----------- | ---------------------------- | ---------------- |
| red         | green                        | **met**          |
| green       | green                        | **not verified** |
| any         | red: a test failed           | **not met**      |
| any         | red: the spec did not load   | **not verified** |

- A spec green on both sides shows nothing of the Feature's change, so it proves nothing: not verified.
- A spec that fails to load on the branch, such as one with a bad import, ran no test, so it shows nothing either: not verified. [`gate.loadFailure`](reference/factory-json.md#gateloadfailure) tells a file that did not load from a failed test, as for [Proof](proof.md).
- A criterion that can't be a spec is **not verified**, and that is no failure. That is prose about wording or design, a judgement, a check that needs a running app, or a criterion the Session wrote no usable spec for (its path matched no `tests` entry, another spec took it, or the repo already holds a test at that path, which the spec would replace). The Session says why, and the draft shows the reason.
- A criterion that names a test file in backticks, such as `` `src/escape.spec.ts` passes ``, uses that file as the Ticket has it, in place of a spec.
- Without `tests`, nothing can run a spec: every criterion is not verified, and no Session starts.

The specs are thrown away after the run. They are never committed and never pushed, and the base worktree is put back as its commit has it.

## What the draft shows

The Review section lists each criterion with its spec and its result beside it:

```markdown
- [x] #2 it escapes (src/escape.ts:3) [Verifier, spec `verify/escape.spec.ts`: met]
- [ ] #3 not met: it keeps marks [Verifier, spec `verify/marks.spec.ts`: not met, FAIL verify/marks.spec.ts]
- [ ] #3 unverified: its wording is plain [Verifier, no spec: not verified, prose about wording]
```

A **not met** result turns the criterion not met, so the Review's verdict stays at changes, and it becomes an issue a Review round is given, with what the spec reported, since the spec is gone. The draft opens as it does for any Review that asks for changes. After a round changed the code, the same specs run again before the next Review, without another Session.

A not verified result asks for nothing. The Verifier never stops a build: a Session that fails, a worktree that does not open or a command that cannot run leaves the criteria not verified, with the reason on the draft.

It costs a Session, once per build, shown as `Verifier` in the draft's cost lines and counted with the Review's cost by stage. The ledger records it as step `verify`. It runs only where the Review does: with [`review.enabled`](reference/factory-json.md#reviewenabled) false there is none, and a Feature whose Workflow has `output: "note"` has no code to verify.

Out of scope: a check that needs a running app.
