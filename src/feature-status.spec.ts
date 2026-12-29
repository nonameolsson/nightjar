// How a Feature stands and the person's next move: Logbook entries in, folded by the real fold, and the summary's `status` out, as the box over the Logbook page's tabs says it. How it is drawn is ui-logbook-status.spec.ts's.
import { describe, expect, it } from 'vitest';
import { foldBuilds, type FeatureRecord } from './builds.js';
import type { HandBackStep } from './cause.js';
import { defined } from './fakes/defined.js';
import { workBranchOf, type PageKnows } from './feature-status.js';
import { featureSummary } from './feature-summary.js';
import type { Decision, LogbookEntry } from './logbook.js';
import type { OpenIssue } from './status-shape.js';

const PULL = 'https://github.com/o/app/pull/240';

type Logged = Decision & Pick<LogbookEntry, 'ticket' | 'session'>;

const logged = (...entries: readonly Logged[]): LogbookEntry[] =>
	entries.map((d, i) => ({
		at: new Date(Date.UTC(2026, 9, 30, 9, i)).toISOString(),
		feature: '231',
		...d
	}));

const statusOf = (
	entries: readonly LogbookEntry[],
	page: PageKnows = {},
	more: { merged?: boolean; alive?: FeatureRecord['alive'] } = {}
) =>
	featureSummary({
		builds: foldBuilds({ entries, lines: [], alive: more.alive ?? null }),
		entries,
		lines: [],
		merged: more.merged === true,
		page
	}).status;

// the box as a person reads it: its headline, its sentence, its button and what comes after
const read = (...given: Parameters<typeof statusOf>) => {
	const { headline, why, move, after, toSettle } = defined(statusOf(...given), 'status');
	return {
		headline,
		why,
		move: move === null ? null : 'words' in move ? `${move.kind}: ${move.words}` : move.kind,
		after,
		toSettle
	};
};

const go: Logged = {
	kind: 'buildStarted',
	by: 'go',
	branch: 'factory/231',
	base: 'main',
	workflow: null
};
const built = (ticket: string): Logged[] => [
	{ kind: 'ticketStarted', ticket },
	{ kind: 'ticketBuilt', commit: 'c1', ticket }
];
const opened: Logged = { kind: 'pullOpened', url: PULL, created: true };
const approved: Logged = { kind: 'review', verdict: 'approve', summary: 'Good', issues: [] };
const question = (n = 1): OpenIssue => ({
	text: `Question ${String(n)}`,
	fix: 'person',
	question: `q${String(n)}`,
	choices: [
		{ letter: 'A', label: 'Yes', consequence: 'It stays.', recommended: true },
		{ letter: 'B', label: 'No', consequence: 'It goes.', recommended: false }
	]
});
const agents: OpenIssue = { text: 'It escapes twice.', fix: 'agent' };
const handed = (over: Partial<Extract<Decision, { kind: 'handed' }>>): Logged => ({
	kind: 'handed',
	to: 'human',
	why: 'its Review still asks for changes',
	cause: 'review',
	...over
});
const forReview = (...open: readonly OpenIssue[]) =>
	logged(go, ...built('1'), opened, handed({ open: [...open], rounds: { used: 2, limit: 2 } }));
const tripwire: HandBackStep = {
	cause: 'tripwire',
	tripwires: [{ file: 'package.json', content: 'blob-1' }]
};
const kept = (call: 'keep' | 'undo') => ({
	called: new Set(['package.json']),
	calls: new Map([['package.json', { call, by: 'ann', at: '2026-10-30T10:00:00.000Z' }]])
});

