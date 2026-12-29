import { describe, expect, it } from 'vitest';
import {
	BuildFault,
	faultAsk,
	faultCause,
	passingFault,
	placeText,
	SetupFailure,
	stackOf,
	withoutStack,
	type FaultPlace
} from './fault.js';
import { handBackCommentText } from './hand-back.js';
import { PassingFault } from './passing-fault.js';
import { DEFAULT_SIGNAL_NAMES } from './signals.js';

describe('placeText', () => {
	const places: [FaultPlace, string][] = [
		[{ kind: 'setup' }, 'while setting up the Feature'],
		[{ kind: 'ticket', ticket: '3' }, 'while building Ticket #3'],
		[{ kind: 'step', workflow: 'w', ticket: '3' }, 'in a Step of the Workflow w, after Ticket #3'],
		[{ kind: 'step', workflow: null, ticket: null }, 'in a Step, after all Tickets'],
		[{ kind: 'review' }, 'in the Review'],
		[{ kind: 'reviewRound', round: 2 }, 'in Review round 2'],
		[{ kind: 'feedback' }, 'in a Feedback round'],
		[{ kind: 'pull' }, 'while pushing the branch and opening the draft pull request'],
		[{ kind: 'pullFix', round: 1 }, 'in Pull-check fix 1'],
		[{ kind: 'pullFix', round: null }, 'in a Pull-check fix'],
		[{ kind: 'conflictFix', round: 1 }, 'in Conflict fix 1'],
		[{ kind: 'conflictFix', round: null }, 'in a Conflict fix']
	];

	it.each(places)('names %j as "%s"', (place, text) => {
		expect(placeText(place)).toBe(text);
	});
});

describe('passingFault', () => {
	it('takes the network, an overload and a 5xx as passing, and anything else as lasting', () => {
		expect(passingFault(new Error('read ECONNRESET'))).toBe(true);
		expect(passingFault(new Error('gh: Bad Gateway (HTTP 502)'))).toBe(true);
		expect(passingFault(new Error('the disk is full'))).toBe(false);
		expect(passingFault('fetch failed')).toBe(true);
	});

	it('reads a BuildFault by the fault inside it', () => {
		const run = { place: { kind: 'review' } as const, tickets: [], session: null, pull: null };
		expect(passingFault(new BuildFault(new Error('socket hang up'), run))).toBe(true);
	});

	it("takes an Adapter's PassingFault as passing whatever it says, inside a BuildFault too", () => {
		const fault = new PassingFault('GitHub refused to get an installation token: HTTP 403');
		const run = { place: { kind: 'pull' } as const, tickets: [], session: null, pull: null };
		expect(passingFault(fault)).toBe(true);
		expect(passingFault(new BuildFault(fault, run))).toBe(true);
		expect(faultCause(new BuildFault(fault, run), run.place)).toBe('passing');
	});

	it('takes a failed setup rerun as the machine’s, never a passing fault, whatever it printed', () => {
		const fault = new SetupFailure(
			'the setup command `npm ci` could not run again\nnetwork is unreachable'
		);
		const run = {
			place: { kind: 'ticket', ticket: '2' } as const,
			tickets: [],
			session: null,
			pull: null
		};
		expect(passingFault(fault)).toBe(false);
		expect(passingFault(new BuildFault(fault, run))).toBe(false);
		expect(faultCause(new BuildFault(fault, run), run.place)).toBe('machine');
	});
});

describe('BuildFault', () => {
	it("keeps the fault's message and stack, and where it happened", () => {
		const inner = new Error('the disk is full');
		const fault = new BuildFault(inner, {
			place: { kind: 'ticket', ticket: '2' },
			tickets: [],
			session: 'session-1',
			pull: null
		});
		expect(fault.message).toBe('the disk is full');
		expect(fault.place).toEqual({ kind: 'ticket', ticket: '2' });
		expect(fault.session).toBe('session-1');
		expect(stackOf(fault)).toBe(inner.stack);
	});

	it("keeps the commit the hand-back's Status note names", () => {
		const fault = new BuildFault(new Error('the disk is full'), {
			place: { kind: 'pull' },
			tickets: [],
			session: null,
			pull: null,
			commit: 'd7c8d4c9f0a1'
		});
		expect(fault.commit).toBe('d7c8d4c9f0a1');
	});
});

