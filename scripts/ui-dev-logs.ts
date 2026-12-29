// The raw logs the `ui:dev` scenarios show, as long and as noisy as the real ones, so the page's log box is looked at with what it holds in use.

// A gate report as src/gate.ts writes one: Nightjar's own headings over what Vitest printed
export const MOCK_GATE_REPORT = `Red: typecheck, unit

Failing tests (2):
- src/views/list.spec.ts > ViewList > sorts the saved views by name
- src/views/share.spec.ts > ShareLink > keeps the owner

Errors of the failing tests:

 FAIL  src/views/list.spec.ts > ViewList > sorts the saved views by name
AssertionError: expected [ 'Beta', 'Alpha' ] to deeply equal [ 'Alpha', 'Beta' ]
 ❯ src/views/list.spec.ts:41:23
    at runTest (node_modules/vitest/dist/runners.js:915:11)
    at runSuite (node_modules/vitest/dist/runners.js:1061:15)

 FAIL  src/views/share.spec.ts > ShareLink > keeps the owner
TypeError: Cannot read properties of undefined (reading 'owner')
 ❯ src/models.ts:30:5
    at shareLink (src/views/share.ts:18:21)
    at runTest (node_modules/vitest/dist/runners.js:915:11)

The output:
> app@1.4.0 check
> tsc --noEmit && vitest run

src/models.ts(30,5): error TS18048: 'view.owner' is possibly 'undefined'.
 ✓ src/views/filter.spec.ts (12 tests) 38ms
 ✓ src/views/columns.spec.ts (9 tests) 21ms
 ❯ src/views/list.spec.ts (6 tests | 1 failed) 44ms
 ❯ src/views/share.spec.ts (4 tests | 1 failed) 19ms

 Test Files  2 failed | 2 passed (4)
      Tests  2 failed | 29 passed (31)
   Duration  1.92s`;

// Why a build stopped, as git records it when a pre-commit hook refuses the commit
export const MOCK_HOOK_REASON = `git commit failed: husky - pre-commit script failed (code 1)
> app@1.4.0 precommit
> lint-staged

✔ Backed up original state in git stash (4f1c2ab)
⚠ Running tasks for staged files...
✔ prettier --check
✖ eslint --max-warnings 0:

/work/app/src/webhooks/log.ts
  12:7   error    'retryAfter' is assigned a value but never used  @typescript-eslint/no-unused-vars
  48:19  warning  Unexpected console statement                      no-console

✖ 2 problems (1 error, 1 warning)
husky - pre-commit script failed (code 1)`;