describe('how a Feature stands', () => {
	it('is nothing where no Build of it is known', () => {
		expect(statusOf([])).toBeNull();
	});

	describe('with no Build of it recorded here', () => {
		it('is said by where the Board has it', () => {
			expect(read([], { stands: { at: 'shelf' }, go: 'offered' })).toMatchObject({
				headline: 'Yours to start',
				move: 'giveGo'
			});
			expect(read([], { stands: { at: 'queue', place: 2 } })).toEqual({
				headline: 'In the Queue',
				why: 'It has the Go, and is 2nd in the Queue.',
				move: null,
				after: 'Nightjar builds it when its turn comes. Nothing waits on you.',
				toSettle: 0
			});
			expect(
				read([], {
					stands: { at: 'waiting', why: 'Which currency?', cause: 'question' },
					asks: true
				})
			).toMatchObject({ headline: 'Waiting on you', why: 'Which currency?', move: 'answer' });
		});

		it('is said by its pull request, with no word of a Build', () => {
			const pulled = (page: PageKnows) => read(logged(opened), page);
			expect(pulled({ pull: { conflict: true } })).toMatchObject({
				headline: 'Draft pull request open',
				why: 'It conflicts with its base branch.',
				move: 'pull: Open pull request #240'
			});
			expect(pulled({ pull: {} }).why).not.toContain('last Build');
			// one handed to the person for its conflict is theirs to resolve
			const stands = { at: 'waiting', why: 'It conflicts.', cause: 'conflict' } as const;
			expect(pulled({ stands, pull: { conflict: true } }).move).toBe('conflict');
		});
	});

	it.each([
		['off', 'Nightjar is off, so it builds this only once you start it.'],
		['stopped', 'Nightjar stopped, so it builds this only once you start it again.']
	] as const)('never says nothing waits with the Go on while Nightjar is %s', (halted, after) => {
		const page = { go: 'on', halted } as const;
		expect(statusOf(forReview(agents), page)).toMatchObject({
			mark: 'handed',
			headline: 'The Go is on',
			move: { kind: 'start' },
			after
		});
		for (const entries of [
			logged(go, { kind: 'stopped' }),
			logged(go, { kind: 'paused', why: 'the day is over' })
		])
			expect(read(entries, page)).toMatchObject({ move: 'start' });
		expect(read([], { ...page, stands: { at: 'queue' } })).toMatchObject({ move: 'start', after });
		const draft = logged(go, ...built('1'), approved, opened);
		expect(read(draft, { ...page, pull: {} }).after).toContain('nightjar --watch');
		expect(read(draft, { ...page, pull: { closed: true } }).move).toBe('start');
	});

	it('says it is building, and by its place where it had a Build before', () => {
		const alive = { kind: 'build', startedAt: '2026-10-30T09:00:00.000Z' } as const;
		expect(read(logged(go), {}, { alive })).toEqual({
			headline: 'Building now',
			why: 'Nightjar is working on it.',
			move: null,
			after: 'Nothing waits on you.',
			toSettle: 0
		});
		const again = logged(go, handed({ open: [question()] }), go);
		expect(read(again, { go: 'on' }, { alive })).toMatchObject({
			headline: 'Building now',
			why: 'Nightjar is working on its 2nd Build.',
			move: null,
			toSettle: 0
		});
	});

	describe('with its pull request open', () => {
		const draft = logged(go, ...built('1'), ...built('2'), approved, opened);

		it('is a draft to review, with the pull request as the move', () => {
			expect(read(draft, { pull: {} })).toEqual({
				headline: 'Draft pull request ready',
				why: 'Both Tickets are built, and the Review approved it.',
				move: 'pull: Review pull request #240',
				after: 'Nothing else waits on you.',
				toSettle: 0
			});
			expect(read(draft, { pull: { published: true } }).headline).toBe('Pull request ready');
		});

		it('says its state is not read yet, and never that it is ready, where the page has not read it', () => {
			expect(read(draft)).toEqual({
				headline: 'Draft pull request opened',
				why: 'Both Tickets are built, and the Review approved it.',
				move: 'pull: Open pull request #240',
				after: "The pull request's state is not read yet.",
				toSettle: 0
			});
			expect(statusOf(draft)?.mark).toBe('neutral');
			expect(read(draft, { go: 'on' }).after).toBe(
				"The Go is on: the next run builds it again. The pull request's state is not read yet."
			);
		});

		it('says it closed without merging, with nothing to review', () => {
			expect(read(draft, { pull: { closed: true } })).toEqual({
				headline: 'Pull request closed',
				why: 'Its pull request closed without merging.',
				move: null,
				after: 'Nothing waits on you. Give the Go again if you want it built again.',
				toSettle: 0
			});
			expect(read(draft, { go: 'on', pull: { closed: true } }).after).toBe(
				'The Go is on: the next run builds it again. Nothing waits on you.'
			);
		});

		it.each([
			[{ conflict: true, red: true }, 'It conflicts with its base branch.'],
			[{ red: true, changes: true }, 'Its Pull checks are red.'],
			[{ changes: true }, 'A reviewer asked for changes.']
		])('is open and not ready where %o stands in its way', (pull, why) => {
			expect(read(draft, { pull })).toEqual({
				headline: 'Draft pull request open',
				why,
				move: 'pull: Open pull request #240',
				after: 'Settle that before you merge it.',
				toSettle: 0
			});
		});
	});

	describe('merged', () => {
		it('asks nothing, whatever its last hand-back left open', () => {
			for (const entries of [forReview(question()), []])
				expect(read(entries, { go: 'offered' }, { merged: true })).toEqual({
					headline: 'Merged',
					why: 'Its pull request merged.',
					move: null,
					after: 'Nothing waits on you.',
					toSettle: 0
				});
		});
	});

	describe('failed', () => {
		const fault = (over: Partial<Extract<Decision, { kind: 'fault' }>> = {}): LogbookEntry[] =>
			logged(
				go,
				{ kind: 'ticketStarted', ticket: '1' },
				{
					kind: 'fault',
					place: 'commit',
					why: 'git commit failed.',
					passing: false,
					where: { kind: 'ticket', ticket: '1' },
					...over
				}
			);

		it('says what failed, and what to fix before the Go', () => {
			expect(read(fault(), { go: 'offered' })).toEqual({
				headline: 'Failed: Ticket #1 could not be built',
				why: 'Its last Build stopped: git commit failed.',
				move: 'giveGo',
				after: 'Fix what stopped it first, or the next build stops there again.',
				toSettle: 0
			});
			// a fix comes before that Go, so it does not stand alone
			expect(statusOf(fault(), { go: 'offered' })?.move).toEqual({ kind: 'giveGo', alone: false });
			expect(read(fault({ where: { kind: 'review' } })).headline).toBe(
				'Failed: its Review did not finish'
			);
			// an older entry did not record where
			expect(read(fault({ where: undefined })).headline).toBe('Failed');
		});

		it('offers no Go where none can be given, and says one is on', () => {
			expect(read(fault()).move).toBeNull();
			expect(read(fault(), { go: 'on' })).toMatchObject({
				move: null,
				after: 'The Go is on: the next run builds it again. Nothing waits on you.'
			});
		});
	});

	it('says it was stopped or paused, and that the Go takes it on', () => {
		expect(read(logged(go, { kind: 'stopped' }), { go: 'offered' })).toMatchObject({
			headline: 'Stopped',
			move: 'giveGo'
		});
		expect(
			read(logged(go, { kind: 'paused', why: 'the day is over $8.00' }), { go: 'on' })
		).toMatchObject({
			headline: 'Paused',
			why: 'Its last Build paused: the day is over $8.00.',
			move: null
		});
	});

	it('says why a Stranded Feature waits, in the words its card has', () => {
		const stranded = 'The run that took it ended without an outcome.';
		expect(read(logged(go), { stranded, go: 'offered' })).toMatchObject({
			headline: 'Waiting on you',
			why: stranded,
			move: 'giveGo',
			toSettle: 0
		});
	});
});

