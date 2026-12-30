// The contract of the Logbook, run over both adapters: the files under .factory/logbook/ and memory.
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stepsOf } from './cause.js';
import { memoryLogbook } from './fakes/logbook.js';
import { placeText, type FaultPlace } from './fault.js';
import {
	everyLogbook,
	fileLogbook,
	logbookPath,
	noteFor,
	type Logbook,
	type LogbookEntry
} from './logbook.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-logbook-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const at = (minute: number) => new Date(2026, 9, 30, 9, minute).toISOString();

const started: LogbookEntry = {
	at: at(0),
	feature: '1',
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/1-one-escape',
	workflow: null
};
const red: LogbookEntry = {
	at: at(5),
	feature: '1',
	kind: 'checkRed',
	report: 'lint: 1 problem',
	round: 1,
	rounds: 3,
	ticket: '2',
	session: 'session-1'
};

const adapters: [string, () => Logbook][] = [
	['file', () => fileLogbook(join(dir, 'app'))],
	['in-memory', () => memoryLogbook()]
];

describe.each(adapters)('the %s Logbook', (_name, make) => {
	it('has no Logbook for a Feature nothing was written for', () => {
		expect(make().read('1')).toBeNull();
	});

	it('gives back what was written for a Feature, oldest first', () => {
		const logbook = make();
		logbook.write(started);
		logbook.write(red);
		expect(logbook.read('1')).toEqual([started, red]);
	});

	it('gives back the cause that ended the fix rounds as written', () => {
		const logbook = make();
		const stopped: LogbookEntry = {
			at: at(6),
			feature: '1',
			kind: 'fixStopped',
			cause: 'money cap',
			rounds: 1,
			limit: 3,
			spent: 14,
			cap: 15,
			ticket: '2',
			session: 'session-1'
		};
		logbook.write(stopped);
		expect(logbook.read('1')).toEqual([stopped]);
	});

	it('gives back a setup that ran again for a red check, with whether the check then passed', () => {
		const logbook = make();
		const again: LogbookEntry = {
			at: at(6),
			feature: '1',
			kind: 'setup',
			command: 'npm ci',
			ok: true,
			again: 'check',
			checkAfter: 'green',
			ticket: '2',
			session: 'session-1'
		};
		logbook.write(again);
		expect(logbook.read('1')).toEqual([again]);
	});

	it('gives back a check with how it ended and its length, or why it was skipped, and a Base run with a length or, as one from before had, none', () => {
		const logbook = make();
		const place = { at: at(6), feature: '1', ticket: '2', session: 'session-1' };
		const check: LogbookEntry = {
			...place,
			kind: 'check',
			run: 'flakeRerun',
			end: 'broken',
			durationMs: 401_000
		};
		const before: LogbookEntry = {
			...place,
			kind: 'baseRun',
			base: 'abc1234',
			outcome: 'green',
			tests: [],
			verdicts: [],
			shared: false
		};
		const timed: LogbookEntry = { ...before, durationMs: 310_000 };
		// `check` lacks `waitedMs`, as an entry from before the wait was recorded does
		const waited: LogbookEntry = { ...check, waitedMs: 420_000 };
		const skipped: LogbookEntry = {
			...place,
			kind: 'check',
			run: 'work',
			end: 'green',
			skipped: 'no file changed since it last passed'
		};
		for (const entry of [check, before, timed, waited, skipped]) logbook.write(entry);
		expect(logbook.read('1')).toEqual([check, before, timed, waited, skipped]);
	});

	it('gives back an owed write with the Status note it would make, and the paid entry that clears it', () => {
		const logbook = make();
		const note = noteFor(logbook, '1', () => new Date(2026, 9, 30, 9, 3));
		note({
			kind: 'owed',
			what: 'note',
			why: 'the Tracker is down',
			note: {
				state: 'waiting',
				sentence: 'Nightjar needs you.',
				tickets: [{ id: '2', title: 'Share it', state: 'waiting', why: 'needs info' }],
				pull: { url: 'https://example.test/pull/1' },
				next: ['Answer here.'],
				session: 'session-1'
			}
		});
		note({ kind: 'paid', what: 'note' });
		expect(logbook.read('1')).toMatchObject([
			{
				kind: 'owed',
				what: 'note',
				note: { tickets: [{ id: '2', state: 'waiting' }], next: ['Answer here.'] }
			},
			{ kind: 'paid', what: 'note' }
		]);
	});

	it('gives back the steps an owed Status note lists', () => {
		const logbook = make();
		const note = noteFor(logbook, '1', () => new Date(2026, 9, 30, 9, 3));
		const steps = [
			{
				cause: 'tripwire' as const,
				title: 'Keep or undo `package.json`',
				why: 'The branch changes a guarded file that no Ticket named.',
				act: 'http://127.0.0.1:4545/features/1',
				read: [{ text: 'Read it on the pull request', url: 'https://example.test/pull/1' }],
				done: true as const
			}
		];
		note({
			kind: 'owed',
			what: 'note',
			why: 'the Tracker is down',
			note: {
				state: 'waiting',
				sentence: 'Nightjar needs you.',
				tickets: [],
				pull: null,
				next: null,
				session: null,
				steps
			}
		});
		expect(logbook.read('1')).toMatchObject([{ kind: 'owed', what: 'note', note: { steps } }]);
	});

	it('gives back the Ticket contract faults an owed Status note lists', () => {
		const logbook = make();
		const note = noteFor(logbook, '1', () => new Date(2026, 9, 30, 9, 3));
		const faults = ['It has no "Acceptance criteria" heading with a checklist under it.'];
		note({
			kind: 'owed',
			what: 'note',
			why: 'the Tracker is down',
			note: {
				state: 'waiting',
				sentence: 'Nightjar built nothing for this Feature.',
				tickets: [],
				pull: null,
				next: ["Edit the issue's body."],
				session: null,
				cause: 'contract',
				faults
			}
		});
		expect(logbook.read('1')).toMatchObject([
			{ kind: 'owed', what: 'note', note: { cause: 'contract', faults } }
		]);
	});

	it('gives back the commit an owed Status note names', () => {
		const logbook = make();
		const note = noteFor(logbook, '1', () => new Date(2026, 9, 30, 9, 3));
		note({
			kind: 'owed',
			what: 'note',
			why: 'the Tracker is down',
			note: {
				state: 'pull',
				sentence: 'Nightjar built 2 of 2 Tickets into a draft pull request.',
				tickets: [],
				pull: null,
				next: null,
				session: null,
				commit: 'd7c8d4c9f0a1'
			}
		});
		expect(logbook.read('1')).toMatchObject([
			{ kind: 'owed', what: 'note', note: { commit: 'd7c8d4c9f0a1' } }
		]);
	});

	it('lists the Features that have a Logbook', () => {
		const logbook = make();
		logbook.write(started);
		logbook.write({ ...started, feature: 'PROJ-7' });
		expect(logbook.features?.()).toEqual(['1', 'PROJ-7']);
	});

	it('keeps each Feature to its own Logbook', () => {
		const logbook = make();
		const other: LogbookEntry = { ...started, feature: 'PROJ-7', branch: 'factory/PROJ-7-other' };
		logbook.write(started);
		logbook.write(other);
		expect(logbook.read('1')).toEqual([started]);
		expect(logbook.read('PROJ-7')).toEqual([other]);
		expect(logbook.read('2')).toBeNull();
	});

	it('gives back the entries of the Feedback round, the Pull-check fix and intake as written', () => {
		const logbook = make();
		const note = noteFor(logbook, '1', () => new Date(2026, 9, 30, 9, 3));
		note({
			kind: 'madeBySource',
			source: 'alerts',
			key: 'k-1'
		});
		note({ kind: 'standingGo', source: 'alerts', owner: 'bob' });
		note({ kind: 'happenedAgain', source: 'alerts', times: 2 });
		note({ kind: 'resolved', source: 'alerts' });
		note({ kind: 'goMoved', from: '41', by: 'cat', already: true });
		note({
			kind: 'feedbackRound',
			end: 'answered',
			commit: 'c0ffee3',
			answered: ['comment:1'],
			left: [{ id: 'review:2', why: 'A decision for a person.' }],
			session: 'session-4'
		});
		note({
			kind: 'pullFix',
			round: 1,
			rounds: 2,
			failing: [{ check: 'CI / test', job: 'test', step: 'Run npm test' }],
			end: 'gaveUp',
			why: 'it reached its cap of $5.00',
			session: 'session-2'
		});
		const entries = logbook.read('1');
		expect(entries?.map((e) => e.kind)).toEqual([
			'madeBySource',
			'standingGo',
			'happenedAgain',
			'resolved',
			'goMoved',
			'feedbackRound',
			'pullFix'
		]);
		expect(entries?.[4]).toMatchObject({ kind: 'goMoved', from: '41', by: 'cat', already: true });
		expect(entries?.[5]).toMatchObject({ left: [{ id: 'review:2' }], session: 'session-4' });
	});

	it('gives back the round of a Step that goes round, and the limits its build named, as written', () => {
		const logbook = make();
		const note = noteFor(logbook, '1', () => new Date(2026, 9, 30, 9, 3));
		note({
			kind: 'buildStarted',
			by: 'go',
			branch: 'nightjar/1',
			workflow: 'w',
			steps: [
				{ name: 'polish', point: 'afterAllTickets', rounds: 3 },
				{ name: 'lint', point: 'afterEachTicket' }
			]
		});
		note({
			kind: 'stepRound',
			workflow: 'w',
			step: 'polish',
			round: 1,
			rounds: 3,
			holds: false,
			left: ['a.ts: unused import']
		});
		const entries = logbook.read('1');
		expect(entries?.[0]).toMatchObject({
			steps: [{ name: 'polish', rounds: 3 }, { name: 'lint' }]
		});
		expect(entries?.[1]).toMatchObject({
			kind: 'stepRound',
			round: 1,
			rounds: 3,
			holds: false,
			left: ['a.ts: unused import']
		});
	});

	it('dates what a writer for one Feature notes, and files it under that Feature', () => {
		const logbook = make();
		const note = noteFor(logbook, '1', () => new Date(2026, 9, 30, 9, 3));
		note({ kind: 'signal', signal: 'needsInfo', on: true, ticket: '2' });
		note({ kind: 'paused', why: 'the day is over' });
		expect(logbook.read('1')).toEqual([
			{ at: at(3), feature: '1', kind: 'signal', signal: 'needsInfo', on: true, ticket: '2' },
			{ at: at(3), feature: '1', kind: 'paused', why: 'the day is over' }
		]);
	});
});

