// What a Session of each step of a Slot may cost, read from a repo's factory.json in a temporary folder.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { capsOf } from './session-cap.js';

let root: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-caps-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const factory = (extra: object = {}) =>
	writeFileSync(
		join(root, 'factory.json'),
		JSON.stringify({
			tracker: { type: 'github', repo: 'o/app' },
			codeHost: { type: 'github', repo: 'o/app' },
			check: 'npm run check',
			allowedCommands: ['npm run check'],
			...extra
		})
	);

describe('the cap of a Session in a step', () => {
	it('is what the build loop sets by default: a Ticket $15, the Review $3, a Pull-check fix or Conflict fix $5, the Preflight its own', () => {
		factory();
		const cap = capsOf(root);
		for (const step of ['build', 'quick', 'fix', 'proof', 'feedback', 'reviewRound'] as const)
			expect(cap(step)).toBe(15);
		expect(cap('review')).toBe(3);
		expect(cap('pullChecks')).toBe(5);
		expect(cap('conflicts')).toBe(5);
		expect(cap('preflight')).toBeGreaterThan(0);
	});

	it('is none for a step that starts no Session, and for a Workflow Step, whose own budget a Slot does not say', () => {
		factory();
		const cap = capsOf(root);
		for (const step of ['setup', 'rerun', 'step'] as const) expect(cap(step)).toBeNull();
	});

	it('follows the repo’s factory.json for the fix rounds and the Preflight', () => {
		factory({
			pullChecks: { fixUsd: 2 },
			conflicts: { fixUsd: 4 },
			preflight: { usd: 0.5 }
		});
		const cap = capsOf(root);
		expect(cap('pullChecks')).toBe(2);
		expect(cap('conflicts')).toBe(4);
		expect(cap('preflight')).toBe(0.5);
		expect(cap('build')).toBe(15);
	});

	it('gives the Verifier its own cap, $2 by default and the repo’s verifier.usd when set', () => {
		factory();
		expect(capsOf(root)('verify')).toBe(2);
		factory({ verifier: { usd: 0.75 } });
		expect(capsOf(root)('verify')).toBe(0.75);
	});

	it('follows the repo’s limits for a Ticket’s work and its review block for the Review', () => {
		factory({ limits: { ticketUsd: 25 }, review: { usd: 4 } });
		const cap = capsOf(root);
		for (const step of ['build', 'quick', 'fix', 'feedback', 'reviewRound'] as const)
			expect(cap(step)).toBe(25);
		expect(cap('review')).toBe(4);
	});

	it('falls back to the defaults when the repo has no factory.json that reads', () => {
		expect(capsOf(root)('pullChecks')).toBe(5);
		writeFileSync(join(root, 'factory.json'), '{ not json');
		expect(capsOf(root)('pullChecks')).toBe(5);
	});
});