describe('a Feature handed back for its Review', () => {
	it('opens To settle for the person’s question, then the Go', () => {
		expect(read(forReview(question(), agents), { go: 'offered' })).toEqual({
			headline: 'Waiting on you',
			why: 'The Review asks you 1 question.',
			move: 'settle: Answer the question',
			after: 'Then give the Go. A new build also fixes the other Open issue.',
			toSettle: 1
		});
	});

	it('counts down as picks are in, and says the Go is all that is left once every one is', () => {
		const entries = forReview(question(1), question(2));
		expect(read(entries, { settled: { picked: new Set(['q1']) } })).toMatchObject({
			why: 'The Review asked you 2 questions, and 1 still waits for you.',
			move: 'settle: Answer the questions',
			toSettle: 1
		});
		const all = { settled: { picked: new Set(['q1', 'q2']) }, go: 'offered' } as const;
		expect(read(entries, all)).toMatchObject({
			headline: 'Ready for the Go',
			why: 'Your answers are in.',
			move: 'giveGo',
			after: 'A new build acts on your answers, then the Review runs again.',
			toSettle: 0
		});
		expect(statusOf(entries, all)?.move).toEqual({ kind: 'giveGo', alone: true });
	});

	it('promises a Feedback round, and no Go, only where a watching run starts one from the picks', () => {
		const entries = forReview(question());
		const watched = { watching: true, go: 'offered' } as const;
		expect(read(entries, watched).after).toBe('Then Nightjar goes on by itself, with no Go.');
		const picked = { picked: new Set(['q1']) };
		expect(read(entries, { ...watched, settled: picked })).toMatchObject({
			headline: 'Your picks are in',
			move: null
		});
		// its pull request has had its automatic rounds, so only a Go acts on the picks
		const spent = logged(
			go,
			opened,
			handed({ open: [question()], feedback: { used: 5, limit: 5 } })
		);
		expect(read(spent, { ...watched, settled: picked })).toMatchObject({
			headline: 'Ready for the Go',
			move: 'giveGo'
		});
	});

	it('is ready for the Go where a Session can fix all that is left, and says what the Go does', () => {
		expect(read(forReview(agents, agents), { go: 'offered' })).toEqual({
			headline: 'Ready for the Go',
			why: 'Nothing here needs an answer from you. The Review left 2 Open issues, and a Session can fix them all.',
			move: 'giveGo',
			after: 'A new build fixes the 2 Open issues, then the Review runs again.',
			toSettle: 0
		});
		expect(statusOf(forReview(agents), { go: 'offered' })?.folds).toBe('ways');
	});

	it('puts the reply before the Go for a question only the Review’s own entry holds', () => {
		const asks: Logged = {
			kind: 'review',
			verdict: 'changes',
			summary: null,
			issues: [
				{ file: 'src/a.ts', problem: 'Keep 30 days?', fix: 'person' },
				{ file: 'src/a.ts', problem: 'no test', fix: 'agent' }
			]
		};
		const old = logged(go, asks, opened, handed({}));
		expect(statusOf(old, { go: 'elsewhere' })).toMatchObject({
			headline: 'Waiting on you',
			why: 'The Review asks you 1 question.',
			move: { kind: 'pull', words: 'Reply on pull request #240' },
			thenGo: true
		});
		expect(statusOf(old)).not.toHaveProperty('thenGo');
	});

	it('promises no fix of the Open issues where the build has no Review rounds', () => {
		const none = logged(go, opened, handed({ open: [agents], rounds: { used: 0, limit: 0 } }));
		expect(read(none, { go: 'offered' }).after).toBe('A new build runs the Review again.');
		expect(read(none, { go: 'on' }).why).toBe('The next run builds it again.');
	});

	it('is no Go away where the Go can be given nowhere', () => {
		expect(read(forReview(agents))).toMatchObject({
			headline: 'Waiting on you',
			move: null,
			after: 'Fix it on the branch yourself, or mark the pull request ready as it is.'
		});
	});

	it('leaves a conflict a Conflict fix takes until after the Go', () => {
		const pull = { conflict: true, fixesConflict: true };
		const said = read(forReview(agents), { go: 'offered', pull });
		expect(said).toMatchObject({ headline: 'Ready for the Go', move: 'giveGo', toSettle: 0 });
		expect(said.after).toMatch(
			/^A new build fixes the Open issue, .* The conflict with the base branch can wait: `nightjar --watch` resolves it next, if the build leaves nothing for you\.$/
		);
	});

	it('says where the move is while To settle is open, in the word of what is asked', () => {
		const below = (...open: readonly OpenIssue[]) => {
			const move = statusOf(forReview(...open), { go: 'offered' })?.move;
			return move?.kind === 'settle' ? move.below : null;
		};
		expect(below(question())).toBe('Answer it below.');
		expect(below(question(1), question(2))).toBe('Answer them below.');
	});

	it('asks the person to resolve any other conflict before the Go, on the Code host', () => {
		const pull = { conflict: true };
		const clash = statusOf(forReview(agents), { go: 'offered', pull });
		expect(clash).toMatchObject({
			headline: 'Waiting on you',
			fact: 'conflict',
			move: { kind: 'conflict', url: PULL },
			after: 'Then give the Go.',
			toSettle: 0
		});
		// a question comes first, and says that the conflict follows
		const asked = { go: 'offered', pull } as const;
		expect(read(forReview(question()), asked)).toMatchObject({
			move: 'settle: Answer the question',
			after: 'Then resolve the conflict, then give the Go.',
			toSettle: 1
		});
		// To settle lists it too, but for a conflict a Conflict fix takes
		expect(statusOf(forReview(question()), asked)?.thenConflict).toBe(true);
		const taken = { conflict: true, fixesConflict: true };
		expect(statusOf(forReview(question()), { pull: taken })).not.toHaveProperty('thenConflict');
		const picked = { ...asked, settled: { picked: new Set(['q1']) } };
		expect(read(forReview(question()), picked).move).toBe('conflict');
		expect(read(forReview(question()), { ...picked, watching: true }).after).toBe(
			'Then Nightjar goes on by itself, with no Go.'
		);
		// the person gave the Go all the same
		expect(read(forReview(agents), { go: 'on', pull }).headline).toBe('The Go is on');
	});

	it('says the next run starts with the Open issues once the Go is on', () => {
		const on = statusOf(forReview(agents, agents), { go: 'on' });
		expect(on).toMatchObject({
			headline: 'The Go is on',
			why: 'The next run builds it, and starts with the 2 Open issues.',
			move: null,
			after: 'Nothing waits on you.',
			folds: 'issues'
		});
	});

	it('keeps a question open while the Go is on, as it holds the Go, and says nothing waits once it is picked', () => {
		const entries = forReview(question());
		expect(read(entries, { go: 'on' })).toMatchObject({
			move: 'settle: Answer the question',
			after: 'The Go is on already: the next run builds it and acts on what you settle by then.',
			toSettle: 1
		});
		expect(read(entries, { go: 'on', settled: { picked: new Set(['q1']) } })).toMatchObject({
			headline: 'The Go is on',
			move: null,
			after: 'Nothing waits on you.',
			toSettle: 0
		});
	});
});