describe('everyLogbook', () => {
	it("reads every Feature's Logbook under .factory/logbook/, by its id, and skips a file that is not one", () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		logbook.write(started);
		logbook.write(red);
		appendFileSync(join(root, '.factory', 'logbook', 'notes.txt'), 'not a Logbook');
		appendFileSync(join(root, '.factory', 'logbook', '%E0%A4%A.jsonl'), '');
		const books = everyLogbook(root);
		expect([...books.keys()]).toEqual(['1']);
		expect(books.get('1')).toEqual([started, red]);
	});

	it('does not parse a Logbook again while its file is unchanged, and does once it grows', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		logbook.write(started);
		const first = everyLogbook(root).get('1')?.[0];
		// the same object, so the line was not parsed again
		expect(everyLogbook(root).get('1')?.[0]).toBe(first);
		logbook.write(red);
		expect(everyLogbook(root).get('1')).toEqual([started, red]);
	});

	it('gives none where there is no Logbook folder', () => {
		expect(everyLogbook(join(dir, 'none')).size).toBe(0);
	});
});

describe('the Logbook file', () => {
	it('is one JSON line per entry in .factory/logbook/, named by the Feature id', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		logbook.write(started);
		logbook.write(red);
		const path = join(root, '.factory', 'logbook', '1.jsonl');
		expect(logbookPath(root, '1')).toBe(path);
		const lines = readFileSync(path, 'utf8').split('\n');
		expect(lines.slice(0, -1).map((l): unknown => JSON.parse(l))).toEqual([started, red]);
		expect(lines.at(-1)).toBe('');
	});

	it('keeps the mark of an entry a Conflict fix wrote while the Feature was handed back, and reads one it cannot as without it', () => {
		const root = join(dir, 'app');
		const entry = {
			at: started.at,
			feature: started.feature,
			kind: 'signal' as const,
			signal: 'working' as const,
			on: true
		};
		fileLogbook(root).write(entry);
		fileLogbook(root).write({ ...entry, whileHandedBack: true });
		appendFileSync(
			logbookPath(root, '1'),
			`${JSON.stringify({ ...entry, whileHandedBack: 'yes' })}\n`
		);
		expect(fileLogbook(root).read('1')).toEqual([
			entry,
			{ ...entry, whileHandedBack: true },
			entry
		]);
	});

	it('keeps the alreadyDone mark of a Ticket built by an empty commit, and reads an entry without it', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const plain = {
			at: started.at,
			feature: started.feature,
			kind: 'ticketBuilt' as const,
			commit: 'abc',
			ticket: '2'
		};
		const already = { ...plain, commit: 'def', ticket: '3', alreadyDone: true as const };
		logbook.write(plain);
		logbook.write(already);
		expect(fileLogbook(root).read('1')).toEqual([plain, already]);
	});

	it('keeps the round of a Review round’s Proof run, and reads a Proof run written without one', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const plain = {
			at: started.at,
			feature: started.feature,
			kind: 'proof' as const,
			base: 'abc',
			proven: 0,
			notProven: 1,
			notRun: 0,
			files: [{ file: 'a.spec.ts', verdict: 'not proven' as const }],
			ticket: '2'
		};
		const ofRound = { ...plain, round: 1 };
		logbook.write(plain);
		logbook.write(ofRound);
		expect(fileLogbook(root).read('1')).toEqual([plain, ofRound]);
	});

	it("reads a Ticket's start with the title it recorded, one written before titles were as having none, and skips one whose title is no text", () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const untitled = {
			at: started.at,
			feature: started.feature,
			kind: 'ticketStarted' as const,
			ticket: '2'
		};
		const titled = { ...untitled, ticket: '3', title: 'Escape <b> & "quotes"' };
		logbook.write(untitled);
		logbook.write(titled);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...untitled, title: 7 })}\n`);
		expect(fileLogbook(root).read('1')).toEqual([untitled, titled]);
	});

	it("keeps a Review's prior and Advisory issues, and reads a Review logged before them as it was", () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const older = {
			at: started.at,
			feature: started.feature,
			kind: 'review' as const,
			axis: 'spec' as const,
			verdict: 'approve' as const,
			summary: null,
			issues: []
		};
		const issue = { file: 'a.ts', problem: 'Twice.', fix: 'agent' as const };
		const scoped = {
			...older,
			prior: [{ ...issue, outcome: 'fixed' as const }],
			advisory: [{ ...issue, problem: 'A typo.' }]
		};
		logbook.write(older);
		logbook.write(scoped);
		expect(fileLogbook(root).read('1')).toEqual([older, scoped]);
	});

	it('keeps a move between two logins of the pool, reads a Logbook from before it as before, and skips a move whose reason it does not know', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const move = {
			at: at(8),
			feature: '1',
			kind: 'loginMoved' as const,
			from: 'work',
			to: 'home',
			session: 'session-2'
		};
		const limit = {
			...move,
			why: 'usage' as const,
			window: 'weekly' as const,
			until: '2026-12-03T09:00:00.000Z'
		};
		const signedOut = { ...move, why: 'signedOut' as const };
		logbook.write(started);
		expect(logbook.read('1')).toEqual([started]);
		logbook.write(limit);
		logbook.write(signedOut);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...move, why: 'bored' })}\n`);
		expect(fileLogbook(root).read('1')).toEqual([started, limit, signedOut]);
	});

	it('keeps an id that is no plain file name to one file of its own', () => {
		const root = join(dir, 'app');
		const entry = { ...started, feature: '../a/b' };
		fileLogbook(root).write(entry);
		expect(existsSync(join(root, '.factory', 'logbook', '..%2Fa%2Fb.jsonl'))).toBe(true);
		expect(fileLogbook(root).read('../a/b')).toEqual([entry]);
	});

	it('skips a line that does not parse, or names no kind it knows', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		logbook.write(started);
		appendFileSync(logbookPath(root, '1'), '{"at": "cut short\n');
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...red, kind: 'unknown' })}\n`);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...red, round: 'one' })}\n`);
		appendFileSync(logbookPath(root, '1'), '\n');
		logbook.write(red);
		expect(logbook.read('1')).toEqual([started, red]);
	});

	it('reads a Tripwire entry of either kind with its content id, a deleted file’s null included, and skips one with a guard or kind it does not know', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const path: LogbookEntry = {
			at: at(8),
			feature: '1',
			kind: 'tripwire',
			file: 'package.json',
			content: 'a1b2c3d',
			tripped: 'path',
			guard: 'check'
		};
		const pattern: LogbookEntry = {
			at: at(8),
			feature: '1',
			kind: 'tripwire',
			file: 'src/a.spec.ts',
			content: 'e4f5a6b',
			tripped: 'pattern',
			line: 12,
			pattern: '.skip('
		};
		const deleted: LogbookEntry = { ...path, file: '.github/workflows/ci.yml', content: null };
		for (const entry of [path, pattern, deleted]) logbook.write(entry);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...path, guard: 'other' })}\n`);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...path, tripped: 'line' })}\n`);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...path, content: undefined })}\n`);
		expect(logbook.read('1')).toEqual([path, pattern, deleted]);
	});

	it("reads a refused status write, the Feature's or a Ticket's, and skips one with no Standing it writes", () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const feature: LogbookEntry = {
			at: at(7),
			feature: '1',
			kind: 'mirrorFailed',
			standing: 'building',
			why: 'o/app has no issue status In progress.'
		};
		const ticket: LogbookEntry = { ...feature, standing: 'pull', ticket: '2' };
		logbook.write(feature);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...feature, standing: 'done' })}\n`);
		logbook.write(ticket);
		expect(logbook.read('1')).toEqual([feature, ticket]);
	});

	it('reads a refused review request, when the draft opened or was published, and skips one at no end of the draft it knows', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const opened: LogbookEntry = {
			at: at(8),
			feature: '1',
			kind: 'reviewRequestFailed',
			reviewer: 'ann',
			when: 'opened',
			why: 'HTTP 422: Review cannot be requested from pull request author.'
		};
		const published: LogbookEntry = { ...opened, when: 'published' };
		logbook.write(opened);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...opened, when: 'merged' })}\n`);
		logbook.write(published);
		expect(logbook.read('1')).toEqual([opened, published]);
	});

	it('reads a Base merge entry, merged or undone, and drops one with another end', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const merged: LogbookEntry = {
			at: at(11),
			feature: '1',
			kind: 'baseMerge',
			end: 'merged',
			base: 'origin/main'
		};
		const undone: LogbookEntry = { ...merged, end: 'undone' };
		const handedBack: LogbookEntry = { ...merged, end: 'undone', handedBack: true };
		logbook.write(merged);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...merged, end: 'rebased' })}\n`);
		logbook.write(undone);
		logbook.write(handedBack);
		expect(logbook.read('1')).toEqual([merged, undone, handedBack]);
	});

	it('reads a catch-up entry, merged, clashed or none, and drops one with another end', () => {
		const root = join(dir, 'app');
		const logbook = fileLogbook(root);
		const merged: LogbookEntry = {
			at: at(11),
			feature: '1',
			kind: 'catchUp',
			end: 'merged',
			base: 'origin/main'
		};
		const conflicts: LogbookEntry = { ...merged, end: 'conflicts' };
		const none: LogbookEntry = { ...merged, end: 'none' };
		logbook.write(merged);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify({ ...merged, end: 'undone' })}\n`);
		logbook.write(conflicts);
		logbook.write(none);
		expect(logbook.read('1')).toEqual([merged, conflicts, none]);
	});

	it('reads a fault entry with the place as structure, whichever place, and one written before it', () => {
		const root = join(dir, 'app');
		const places: FaultPlace[] = [
			{ kind: 'setup' },
			{ kind: 'preflight' },
			{ kind: 'ticket', ticket: '2' },
			{ kind: 'step', workflow: 'w', ticket: null },
			{ kind: 'step', workflow: null, ticket: '3' },
			{ kind: 'review' },
			{ kind: 'reviewRound', round: 2 },
			{ kind: 'feedback' },
			{ kind: 'pull' },
			{ kind: 'pullFix', round: 1 },
			{ kind: 'pullFix', round: null },
			{ kind: 'conflictFix', round: 2 },
			{ kind: 'conflictFix', round: null }
		];
		const faults: LogbookEntry[] = places.map((where) => ({
			at: at(11),
			feature: '1',
			kind: 'fault',
			place: placeText(where),
			where,
			why: 'it broke',
			passing: false
		}));
		const old = {
			at: at(12),
			feature: '1',
			kind: 'fault',
			place: 'in the Review',
			why: 'x',
			passing: true
		};
		const logbook = fileLogbook(root);
		for (const entry of faults) logbook.write(entry);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify(old)}\n`);
		expect(logbook.read('1')).toEqual([...faults, old]);
	});

	it('reads the `stopped` entry, with `by` only where a merge or a close ended the Build', () => {
		const root = join(dir, 'app');
		const stopped: LogbookEntry[] = [
			{ at: at(13), feature: '1', kind: 'stopped' },
			{ at: at(14), feature: '1', kind: 'stopped', by: 'merged' },
			{ at: at(15), feature: '1', kind: 'stopped', by: 'closed' }
		];
		const logbook = fileLogbook(root);
		for (const entry of stopped) logbook.write(entry);
		expect(logbook.read('1')).toEqual(stopped);
	});

	it("reads a Review's entry tagged with its axis, and one written before the Review had axes", () => {
		const root = join(dir, 'app');
		const old = {
			at: at(9),
			feature: '1',
			kind: 'review',
			verdict: 'changes',
			summary: 'One bug.',
			issues: [{ file: 'a.ts', line: 2, problem: 'nit' }],
			session: 'session-3'
		};
		const standards: LogbookEntry = {
			at: at(10),
			feature: '1',
			kind: 'review',
			axis: 'standards',
			verdict: 'changes',
			summary: 'One rule broken.',
			issues: [{ file: 'a.ts', line: 1, problem: 'Tabs.', fix: 'agent', axis: 'standards' }],
			session: 'session-4'
		};
		const logbook = fileLogbook(root);
		logbook.write(standards);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify(old)}\n`);
		expect(logbook.read('1')).toEqual([standards, old]);
	});

	it('reads a hand-back with the Blocking Features it recorded, and one with a spoiled list as recording none', () => {
		const root = join(dir, 'app');
		const handed: LogbookEntry = {
			at: at(11),
			feature: '1',
			kind: 'handed',
			to: 'needsInfo',
			why: 'its Tickets wait on another Feature: #10',
			cause: 'question',
			blocking: ['10']
		};
		const spoiled = { ...handed, at: at(12), blocking: 'ten' };
		const logbook = fileLogbook(root);
		logbook.write(handed);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify(spoiled)}\n`);
		const read = logbook.read('1') ?? [];
		expect(read[0]).toEqual(handed);
		expect(read[1]).toMatchObject({ kind: 'handed', at: at(12) });
		expect(read[1]?.kind === 'handed' ? read[1].blocking : 'not handed').toBeUndefined();
	});

	it('reads a hand-back and a fault with their Cause, and ones written before Causes were, or naming one it does not know, with none', () => {
		const root = join(dir, 'app');
		const handed: LogbookEntry = {
			at: at(11),
			feature: '1',
			kind: 'handed',
			to: 'needsInfo',
			why: 'the check fails after #2',
			cause: 'check'
		};
		const fault: LogbookEntry = {
			at: at(12),
			feature: '1',
			kind: 'fault',
			place: 'while setting up the Feature',
			why: 'EACCES',
			passing: false,
			cause: 'machine'
		};
		const older = { at: at(13), feature: '1', kind: 'handed', to: 'human', why: 'its note' };
		const newer = { ...older, at: at(14), cause: 'somethingNewer' };
		const logbook = fileLogbook(root);
		logbook.write(handed);
		logbook.write(fault);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify(older)}\n`);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify(newer)}\n`);
		const read = logbook.read('1') ?? [];
		expect(read.slice(0, 3)).toEqual([handed, fault, older]);
		// the entry is kept, its Cause read as none, which a reader takes as unknown
		expect(read[3]).toMatchObject({ kind: 'handed', at: at(14) });
		expect(read[3]?.kind === 'handed' ? read[3].cause : 'not handed').toBeUndefined();
	});

	it('reads a hand-back with the steps it recorded, in order, and one written before steps were as one step of its Cause', () => {
		const root = join(dir, 'app');
		const steps = [
			{ cause: 'review' as const, issues: [0] },
			{ cause: 'tripwire' as const, tripwires: [{ file: 'package.json', content: 'abc123' }] }
		];
		const handed: LogbookEntry = {
			at: at(11),
			feature: '1',
			kind: 'handed',
			to: 'human',
			why: 'its Review left issues for a person to settle',
			cause: 'review',
			steps
		};
		const older = { at: at(12), feature: '1', kind: 'handed', to: 'human', why: 'a Tripwire' };
		const before = { ...older, at: at(13), cause: 'tripwire' };
		// a step of a Cause this code does not know reads as unknown, and one that is no step is left out
		const newer = {
			...older,
			at: at(14),
			cause: 'review',
			steps: [{ cause: 'review', issues: 'one' }, { cause: 'somethingNewer' }, 'not a step']
		};
		const logbook = fileLogbook(root);
		logbook.write(handed);
		for (const e of [older, before, newer])
			appendFileSync(logbookPath(root, '1'), `${JSON.stringify(e)}\n`);
		const read = (logbook.read('1') ?? []).flatMap((e) => (e.kind === 'handed' ? [e] : []));
		expect(read[0]).toEqual(handed);
		expect(read.map(stepsOf)).toEqual([
			steps,
			[{ cause: 'unknown' }],
			[{ cause: 'tripwire' }],
			[{ cause: 'review' }, { cause: 'unknown' }]
		]);
	});

	it("reads a Feedback round's entry with the text of what it answered, and one written before it kept any", () => {
		const root = join(dir, 'app');
		const old = {
			at: at(1),
			feature: '1',
			kind: 'feedbackRound',
			end: 'answered',
			commit: 'c0ffee3',
			answered: ['comment:1'],
			left: [],
			session: 'session-4'
		};
		const kept: LogbookEntry = {
			...old,
			at: at(2),
			kind: 'feedbackRound',
			end: 'answered',
			feedback: [{ id: 'comment:1', author: 'ann', text: 'Name it escapeHtml.' }]
		};
		const logbook = fileLogbook(root);
		logbook.write(kept);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify(old)}\n`);
		expect(logbook.read('1')).toEqual([kept, old]);
	});

	it("reads a Feedback round's entry that names the pieces that needed no change", () => {
		const none: LogbookEntry = {
			at: at(1),
			feature: '1',
			kind: 'feedbackRound',
			end: 'answered',
			commit: 'c0ffee3',
			answered: ['comment:1'],
			noChange: ['comment:1'],
			left: []
		};
		const logbook = fileLogbook(join(dir, 'app'));
		logbook.write(none);
		expect(logbook.read('1')).toEqual([none]);
	});

	it("reads a Preflight's entry with its questions or reason, and one written before it kept them", () => {
		const root = join(dir, 'app');
		const old = { at: at(1), feature: '1', kind: 'preflight', answer: 'questions' };
		const asked: LogbookEntry = {
			at: at(2),
			feature: '1',
			kind: 'preflight',
			answer: 'questions',
			questions: ['Which file?']
		};
		const out: LogbookEntry = {
			at: at(3),
			feature: '1',
			kind: 'preflight',
			answer: 'out of reach',
			reason: 'It needs a database.'
		};
		const logbook = fileLogbook(root);
		logbook.write(asked);
		logbook.write(out);
		appendFileSync(logbookPath(root, '1'), `${JSON.stringify(old)}\n`);
		expect(logbook.read('1')).toEqual([asked, out, old]);
	});

	it("reads a Review round's entry with its declined issues, and one with none", () => {
		const root = join(dir, 'app');
		const declined: LogbookEntry = {
			at: at(1),
			feature: '1',
			kind: 'reviewRound',
			round: 1,
			end: 'fixed',
			declined: [
				{ file: 'a.ts', line: 3, problem: 'p', axis: 'spec', reason: 'It is right.' },
				{ file: 'b.ts', problem: 'q', reason: 'It would do harm.' }
			],
			session: 's-1'
		};
		const none: LogbookEntry = {
			at: at(2),
			feature: '1',
			kind: 'reviewRound',
			round: 2,
			end: 'thrownAway',
			why: 'it changed no file',
			declined: []
		};
		const logbook = fileLogbook(root);
		logbook.write(declined);
		logbook.write(none);
		expect(logbook.read('1')).toEqual([declined, none]);
	});
});
