// What a view says of each kind of Logbook decision.
import { describe, expect, it } from 'vitest';
import type { ReviewAxisRun, ReviewPass } from './logbook-reader.js';
import type { Decision, LogbookEntry } from './logbook.js';
import { axisText, decisionText, issuesText, noticedText, reviewOutcome } from './logbook-text.js';
import { PERSON_MARK, SKIPPED_TEXT, type ReviewAxis } from './prompt.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';
import { untilText } from './status-note.js';

const said = (decision: Decision) => {
	const entry: LogbookEntry = { at: '2026-10-30T09:00:00.000Z', feature: '1', ...decision };
	return decisionText(entry, DEFAULT_SIGNAL_NAMES);
};

describe('decisionText', () => {
	it('says each kind in one line, with what it holds folded beneath', () => {
		const cases: [Decision, string, string?][] = [
			[
				{ kind: 'buildStarted', by: 'go', branch: 'factory/1-a', workflow: 'default' },
				'Build started by the Go on factory/1-a, Workflow default'
			],
			[
				{
					kind: 'buildStarted',
					by: 'feedback',
					asked: 'r-1',
					branch: 'factory/1-a',
					workflow: null
				},
				'Build started by a request for changes (r-1) on factory/1-a'
			],
			[{ kind: 'setup', command: 'npm ci', ok: false }, 'Setup `npm ci` failed'],
			[
				{ kind: 'catchUp', end: 'merged', base: 'origin/main' },
				"Catch-up: took in origin/main, which holds the branch's merged pull request"
			],
			[
				{ kind: 'catchUp', end: 'conflicts', base: 'origin/main' },
				"Catch-up clashed: the branch's merged pull request is in origin/main, and what the branch did since conflicts with it"
			],
			[
				{ kind: 'catchUp', end: 'none', base: 'origin/main' },
				"Catch-up: nothing to take in from origin/main for the branch's merged pull request"
			],
			[
				{ kind: 'baseMerge', end: 'merged', base: 'origin/main' },
				'Base merge: took in origin/main, which the branch was behind'
			],
			[
				{ kind: 'baseMerge', end: 'undone', base: 'origin/main' },
				'Base merge undone: merging origin/main would conflict, so the build went on from the branch as it stood'
			],
			[
				{ kind: 'baseMerge', end: 'undone', base: 'origin/main', handedBack: true },
				"Base merge undone: merging origin/main would conflict, and the branch's merged pull request is not taken in, so the Go was handed back"
			],
			[
				{ kind: 'setup', command: 'npm ci', ok: true, again: 'check', checkAfter: 'green' },
				'Setup `npm ci` ran again because the check was red, and the check then passed'
			],
			[
				{ kind: 'setup', command: 'npm ci', ok: true, again: 'check', checkAfter: 'red' },
				'Setup `npm ci` ran again because the check was red, and the check was still red'
			],
			[
				{ kind: 'setup', command: 'npm ci', ok: false, again: 'check' },
				'Setup `npm ci` failed again because the check was red'
			],
			[{ kind: 'ticketStarted' }, 'Ticket started'],
			[
				{ kind: 'ticketStarted', title: 'Retry a failed payment' },
				'Ticket started: Retry a failed payment'
			],
			[
				{ kind: 'stopped', by: 'merged' },
				'Ended with no draft opened and nothing pushed: a person merged its pull request while it ran'
			],
			[
				{ kind: 'stopped', by: 'closed' },
				'Ended with no draft opened and nothing pushed: a person closed the Feature while it ran'
			],
			[{ kind: 'ticketBuilt', commit: 'abc1234' }, 'Ticket built in commit abc1234'],
			[
				{ kind: 'ticketBuilt', commit: 'abc1234', alreadyDone: true },
				'Ticket built in commit abc1234, already done on the branch'
			],
			[
				{
					kind: 'take',
					take: 2,
					of: 3,
					model: 'sonnet',
					outcome: 'green',
					rounds: 1,
					lines: 12,
					branch: 'factory/1-x-take-2-2'
				},
				'Take 2 of 3 on sonnet: green, 1 fix round, 12 changed lines, kept on factory/1-x-take-2-2'
			],
			[
				{
					kind: 'take',
					take: 1,
					of: 2,
					workflow: 'bugfix',
					model: 'opus',
					outcome: 'green',
					rounds: 0,
					lines: 4,
					branch: null
				},
				'Take 1 of 2 on opus (Takes from Workflow bugfix): green, 0 fix rounds, 4 changed lines'
			],
			[
				{
					kind: 'take',
					take: 3,
					of: 3,
					model: null,
					outcome: 'notStarted',
					why: 'the daily limit',
					rounds: 0,
					lines: 0,
					branch: null
				},
				'Take 3 of 3 on the default model: not started: the daily limit'
			],
			[
				{ kind: 'picked', take: 2, rule: 'fixRounds' },
				'Take 2 picked: of the green Takes, it needed the fewest fix rounds'
			],
			[
				{ kind: 'picked', take: 3, rule: 'judge', reason: 'It tests the escape.' },
				'Take 3 picked: the judge picked it: It tests the escape'
			],
			[
				{
					kind: 'picked',
					take: 1,
					rule: 'fixRounds',
					unjudged: 'it failed: it answered in a shape not known'
				},
				'Take 1 picked: of the green Takes, it needed the fewest fix rounds. The judge left the pick to the fixed rule: it failed: it answered in a shape not known'
			],
			[
				{ kind: 'checkRed', report: 'lint: 1 problem', round: 2, rounds: 3 },
				'Check red, so fix round 2 of 3',
				'Gate report: lint: 1 problem'
			],
			[
				{
					kind: 'quickRed',
					command: 'npm run lint',
					report: 'a.ts: 1 problem',
					round: 1,
					rounds: 2
				},
				'Quick check `npm run lint` red, so Quick round 1 of 2',
				'Quick check output: a.ts: 1 problem'
			],
			[
				{ kind: 'flaky', tests: ['src/a.spec.ts > one', 'src/b.spec.ts > two'] },
				"Check red on 2 tests outside the Feature's change, green on its re-run: flaky, so no fix round",
				'Flaky tests: src/a.spec.ts > one\nsrc/b.spec.ts > two'
			],
			[
				{
					kind: 'baseRun',
					base: 'abc1234def',
					outcome: 'red',
					tests: ['src/a.spec.ts > one', 'src/c.spec.ts > three'],
					verdicts: [
						{ test: 'src/a.spec.ts > one', on: 'base' },
						{ test: 'src/b.spec.ts > two', on: 'feature' }
					],
					shared: false
				},
				"Base run on abc1234: 1 test red on the base too, 1 test the Feature's own",
				"Verdicts: src/a.spec.ts > one: red on the base too\nsrc/b.spec.ts > two: the Feature's own, as the base passes it"
			],
			// red on the base too, but in a file the Feature changed
			[
				{
					kind: 'baseRun',
					base: 'abc1234def',
					outcome: 'red',
					tests: ['src/a.spec.ts > one', 'src/b.spec.ts > two'],
					verdicts: [
						{ test: 'src/a.spec.ts > one', on: 'base' },
						{ test: 'src/b.spec.ts > two', on: 'feature' }
					],
					shared: true
				},
				"Base run on abc1234, shared: 2 tests red on the base too, 1 test the Feature's own, 1 of them both",
				"Verdicts: src/a.spec.ts > one: red on the base too\nsrc/b.spec.ts > two: the Feature's own, though red on the base too, as it is in the Feature's change"
			],
			[
				{
					kind: 'baseRun',
					base: 'abc1234def',
					outcome: 'green',
					tests: [],
					verdicts: [{ test: 'src/b.spec.ts > two', on: 'feature' }],
					shared: true
				},
				"Base run on abc1234, shared: green, so 1 test the Feature's own",
				"Verdicts: src/b.spec.ts > two: the Feature's own, as the base passes it"
			],
			[
				{
					kind: 'baseRun',
					base: 'abc1234def',
					outcome: 'none',
					reason: 'setup',
					tests: [],
					verdicts: [],
					shared: false
				},
				'Base run on abc1234 gave no answer: its setup failed, so the fix rounds go on'
			],
			[
				{
					kind: 'baseRun',
					base: 'abc1234def',
					outcome: 'none',
					reason: 'unnamed',
					tests: [],
					verdicts: [],
					shared: true
				},
				'Base run on abc1234, shared, gave no answer: it named no failing test, so the fix rounds go on'
			],
			[
				{
					kind: 'baseRun',
					base: 'abc1234def',
					outcome: 'green',
					tests: [],
					verdicts: [{ test: 'src/b.spec.ts > two', on: 'feature' }],
					shared: false,
					durationMs: 310_000
				},
				"Base run on abc1234, took 5m 10s: green, so 1 test the Feature's own",
				"Verdicts: src/b.spec.ts > two: the Feature's own, as the base passes it"
			],
			[
				{
					kind: 'baseRun',
					base: 'abc1234def',
					outcome: 'none',
					reason: 'setup',
					tests: [],
					verdicts: [],
					shared: false,
					durationMs: 12_000
				},
				'Base run on abc1234, took 0m 12s, gave no answer: its setup failed, so the fix rounds go on'
			],
			[
				{ kind: 'check', run: 'work', end: 'green', durationMs: 401_000 },
				'Check: green, took 6m 41s'
			],
			[
				{ kind: 'check', run: 'afterSetup', end: 'red', durationMs: 95_000 },
				'Check after setup ran again: red, took 1m 35s'
			],
			[
				{ kind: 'check', run: 'flakeRerun', end: 'green', durationMs: 60_000 },
				'Flake re-run: green, took 1m 00s'
			],
			[
				{ kind: 'check', run: 'work', end: 'broken', durationMs: 2000 },
				'Check: could not run, took 0m 02s'
			],
			[
				{ kind: 'check', run: 'work', end: 'green', durationMs: 401_000, waitedMs: 780_000 },
				'Check: green, took 6m 41s, after waiting 13m 00s for a Turn'
			],
			[
				{ kind: 'check', run: 'work', end: 'green', durationMs: 401_000, waitedMs: 0 },
				'Check: green, took 6m 41s'
			],
			[
				{
					kind: 'check',
					run: 'work',
					end: 'green',
					skipped: 'no file changed since it last passed'
				},
				'Check: skipped, as no file changed since it last passed'
			],
			[
				{
					kind: 'proof',
					base: 'abc1234def',
					proven: 1,
					notProven: 1,
					notRun: 1,
					files: [
						{ file: 'src/marks.spec.ts', verdict: 'proven' },
						{ file: 'e2e/marks.e2e.ts', verdict: 'not proven', reason: 'the base has it' },
						{ file: 'src/escape.spec.ts', verdict: 'not run', reason: 'it did not load' }
					]
				},
				'Proof run on abc1234: 1 proven, 1 not proven, 1 not run',
				'Test files: src/marks.spec.ts: proven\ne2e/marks.e2e.ts: not proven: the base has it\nsrc/escape.spec.ts: not run: it did not load'
			],
			[
				{
					kind: 'proof',
					base: 'abc1234def',
					proven: 0,
					notProven: 0,
					notRun: 0,
					files: []
				},
				'Proof run on abc1234: 0 proven, 0 not proven, 0 not run'
			],
			[
				{
					kind: 'proof',
					round: 2,
					base: 'abc1234def',
					proven: 0,
					notProven: 0,
					notRun: 0,
					files: []
				},
				'Proof run of Review round 2 on abc1234: 0 proven, 0 not proven, 0 not run'
			],
			[
				{ kind: 'fixStopped', cause: 'money cap', rounds: 1, limit: 3, spent: 14, cap: 15 },
				'The money cap ($14.00 of $15.00) was reached after 1 of 3 fix rounds'
			],
			[
				{ kind: 'fixStopped', cause: 'round count', rounds: 3, limit: 3, spent: 6, cap: 15 },
				'Nightjar ran all 3 fix rounds'
			],
			[
				{ kind: 'fixStopped', cause: 'same failure', rounds: 2, limit: 3, spent: 6, cap: 15 },
				'A fix round left the same failure as before, so Nightjar stopped after 2 of 3 fix rounds'
			],
			[
				{ kind: 'thrownAway', branch: 'factory/1-a-attempt-1', why: 'still red' },
				'Thrown away onto factory/1-a-attempt-1: still red'
			],
			[
				{ kind: 'thrownAway', branch: null, why: 'no change' },
				'Thrown away, leaving nothing: no change'
			],
			[
				{ kind: 'sessionResumed' },
				'Session resumed after the usage limit reset, its work as the Pause left it'
			],
			[
				{ kind: 'loginMoved', from: 'work', to: 'home', why: 'signedOut' },
				'Moved from the login work to the login home: the login work is signed out'
			],
			[
				{ kind: 'loginMoved', from: 'work', to: 'home', why: 'reserve', window: 'weekly' },
				'Moved from the login work to the login home: the login work is paused on your Usage reserve of the weekly window'
			],
			[
				{
					kind: 'stepVerdict',
					workflow: 'default',
					step: 'docs',
					verdict: 'unmet',
					rounds: 2,
					left: ['README']
				},
				'Step docs of Workflow default: ran every round with its condition unmet after 2 rounds',
				'Left: README'
			],
			[
				{
					kind: 'stepRound',
					workflow: 'default',
					step: 'docs',
					round: 1,
					rounds: 3,
					holds: false,
					left: ['README']
				},
				'Step docs of Workflow default: round 1 of 3, 1 left',
				'Left: README'
			],
			[
				{
					kind: 'review',
					verdict: 'changes',
					summary: 'Needs work.',
					issues: [
						{ file: 'a.ts', line: 1, problem: 'p' },
						{ file: 'b.ts', problem: 'q' }
					]
				},
				'Review asked for changes: Needs work.',
				'2 issues: a.ts:1 p\nb.ts q'
			],
			[
				{
					kind: 'review',
					verdict: 'changes',
					summary: 'A call to make.',
					issues: [
						{ file: 'a.ts', line: 1, problem: 'p', fix: 'agent' },
						{ file: 'b.ts', problem: 'q', fix: 'person' }
					]
				},
				'Review asked for changes: A call to make.',
				"2 issues: a.ts:1 p\nb.ts q (a person's to settle)"
			],
			[{ kind: 'review', verdict: null, summary: null, issues: [] }, 'Review did not finish'],
			// an entry of one axis, which the views draw as part of one Review, says its axis on its own
			[
				{
					kind: 'review',
					axis: 'standards',
					verdict: 'changes',
					summary: 'Two jobs.',
					issues: [{ file: 'a.ts', problem: 'p', fix: 'agent', axis: 'standards' }]
				},
				'Review Standards axis asked for changes: Two jobs.',
				'1 issue: a.ts p'
			],
			[
				{ kind: 'review', axis: 'spec', verdict: 'approve', summary: 'Fine.', issues: [] },
				'Review Spec axis approved: Fine.'
			],
			[{ kind: 'reviewSkipped', axis: 'standards' }, `Review Standards axis ${SKIPPED_TEXT}`],
			[
				{
					kind: 'reviewRound',
					round: 1,
					end: 'fixed',
					declined: [
						{ file: 'a.ts', line: 1, problem: 'p', axis: 'standards', reason: 'It is right.' },
						{ file: 'b.ts', problem: 'q', reason: 'It would do harm.' }
					]
				},
				'Review round 1 fixed; 2 issues declined',
				'2 declined: a.ts:1 p\n  Reason: It is right.\nb.ts q\n  Reason: It would do harm.'
			],
			[{ kind: 'reviewRound', round: 2, end: 'fixed', declined: [] }, 'Review round 2 fixed'],
			[
				{
					kind: 'reviewRound',
					round: 1,
					end: 'thrownAway',
					why: 'it reports itself blocked: no',
					declined: []
				},
				'Review round 1 thrown away: it reports itself blocked: no'
			],
			[{ kind: 'capture', taken: 3, notTaken: 1 }, 'Capture took 3 screenshots, 1 not taken'],
			[
				{
					kind: 'capture',
					taken: 0,
					notTaken: 0,
					skipped: true,
					why: 'no file the Feature changes matches capture.changed (src/ui/**)'
				},
				'Capture skipped: no file the Feature changes matches capture.changed (src/ui/**)'
			],
			[{ kind: 'signal', signal: 'go', on: false }, 'Signal `factory-go` taken off'],
			[
				{ kind: 'markFailed', why: 'Forbidden' },
				'The Tracker refused the Nightjar mark: Forbidden'
			],
			[
				{ kind: 'markFailed', why: 'Forbidden', on: 'pull' },
				'The Code host refused the Nightjar mark on the draft pull request: Forbidden'
			],
			[
				{ kind: 'reviewRequestFailed', reviewer: 'ann', when: 'opened', why: 'Forbidden' },
				'The Code host refused to ask ann for a review when the pull request was opened: Forbidden'
			],
			[
				{ kind: 'reviewRequestFailed', reviewer: 'ann', when: 'published', why: 'Forbidden' },
				'The Code host refused to ask ann for a review when the pull request was published: Forbidden'
			],
			[
				{ kind: 'mirrorFailed', standing: 'pull', why: 'Not Found' },
				'The Tracker refused to write Pull request to its status: Not Found'
			],
			[
				{
					kind: 'stranded',
					started: '2026-12-03T14:14:00.000Z',
					why: 'stopped by a person during the Feedback round',
					pushed: false
				},
				`Stranded: the run that took this Feature at ${untilText('2026-12-03T14:14:00.000Z')} ended without an outcome: stopped by a person during the Feedback round. Handed back with \`needs-info\`; nothing was pushed`
			],
			[
				{
					kind: 'tripwire',
					file: 'package.json',
					content: 'a1b2c3d',
					tripped: 'path',
					guard: 'check'
				},
				'Tripwire shown: package.json changed, a file the check reads'
			],
			[
				{
					kind: 'tripwire',
					file: '.github/workflows/ci.yml',
					content: null,
					tripped: 'path',
					guard: 'workflow'
				},
				'Tripwire shown: .github/workflows/ci.yml changed, a CI workflow'
			],
			// an entry logged with no guard says it was not recorded, not a guess
			[
				{ kind: 'tripwire', file: 'package.json', content: 'a1b2c3d', tripped: 'path' },
				'Tripwire shown: package.json changed, why it is guarded was not recorded'
			],
			[
				{
					kind: 'tripwire',
					file: 'src/a.spec.ts',
					content: 'e4f5a6b',
					tripped: 'pattern',
					line: 12,
					pattern: '.skip('
				},
				'Tripwire shown: src/a.spec.ts:12 adds .skip('
			],
			[
				{ kind: 'tripwire', file: 'src/a.ts', content: 'e4f5a6b', tripped: 'pattern' },
				'Tripwire shown: src/a.ts (line not recorded) adds a pattern that was not recorded'
			],
			// a person's call on a Tripwire from the Feature page, and the undo the next build landed
			[
				{ kind: 'tripwireCall', file: 'package.json', content: 'a1b2c3d', call: 'keep', by: 'ann' },
				'ann kept the change to package.json: its Tripwire is lifted while the file stays as it is'
			],
			[
				{ kind: 'tripwireCall', file: 'package.json', content: 'a1b2c3d', call: 'undo', by: 'ann' },
				'ann asked to undo the change to package.json: the next build reverts it to its base'
			],
			[
				{ kind: 'takenOver', by: 'ann' },
				'ann took it over: the Go is off, and it waits on them with `ready-for-human`'
			],
			[
				{ kind: 'tripwireUndone', file: 'package.json', commit: 'c0ffee5' },
				'Reverted package.json to its base, as asked, in c0ffee5'
			],
			[
				{ kind: 'tripwireUndone', file: 'package.json' },
				'Undo of package.json asked for: it already stood as its base'
			],
			// a Go given while steps were open: the Signal by the repo's own name for it, then each open step
			[
				{ kind: 'goRefused', steps: ['Pick a Choice', 'Keep or undo `package.json`'] },
				'Go handed back with `ready-for-human`, and no build started: still open: Pick a Choice, Keep or undo `package.json`'
			],
			[
				{ kind: 'pullOpened', url: 'https://example.test/pull/1', created: false },
				'Draft pull request updated: https://example.test/pull/1'
			],
			[{ kind: 'paused', why: 'the day is over' }, 'Paused: the day is over'],
			[
				{ kind: 'paused', why: "GitHub's rate limit", until: '2026-10-30T09:45:00.000Z' },
				`Paused until ${untilText('2026-10-30T09:45:00.000Z')}: GitHub's rate limit`
			],
			[
				{
					kind: 'feedbackRound',
					end: 'answered',
					commit: 'def5678',
					answered: ['c-1'],
					left: [{ id: 'c-2', why: 'out of scope' }]
				},
				'Feedback round answered in commit def5678: 1 answered, 1 left',
				'Feedback: answered c-1\nleft c-2: out of scope'
			],
			[
				{
					kind: 'feedbackRound',
					end: 'answered',
					commit: 'def5678',
					answered: ['c-1'],
					noChange: ['c-1'],
					left: []
				},
				'Feedback round answered in commit def5678: 1 answered, 0 left, no change needed',
				'Feedback: answered c-1, no change needed'
			],
			[
				{
					kind: 'pullFix',
					round: 1,
					rounds: 2,
					failing: [{ check: 'ci', job: 'test', step: 'npm test' }],
					end: 'gaveUp',
					why: 'over budget'
				},
				'Pull-check fix round 1 of 2 gave up: over budget',
				'1 failing Pull check: ci / test / npm test'
			],
			[
				{
					kind: 'pullFix',
					round: 1,
					rounds: 2,
					failing: [{ check: 'ci', job: 'test', step: 'npm test' }],
					end: 'diverged',
					why: 'a person pushed to the branch first; the fix is kept on nightjar/1-push-1'
				},
				'Pull-check fix round 1 of 2 set its fix aside: a person pushed to the branch first; the fix is kept on nightjar/1-push-1',
				'1 failing Pull check: ci / test / npm test'
			],
			[
				{
					kind: 'pullFix',
					round: 1,
					rounds: 2,
					failing: [{ check: 'ci', job: 'test', step: 'npm test' }],
					end: 'faulted',
					why: 'auth failed; the work is kept on nightjar/1-push-1'
				},
				'Pull-check fix round 1 of 2 could not push: auth failed; the work is kept on nightjar/1-push-1',
				'1 failing Pull check: ci / test / npm test'
			],
			[
				{
					kind: 'conflictFix',
					round: 1,
					rounds: 2,
					conflicting: ['src/a.ts', 'src/b.ts'],
					end: 'pushed'
				},
				'Conflict fix 1 of 2 pushed its merge',
				'2 conflicting files: src/a.ts\nsrc/b.ts'
			],
			[
				{
					kind: 'conflictFix',
					round: 2,
					rounds: 2,
					conflicting: [],
					end: 'gaveUp',
					why: '`make check` still fails after the fix rounds'
				},
				'Conflict fix 2 of 2 gave up: `make check` still fails after the fix rounds'
			],
			[
				{ kind: 'madeBySource', source: 'sentry', key: 'ISSUE-1' },
				'Made by the Source sentry for ISSUE-1'
			],
			[
				{ kind: 'happenedAgain', source: 'sentry', times: 3 },
				'The Source sentry said it happened again (3 times)'
			],
			[
				{ kind: 'resolved', source: 'cluster' },
				'The Source cluster said its alert group resolved, as a poll no longer found it firing'
			],
			[
				{ kind: 'standingGo', source: 'sentry', owner: 'someone' },
				'The Source sentry gave the standing Go and assigned it to someone'
			],
			[
				{ kind: 'goMoved', from: '41', by: 'cat' },
				'Moved the Go cat gave Ticket #41 to this Feature, which a run builds'
			],
			[
				{ kind: 'goMoved', from: '41', by: 'cat', already: true },
				'Took the Go cat gave Ticket #41 off it: this Feature already carried the Go'
			],
			[
				{ kind: 'handed', to: 'human', why: 'needs a login' },
				'Handed back with `ready-for-human`: needs a login'
			],
			[
				{
					kind: 'handed',
					to: 'needsInfo',
					why: 'its Review still asks for changes',
					open: [
						{ axis: 'spec', text: 'It escapes twice.', path: 'src/a.ts', line: 3, fix: 'agent' },
						{ text: 'Name it.', fix: 'person' }
					]
				},
				'Handed back with `needs-info`: its Review still asks for changes. 2 Open issues: Spec: It escapes twice. (src/a.ts:3); Name it.'
			],
			[
				{
					kind: 'fault',
					place: 'in the Review',
					why: 'the disk is full',
					passing: false,
					stack: 'Error: the disk is full\n    at run (x.js:1:1)'
				},
				'Stopped on a fault in the Review: the disk is full',
				'Stack trace: Error: the disk is full\n    at run (x.js:1:1)'
			],
			[
				{
					kind: 'fault',
					place: 'while setting up the Feature',
					why: 'read ECONNRESET',
					passing: true
				},
				'Stopped on a fault while setting up the Feature: read ECONNRESET (a passing fault)'
			]
		];
		// each try of a Retry is a line of the Logbook, with its fault and the time of the next
		const retry = said({
			kind: 'retry',
			why: 'read ECONNRESET',
			attempt: 2,
			of: 3,
			until: '2026-10-30T09:15:00.000Z'
		}).line;
		expect(retry).toMatch(
			/^Passing fault on try 2 of 3: the Go is back on, and the run tries it again at .*: read ECONNRESET$/
		);
		for (const [decision, line, more] of cases) {
			const text = said(decision);
			expect(text.line).toBe(line);
			const folded = text.more === undefined ? undefined : `${text.more.label}: ${text.more.text}`;
			expect(folded).toBe(more);
		}
	});
});