describe('a Feature handed back with several steps', () => {
	const entries = logged(
		go,
		...built('1'),
		opened,
		handed({
			open: [question()],
			steps: [{ cause: 'review', issues: [0] }, tripwire, { cause: 'note', workflow: 'audit' }]
		})
	);

	it('names the first still open, in their recorded order, and those after it', () => {
		expect(read(entries, { go: 'offered' })).toEqual({
			headline: 'Waiting on you',
			why: 'The Review asks you 1 question.',
			move: 'settle: Pick a Choice',
			after: 'Then keep or undo `package.json`, then read the note, then give the Go.',
			toSettle: 3
		});
		const picked = { picked: new Set(['q1']) };
		expect(read(entries, { settled: picked })).toMatchObject({
			move: 'settle: Keep or undo `package.json`',
			after: 'Then read the note, then give the Go.',
			toSettle: 2
		});
		expect(read(entries, { settled: { ...picked, ...kept('undo') } })).toMatchObject({
			move: 'settle: Read the note',
			after: 'Then give the Go.',
			toSettle: 1
		});
	});

	it('says the person’s conflict before the Go, once the steps are settled too', () => {
		const page = { go: 'offered', pull: { conflict: true } } as const;
		expect(statusOf(entries, page)).toMatchObject({
			after: 'Then 3 more steps, then give the Go.',
			thenConflict: true
		});
		const one = logged(go, opened, handed({ cause: 'tripwire', steps: [tripwire] }));
		expect(read(one, { ...page, settled: kept('keep') })).toMatchObject({
			headline: 'Waiting on you',
			move: 'conflict',
			after: 'Then give the Go.'
		});
	});

	it('is ready for the Go once each is settled', () => {
		const two = logged(
			go,
			opened,
			handed({ open: [question()], steps: [{ cause: 'review', issues: [0] }, tripwire] })
		);
		const settled = { picked: new Set(['q1']), ...kept('keep') };
		expect(read(two, { go: 'offered', settled })).toMatchObject({
			headline: 'Ready for the Go',
			move: 'giveGo',
			after: 'Nothing else waits on you.',
			toSettle: 0
		});
	});
});

