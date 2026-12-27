import { describe, expect, it } from 'vitest';
import { setupChanges } from './measures-changes.js';
import type { Entry, Fingerprint } from './spend.js';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const DAY = 86_400_000;
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();

const under = (over: Partial<Fingerprint> = {}): Fingerprint => ({
	model: 'sonnet',
	effort: 'high',
	guidance: { 'CLAUDE.md': 'a1' },
	nightjar: '1.0.0',
	...over
});

const line = (feature: string, at: string, over: Partial<Entry> = {}): Entry => ({
	at,
	repo: 'o/app',
	feature,
	ticket: '1',
	branch: `factory/${feature}`,
	step: 'build',
	session: `s-${feature}-${at}`,
	costUsd: 2,
	outcome: 'built',
	durationMs: 60_000,
	fingerprint: under(),
	...over
});

const started = (_: Entry, at: number) => at;
const what = (entries: Entry[]) => setupChanges(entries, started).map((c) => c.what);

describe('setupChanges', () => {
	it('lists what differed between one fingerprint and the next, the newest first', () => {
		const entries = [
			line('1', ago(9)),
			line('2', ago(6), { fingerprint: under({ model: 'opus' }) }),
			line('3', ago(3), {
				fingerprint: under({ model: 'opus', guidance: { 'CLAUDE.md': 'b2', skills: 's1' } })
			})
		];
		expect(what(entries)).toEqual([['CLAUDE.md', 'skills'], ['model']]);
	});

	it("names the key when a kind of Session's own model is set, changed or taken out", () => {
		const own = (feature: string, days: number, set: Fingerprint['own']) =>
			line(feature, ago(days), { fingerprint: under(set === undefined ? {} : { own: set }) });
		expect(
			what([
				own('1', 9, {}),
				own('2', 8, { 'review.model': 'opus' }),
				// one that says nothing of them shows no change
				own('3', 7, undefined),
				own('4', 6, { 'review.model': 'haiku' }),
				own('5', 5, { 'review.model': 'haiku' }),
				own('6', 4, {})
			])
		).toEqual([['review.model'], ['review.model'], ['review.model']]);
	});

	it('compares a Workflow with itself alone', () => {
		const on = (feature: string, days: number, name: string, hash: string) =>
			line(feature, ago(days), { fingerprint: under({ workflow: { name, hash } }) });
		expect(
			what([on('1', 9, 'bug', 'x'), on('2', 8, 'design', 'y'), on('3', 7, 'bug', 'x')])
		).toEqual([]);
		expect(
			what([on('1', 9, 'bug', 'x'), on('2', 8, 'design', 'y'), on('3', 7, 'bug', 'z')])
		).toEqual([['Workflow bug']]);
	});

	it('lists a change once while a Build from before it goes on to later Sessions', () => {
		const opus = under({ model: 'opus' });
		const entries = [
			line('1', ago(9)),
			line('2', ago(8), { fingerprint: opus }),
			// #1 read its setup when it began, before the change
			line('1', ago(7)),
			line('2', ago(6), { fingerprint: opus })
		];
		const builds = new Map([
			['1', Date.parse(ago(9)) - 60_000],
			['2', Date.parse(ago(8)) - 60_000]
		]);
		expect(setupChanges(entries, (e, at) => builds.get(e.feature) ?? at)).toMatchObject([
			{ at: builds.get('2'), what: ['model'] }
		]);
	});

	it('dates a change by a preflight run on a Feature built before, not by that Build', () => {
		// `nightjar preflight` writes no Build's start, so its line is counted to the Build before it
		const entries = [
			line('1', ago(9)),
			line('1', ago(3), { step: 'preflight', fingerprint: under({ model: 'opus' }) })
		];
		const changes = setupChanges(entries, () => Date.parse(ago(9)) - 60_000);
		expect(changes.map((c) => c.at)).toEqual([Date.parse(ago(3)) - 60_000]);
	});

	it('shows no change for a line with no fingerprint, a Retro, or a long Session recorded late', () => {
		const old = line('1', ago(9));
		const { fingerprint: _, ...unknown } = line('2', ago(8));
		const retro = line('', ago(7), { step: 'retro', fingerprint: under({ model: 'opus' }) });
		expect(what([old, unknown, retro, line('3', ago(6))])).toEqual([]);
		// began before the change, and was recorded after it
		const late = line('1', ago(4), { durationMs: 2 * DAY });
		const changed = line('3', ago(5), { fingerprint: under({ model: 'opus' }) });
		expect(what([old, changed, late])).toEqual([['model']]);
	});
});
