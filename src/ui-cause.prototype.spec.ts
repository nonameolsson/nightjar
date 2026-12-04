// PROTOTYPE, throw away with ui-cause.prototype.ts: the causes the prototype guesses for the mock's cards
import { describe, expect, it } from 'vitest';
import { causeOf } from './ui-cause.prototype.js';

describe('causeOf (prototype)', () => {
	it.each([
		['git commit failed: error: 1Password: agent returned an error', 'needs info', 'machine'],
		['could not reach GitHub: gh: error connecting to api.github.com', 'needs info', 'unreachable'],
		['the check failed after 3 fix rounds', 'last build failed', 'check'],
		['Preflight: questions. Nightjar built nothing', 'needs info', 'question'],
		['Preflight: out of reach. Nightjar built nothing', 'needs a person', 'outOfReach'],
		['Its Review still asks for changes.', 'needs a person', 'review'],
		['', 'needs a person', 'unknown']
	])('names %j as %s', (raw, signal, key) => {
		expect(causeOf({ raw, signal }).key).toBe(key);
	});

	it("reads a pull request's facts before any reason", () => {
		expect(causeOf({ raw: '', signal: '', pull: { conflict: true, checks: 'red' } }).key).toBe(
			'conflict'
		);
		expect(causeOf({ raw: '', signal: '', pull: { checks: 'red' } }).key).toBe('pullChecks');
		expect(causeOf({ raw: '', signal: '', pull: { changes: true } }).key).toBe('changes');
	});

	it('leaves a lost connection to Nightjar, not the person', () => {
		expect(causeOf({ raw: 'dial tcp: i/o timeout', signal: 'needs info' }).who).toBe('nightjar');
	});
});