describe('the answers To settle still needs', () => {
	const answers = (...given: Parameters<typeof statusOf>) => statusOf(...given)?.answers;
	const two: HandBackStep = {
		cause: 'tripwire',
		tripwires: [
			{ file: 'package.json', content: 'blob-1' },
			{ file: 'tsconfig.json', content: 'blob-2' }
		]
	};

	it('counts each question and each guarded file, not the steps', () => {
		const entries = logged(
			go,
			opened,
			handed({
				open: [question(1), question(2), agents],
				steps: [{ cause: 'review', issues: [0, 1, 2] }, two]
			})
		);
		expect(statusOf(entries)).toMatchObject({ toSettle: 2, answers: 4 });
		expect(answers(entries, { settled: { picked: new Set(['q1']) } })).toBe(3);
		expect(answers(entries, { settled: kept('keep') })).toBe(3);
	});

	it('counts a Ticket’s question, and nothing for a step that asks none', () => {
		const entries = logged(
			go,
			opened,
			handed({
				open: [],
				cause: 'question',
				steps: [{ cause: 'question', ticket: '1' }, { cause: 'note' }]
			})
		);
		expect(statusOf(entries)).toMatchObject({ toSettle: 2, answers: 1 });
	});
});

describe('a Feature handed back for a red check', () => {
	const red: Logged = { kind: 'checkRed', report: 'lint failed', round: 1, rounds: 3 };
	const why = 'the check failed after 3 fix rounds';
	const back = handed({ why, cause: 'check' });

	it('leads to what failed, with the Go after it, and names the branch that holds the work', () => {
		const aside: Logged = { kind: 'thrownAway', branch: 'factory/231-attempt-1', why };
		expect(statusOf(logged(go, red, aside, back), { go: 'offered' })).toMatchObject({
			move: { kind: 'failed' },
			thenGo: true,
			workOn: 'factory/231-attempt-1',
			after: "Make the repo's check pass on the branch, then give the Go again."
		});
		expect(statusOf(logged(go, red, back), { go: 'offered' })?.workOn).toBe('factory/231');
	});

	it('names that branch from the Build alone, for a page that says it in words of its own', () => {
		const lastOf = (entries: LogbookEntry[]) =>
			defined(foldBuilds({ entries, lines: [], alive: null }).at(-1));
		const aside: Logged = { kind: 'thrownAway', branch: 'factory/231-attempt-1', why };
		expect(workBranchOf(lastOf(logged(go, red, aside, back)))).toBe('factory/231-attempt-1');
		// one thrown away with no branch kept its work nowhere else
		const gone: Logged = { kind: 'thrownAway', branch: null, why };
		expect(workBranchOf(lastOf(logged(go, red, gone, back)))).toBe('factory/231');
	});

	it('has the Go alone where no output was recorded, and none where it can be given nowhere', () => {
		const bare = statusOf(logged(go, back), { go: 'offered' });
		expect(bare?.move).toEqual({ kind: 'giveGo', alone: false });
		expect(bare).not.toHaveProperty('thenGo');
		expect(statusOf(logged(go, red, back))).not.toHaveProperty('thenGo');
		expect(statusOf(logged(go, red, back), { go: 'on' })?.move).toBeNull();
	});
});