describe('decisionText of a hand-back with Open issues', () => {
	it('starts the Open issues after one full stop, whether or not the reason ends in its own', () => {
		for (const why of ['The Review still asks for changes', 'The Review still asks for changes.']) {
			const entry: LogbookEntry = {
				at: '2026-12-24T08:00:00.000Z',
				feature: '7',
				kind: 'handed',
				to: 'human',
				why,
				open: [{ text: 'Name the limit', fix: 'person' }]
			};
			expect(decisionText(entry, DEFAULT_SIGNAL_NAMES).line).toContain(
				'The Review still asks for changes. 1 Open issue: Name the limit'
			);
		}
	});
});

describe('decisionText of a write the run owes', () => {
	it('says the Tracker refused it and the run owes it, then that the run made it', () => {
		expect(said({ kind: 'owed', what: 'signal', why: 'the Tracker is down' }).line).toBe(
			'The Tracker refused the Signal write, so the run owes it: the Tracker is down'
		);
		expect(said({ kind: 'owed', what: 'working', why: 'a 502' }).line).toBe(
			'The Tracker refused the removal of the working Signal, so the run owes it: a 502'
		);
		expect(said({ kind: 'paid', what: 'comment' }).line).toBe('The run made the comment it owed');
	});
});

describe('the lines of a Review’s issues', () => {
	it('mark a person’s issue as theirs to settle, but no Advisory one', () => {
		const issues = [{ file: 'a.ts', line: 3, problem: 'Which size?', fix: 'person' as const }];
		expect(issuesText(issues)).toBe(`a.ts:3 Which size? ${PERSON_MARK}`);
		expect(noticedText(issues)).toBe('a.ts:3 Which size?');
	});
});