describe('withoutStack', () => {
	it('takes every line of a stack trace out', () => {
		const text = [
			'git push failed',
			'    at run (/x/git.js:10:5)',
			'    at async main (file:///x/main.js:3:1)',
			'    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
			'    at <anonymous>',
			'remote: rejected'
		].join('\n');
		expect(withoutStack(text)).toBe('git push failed\nremote: rejected');
	});

	it('keeps a line that only speaks of "at"', () => {
		expect(withoutStack('look at the log')).toBe('look at the log');
	});
});

describe('faultAsk', () => {
	const ask = (o: Partial<Parameters<typeof faultAsk>[0]> = {}) =>
		faultAsk({
			fault: new Error('the disk is full'),
			place: { kind: 'review' },
			pull: null,
			signals: DEFAULT_SIGNAL_NAMES,
			...o
		});
	const comment = (o: Partial<Parameters<typeof faultAsk>[0]> = {}) =>
		handBackCommentText({ words: ask(o).words }, 'machine');

	it('says what to fix and why, then the restart that goes on from where it stopped', () => {
		expect(comment().split('\n\n').slice(0, 3)).toEqual([
			'**Fix what stopped Nightjar**',
			'Nightjar stopped in the Review: the disk is full. It will probably happen again until that is fixed.',
			'1. Fix what that names, in the repo or on the machine that ran Nightjar.\n2. Swap the label `needs-info` for `factory-go`. Nightjar then continues where it stopped.'
		]);
		// the Status note keeps its sentence, and the Next step is the comment's lines
		expect(ask().sentence).toBe('Nightjar stopped on a fault in the Review: the disk is full.');
		expect(ask().next).toEqual(ask().words.lines);
	});

	it('says nothing is wrong with the Feature for a passing fault, and that a restart is enough', () => {
		const text = comment({ fault: new Error('read ETIMEDOUT') });
		expect(text).toContain('**Restart this when the network is back**');
		expect(text).toContain('Nothing is wrong with the Feature, and the work so far is saved.');
		expect(text).not.toContain('tries in a row');
	});

	it('counts the tries of a passing fault that ran out of them', () => {
		expect(comment({ fault: new Error('read ETIMEDOUT'), ranOut: 3 })).toContain(
			'3 tries in a row failed.'
		);
	});

	it.each([
		['pullFix', 'while fixing failing CI jobs'],
		['conflictFix', 'while resolving a merge conflict']
	] as const)('asks for no Go after a fault in a %s', (kind, where) => {
		const text = comment({ place: { kind, round: 1 } });
		expect(text).toContain(`Nightjar stopped ${where}: the disk is full.`);
		expect(text).toContain(
			'Remove the label `needs-info`. Nightjar then tries the fix again, the next time it runs.'
		);
		expect(text).not.toContain('factory-go');
	});

	it('names no place for a fault that escaped from outside a build', () => {
		expect(comment({ place: null })).toContain('Nightjar stopped: the disk is full.');
	});

	it('folds the rest of what the fault said under Details, only while no pull request holds it', () => {
		const fault = new Error('git push failed\nremote: rejected\n    at run (/x/git.js:10:5)');
		const quoted = comment({ fault });
		expect(quoted).toContain(
			'<details>\n<summary>Details</summary>\n\n```\nremote: rejected\n```\n\n</details>'
		);
		const pointed = comment({ fault, pull: 'https://example.test/pull/1' });
		expect(pointed).not.toContain('<details>');
		expect(pointed).not.toContain('remote: rejected');
		for (const text of [quoted, pointed]) expect(text).not.toContain('git.js');
	});

	it('names the worktree and the command that repair a failed setup rerun, with its output even beside a pull request, which holds none of it', () => {
		const fault = new SetupFailure(
			'the setup command `npm ci` could not run again\nnpm ERR! network is unreachable',
			{ command: 'npm ci', folder: '/w/app/factory/1-a' }
		);
		const text = comment({ fault, pull: 'https://example.test/pull/1' });
		expect(text).toContain('**Fix `npm ci` on the machine that runs Nightjar**');
		expect(text).toContain(
			'1. Run `npm ci` in `/w/app/factory/1-a`, with the network up, until it ends cleanly.'
		);
		expect(text).toContain('```\nnpm ERR! network is unreachable\n```');
	});

	it('cuts a long first line short', () => {
		const text = comment({ fault: new Error('x'.repeat(300)) });
		expect(text).toContain('x….');
		expect(text).not.toContain('x'.repeat(200));
	});
});