describe('a Feature handed back for another Cause', () => {
	it('opens To settle for a lone Tripwire, which has its two calls there', () => {
		const entries = logged(
			go,
			opened,
			handed({ why: '1 Tripwire holds it for a person', cause: 'tripwire', steps: [tripwire] })
		);
		expect(read(entries, { go: 'offered' })).toMatchObject({
			move: 'settle: Keep or undo `package.json`',
			after: 'Then give the Go.',
			toSettle: 1
		});
		for (const call of ['keep', 'undo'] as const)
			expect(read(entries, { go: 'offered', settled: kept(call) })).toMatchObject({
				headline: 'Ready for the Go',
				move: 'giveGo',
				toSettle: 0
			});
	});

	it('sends a question to the Tracker, where it is answered, and holds no step here', () => {
		const entries = logged(
			go,
			handed({ to: 'needsInfo', why: 'Which currency?', cause: 'question' })
		);
		expect(read(entries, { asks: true, go: 'elsewhere' })).toMatchObject({
			headline: 'Waiting on you',
			why: 'Its last Build was handed back: Which currency?',
			move: 'answer',
			toSettle: 0
		});
		// a page with no Tracker to link says the same with no button
		expect(read(entries).move).toBeNull();
	});

	it('opens the pull request for a note', () => {
		const entries = logged(
			go,
			opened,
			handed({ why: 'the audit left a note', cause: 'note', steps: [{ cause: 'note' }] })
		);
		expect(read(entries, { go: 'offered' }).move).toBe('pull: Read the note');
	});

	it('has the Go as the button for one the machine’s next run makes', () => {
		const entries = logged(go, handed({ why: 'the network was down', cause: 'passing' }));
		expect(statusOf(entries, { go: 'offered' })?.move).toEqual({ kind: 'giveGo', alone: true });
	});

	it('asks nothing for a merge conflict the Code host says is gone', () => {
		const entries = logged(
			go,
			opened,
			handed({ why: 'it conflicts with its base', cause: 'conflict' })
		);
		expect(read(entries, { go: 'offered', conflictGone: true, pull: { conflict: false } })).toEqual(
			{
				headline: 'No conflict now',
				why: 'Its pull request no longer conflicts with its base branch.',
				move: 'pull: Open pull request #240',
				after: 'Nothing waits on you.',
				toSettle: 0
			}
		);
		// the conflict is no problem left on the story either
		const { figures } = featureSummary({
			builds: foldBuilds({ entries, lines: [], alive: null }),
			entries,
			lines: [],
			page: { conflictGone: true }
		});
		expect(figures).toMatchObject({ left: 0, solved: 1 });
	});

	it('says a close that ended the Build, rather than that a person stopped it', () => {
		const entries = logged(go, ...built('1'), { kind: 'stopped', by: 'closed' });
		expect(read(entries).why).toBe(
			'Its last Build ended: a person closed the Feature while it ran.'
		);
		const { rows } = featureSummary({
			builds: foldBuilds({ entries, lines: [], alive: null }),
			entries,
			lines: []
		});
		expect(JSON.stringify(rows)).toContain(
			'The build ended: a person closed the Feature while it ran.'
		);
		expect(JSON.stringify(rows)).not.toContain('A person stopped');
	});
});