describe('the outcome of a Review of axes', () => {
	const logged = (axis: ReviewAxis, outcome: string) => ({
		id: `${axis}-session`,
		at: '2026-10-30T09:00:00.000Z',
		kind: 'review' as const,
		ticket: null,
		outcome,
		costUsd: 1,
		transcript: '/dev/null',
		axis
	});
	const entry = (
		axis: ReviewAxis,
		verdict: 'approve' | 'changes' | null,
		problems = 0
	): NonNullable<ReviewAxisRun['entry']> => ({
		at: '2026-10-30T09:00:00.000Z',
		feature: '1',
		kind: 'review',
		axis,
		verdict,
		summary: null,
		issues: Array.from({ length: problems }, () => ({
			file: 'a.ts',
			problem: 'p',
			fix: 'agent' as const
		}))
	});
	const run = (axis: ReviewAxis, over: Partial<ReviewAxisRun> = {}): ReviewAxisRun => ({
		axis,
		sessions: [logged(axis, 'approve')],
		skipped: false,
		...over
	});
	const pass = (...axes: ReviewAxisRun[]): ReviewPass => ({ at: '', axes });

	it('says each axis in a few words: its issues, approved, skipped, or did not finish', () => {
		expect(axisText(run('standards', { entry: entry('standards', 'changes', 2) }))).toBe(
			'Standards: 2 issues'
		);
		expect(axisText(run('standards', { entry: entry('standards', 'changes', 1) }))).toBe(
			'Standards: 1 issue'
		);
		expect(axisText(run('spec', { entry: entry('spec', 'approve') }))).toBe('Spec: approved');
		expect(axisText(run('standards', { sessions: [], skipped: true }))).toBe('Standards: skipped');
		expect(axisText(run('spec', { entry: entry('spec', null) }))).toBe('Spec: did not finish');
	});

	it("reads an axis with no verdict logged from its last Session's line: a pause, or an outcome it knows", () => {
		const outcome = (o: string) => axisText(run('spec', { sessions: [logged('spec', o)] }));
		expect(outcome('paused: the day is over')).toBe('Spec: paused');
		expect(outcome('approve')).toBe('Spec: approved');
		expect(outcome('changes')).toBe('Spec: asked for changes');
		expect(outcome('failed: it broke')).toBe('Spec: did not finish');
	});

	it('approves only when every axis that ran approved: a skipped axis holds nothing back, an unfinished one does', () => {
		const approved = (axis: ReviewAxis) => run(axis, { entry: entry(axis, 'approve') });
		const skipped = run('standards', { sessions: [], skipped: true });
		const unfinished = run('standards', { entry: entry('standards', null) });
		const found = run('standards', { entry: entry('standards', 'changes', 1) });
		expect(reviewOutcome(pass(approved('standards'), approved('spec')))).toBe('approved');
		expect(reviewOutcome(pass(skipped, approved('spec')))).toBe('approved');
		expect(reviewOutcome(pass(found, approved('spec')))).toBe('changes');
		expect(reviewOutcome(pass(unfinished, approved('spec')))).toBe('changes');
		expect(reviewOutcome(pass(unfinished, run('spec', { entry: entry('spec', null) })))).toBe(
			'unfinished'
		);
		expect(
			reviewOutcome(
				pass(approved('standards'), run('spec', { sessions: [logged('spec', 'paused: x')] }))
			)
		).toBe('paused');
	});
});
