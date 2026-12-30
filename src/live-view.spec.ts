import { describe, expect, it } from 'vitest';
import { renderBlock } from './live-view.js';
import type { Done, FactoryView } from './status-reader.js';
import type { Building, Doing, Status } from './status.js';

const now = new Date(2026, 9, 30, 9, 30, 0);
const iso = (h: number, m: number, s = 0) => new Date(2026, 9, 30, h, m, s).toISOString();

const status = (doing: Doing, more: Partial<Status> = {}): Status => ({
	at: now.toISOString(),
	pid: 42,
	spentTodayUsd: 3.42,
	dailyUsd: 8,
	doing,
	recent: [],
	...more
});

const building = (more: Partial<Building> = {}): Building => ({
	kind: 'building',
	feature: '272',
	title: 'Custom views',
	ticket: '3',
	step: 'build',
	round: 1,
	rounds: 3,
	session: 's1',
	startedAt: iso(9, 18, -4),
	tickets: [
		{ id: '1', title: 'a', state: 'built' },
		{ id: '2', title: 'b', state: 'built' },
		{ id: '3', title: 'c', state: 'building' },
		{ id: '4', title: 'd', state: 'waiting', why: 'waits for #3' },
		{ id: '5', title: 'e', state: 'waiting', why: 'waits for #3' }
	],
	...more
});

const view = (s: Status | null, more: Partial<FactoryView> = {}): FactoryView => ({
	status: s,
	stopped: false,
	tail: [],
	completed: [],
	featureCostUsd: 0,
	builtToday: 0,
	...more
});

const render = (v: FactoryView, width = 80, line: string | null = null) =>
	renderBlock(v, { repo: 'o/app', width, now, line });

const done = (kind: 'pull' | 'failed', at: string, title: string | undefined, id: string): Done =>
	kind === 'pull'
		? { seq: 1, at, kind, feature: id, ...(title === undefined ? {} : { title }), url: 'u' }
		: {
				seq: 2,
				at,
				kind,
				feature: id,
				...(title === undefined ? {} : { title }),
				why: 'check red'
			};

describe('renderBlock', () => {
	it('says what a build waits for in the place of its step', () => {
		const wait = {
			run: 'check',
			on: 'turn',
			ahead: 2,
			since: iso(9, 20),
			words: 'Waiting to run the check, 2 ahead'
		} as const;
		const lines = render(view(status(building({ wait }))));
		expect(lines.join('\n')).toContain('Waiting to run the check, 2 ahead');
		expect(lines.join('\n')).not.toContain('round 1/3');
	});

	it('shows a build: header, Feature with elapsed and cost, Ticket progress, newest session line, today', () => {
		const s = status(building(), {
			queue: [
				{ id: '275', title: 'Saved filters' },
				{ id: '281', title: 'CSV export' }
			],
			waitingOnYou: {
				trackerCannotList: false,
				items: [{ kind: 'feature', id: '268', title: 'Webhook retries', why: 'needs info' }]
			}
		});
		const lines = render(
			view(s, {
				tail: ['Read a.ts', 'run npm run check'],
				featureCostUsd: 1.18,
				builtToday: 5,
				completed: [
					{ event: done('failed', iso(8, 12), undefined, '249'), costUsd: 0 },
					{ event: done('pull', iso(8, 47), 'Search box', '254'), costUsd: 1.61 },
					{ event: done('pull', iso(9, 21), 'Dark mode', '259'), costUsd: 2.04 }
				]
			})
		);
		expect(lines).toEqual([
			'nightjar  o/app  ·  watching',
			'',
			'● #272 Custom views                                              12m 04s   $1.18',
			'  Ticket #3 (3/5)  build, round 1/3',
			'  ████████████████░░░░░░░░░░░░░░░░░░░░░░░░',
			'  ▸ run npm run check',
			'',
			'Today   $3.42 / $8  ████████░░░░░░░░░░░░  5 Tickets built',
			'',
			'Queue           #275 Saved filters   #281 CSV export',
			'Waiting on you  #268 Webhook retries: needs info',
			'',
			'Recent',
			'  ✓ 09:21  #259 Dark mode   draft PR  $2.04',
			'  ✓ 08:47  #254 Search box  draft PR  $1.61',
			'  ✗ 08:12  #249             check red'
		]);
	});

	it('counts down to the next poll while idle, and from the time it is given', () => {
		const idle = status({ kind: 'idle', nextPollAt: iso(9, 31, 12) });
		expect(render(view(idle))[0]).toBe('nightjar  o/app  ·  idle  ·  next poll 1:12');
		const later = renderBlock(view(idle), {
			repo: 'o/app',
			width: 80,
			now: new Date(2026, 9, 30, 9, 30, 30),
			line: null
		});
		expect(later[0]).toBe('nightjar  o/app  ·  idle  ·  next poll 0:42');
	});

	it('says paused with why, stopped for a dead run whatever it was doing, and off for no run yet', () => {
		const paused = status({ kind: 'paused', why: 'daily limit', until: iso(10, 0) });
		expect(render(view(paused))[0]).toBe(
			'nightjar  o/app  ·  paused: daily limit  ·  next poll 30:00'
		);
		const lines = render(view(status(building()), { stopped: true }));
		expect(lines[0]).toBe('nightjar  o/app  ·  stopped');
		expect(lines.some((l) => l.startsWith('●'))).toBe(false);
		expect(render(view(null))[0]).toBe('nightjar  o/app  ·  no run yet');
	});

	it('says under --watch whose limit a Pause is on and each command whole, over as many lines as it takes', () => {
		const known = (email: string) => ({ kind: 'known', email, organization: null }) as const;
		const paused = (limit: 'usage' | 'daily') =>
			status(
				{ kind: 'paused', why: 'x', until: iso(10, 0), limit },
				{
					watching: true,
					pauseAccount: {
						account: known('ann@work.example'),
						profiles: [{ name: 'personal', account: known('ann@home.example'), pausedUntil: null }]
					}
				}
			);
		const lines = render(view(paused('usage')), 50);
		const from = lines.indexOf('') + 1;
		expect(lines.slice(from, lines.indexOf('', from))).toEqual([
			"This is ann@work.example's limit. To go on now,",
			'stop this run and start it on another account:',
			'  nightjar --watch --profile personal',
			'  (ann@home.example)'
		]);
		for (const l of lines) expect(Array.from(l).length).toBeLessThanOrEqual(50);
		expect(render(view(paused('daily'))).join('\n')).not.toContain('ann@');
	});

	it('hides the Queue and Waiting on you of a stopped or off run, as the web UI does', () => {
		const stale = {
			queue: [{ id: '275', title: 'Saved filters' }],
			waitingOnYou: {
				trackerCannotList: false,
				items: [{ kind: 'feature' as const, id: '268', title: 'Retries', why: 'needs info' }]
			}
		};
		const idle: Doing = { kind: 'idle', nextPollAt: iso(9, 31) };
		const dead = render(view(status(idle, stale), { stopped: true }));
		const off = render(view(status({ kind: 'off' }, stale)));
		for (const lines of [dead, off]) {
			expect(lines.some((l) => l.startsWith('Queue'))).toBe(false);
			expect(lines.some((l) => l.startsWith('Waiting on you'))).toBe(false);
			expect(lines.some((l) => l.startsWith('Today'))).toBe(true);
		}
	});

	it("counts the Feature's elapsed time from its start, not the step's", () => {
		const lines = render(
			view(status(building({ featureStartedAt: iso(9, 0), startedAt: iso(9, 29) })))
		);
		expect(lines[2]).toMatch(/30m 00s/);
	});

	describe('several builds', () => {
		const first = building({ feature: '12', title: 'First', session: 'a' });
		const second = building({
			feature: '15',
			title: 'Second',
			session: 'b',
			startedAt: iso(9, 25)
		});
		const several = (more: Partial<Status> = {}) =>
			status(first, { run: 'building', builds: [first, second], ...more });
		const two = (more: Partial<FactoryView> = {}) =>
			view(several(), {
				builds: [
					{ build: first, tail: ['first one', 'first newest'], costUsd: 1.5 },
					{ build: second, tail: ['second newest'], costUsd: 0.25 }
				],
				...more
			});

		it('shows a panel per build, oldest first, each with its own cost and newest Session line', () => {
			const lines = render(two());
			const at12 = lines.findIndex((l) => l.startsWith('● #12 First'));
			const at15 = lines.findIndex((l) => l.startsWith('● #15 Second'));
			expect(at12).toBeGreaterThan(0);
			expect(at15).toBeGreaterThan(at12);
			expect(lines[at12]).toMatch(/\$1\.50$/);
			expect(lines[at15]).toMatch(/\$0\.25$/);
			expect(lines.slice(at12, at15)).toContain('  ▸ first newest');
			expect(lines.slice(at12, at15)).not.toContain('  ▸ second newest');
			expect(lines.slice(at15)).toContain('  ▸ second newest');
		});

		it("says a paused run's running builds are finishing", () => {
			const pause = { why: 'plan usage limit', until: iso(10, 0) };
			const lines = render(two({ status: several({ run: 'paused', pause }) }));
			expect(lines[0]).toBe('nightjar  o/app  ·  paused: plan usage limit  ·  next poll 30:00');
			expect(lines.filter((l) => l.startsWith('  finishing: '))).toHaveLength(2);
			expect(render(two()).some((l) => l.includes('finishing'))).toBe(false);
		});

		it('shows one panel for an older file that has no builds', () => {
			const lines = render(view(status(building()), { tail: ['old tail'] }));
			expect(lines.filter((l) => l.startsWith('●'))).toHaveLength(1);
			expect(lines).toContain('  ▸ old tail');
		});
	});

	it('says under --watch that the next poll comes after the Feature being built', () => {
		expect(render(view(status(building(), { watching: true })))[0]).toBe(
			'nightjar  o/app  ·  watching  ·  next poll after #272'
		);
		expect(render(view(status(building())))[0]).toBe('nightjar  o/app  ·  watching');
	});

	it('says what an older status.json or a Tracker without waitingOn cannot show', () => {
		const old = render(view(status({ kind: 'idle', nextPollAt: iso(9, 31) })));
		expect(old).toContain('Queue           not read yet');
		expect(old).toContain('Waiting on you  not read yet');
		const cannot = status(
			{ kind: 'idle', nextPollAt: iso(9, 31) },
			{ queue: [], waitingOnYou: { items: [], trackerCannotList: true } }
		);
		const lines = render(view(cannot));
		expect(lines).toContain('Queue           empty');
		expect(lines).toContain('Waiting on you  not available from this Tracker');
		const none = status(
			{ kind: 'idle', nextPollAt: iso(9, 31) },
			{ queue: [], waitingOnYou: { items: [], trackerCannotList: false } }
		);
		expect(render(view(none))).toContain('Waiting on you  nothing');
		// with no waitingOn the current Feature's Tickets still show, beside the note
		const tickets = status(
			{ kind: 'idle', nextPollAt: iso(9, 31) },
			{
				queue: [],
				waitingOnYou: {
					items: [{ kind: 'ticket', id: '4', title: 'Copy', why: 'needs info' }],
					trackerCannotList: true
				}
			}
		);
		expect(render(view(tickets))).toContain(
			'Waiting on you  #4 Copy: needs info   not available from this Tracker'
		);
	});

	it('says a Session is tried again after a passing fault', () => {
		const again = render(view(status(building({ retry: { attempt: 2, of: 3 } }))));
		expect(again).toContain(
			'  Ticket #3 (3/5)  build, round 1/3, retrying after a passing fault, try 2 of 3'
		);
	});

	it('shows only the step when there is no Ticket list, and the step alone during review', () => {
		const old = render(view(status(building({ tickets: undefined }))));
		expect(old).toContain('  build, round 1/3');
		expect(old.some((l) => l.includes('█') && !l.startsWith('Today'))).toBe(false);
		const review = render(
			view(status(building({ ticket: null, step: 'review', round: null, rounds: null })))
		);
		expect(review).toContain('  2/5 Tickets built  review');
	});

	it('shows a Pull-check fix round as one, with its round of the pull request, and no Ticket progress', () => {
		const fix = render(
			view(
				status(
					building({
						ticket: null,
						step: 'pullChecks',
						round: 1,
						rounds: 2,
						session: 's2',
						tickets: undefined
					})
				),
				{ featureCostUsd: 1 }
			)
		);
		expect(fix).toContain('  Pull-check fix, round 1/2');
		expect(fix.join('\n')).not.toContain('pullChecks');
		expect(fix.find((l) => l.startsWith('● '))).toMatch(/^● #272 Custom views\s+.*\$1\.00$/);
	});

	it('shows a Conflict fix as one, with its round of the limit, and no Ticket progress', () => {
		const fix = render(
			view(
				status(
					building({
						ticket: null,
						step: 'conflicts',
						round: 1,
						rounds: 3,
						session: 's2',
						tickets: undefined
					})
				),
				{ featureCostUsd: 1 }
			)
		);
		expect(fix).toContain('  Conflict fix, round 1/3');
		expect(fix.join('\n')).not.toContain('conflicts');
	});

	it('shows a Feedback round as one, with its fix round', () => {
		const round = (r: number | null) =>
			render(
				view(
					status(
						building({ ticket: null, step: 'feedback', round: r, rounds: r === null ? null : 3 })
					)
				)
			);
		expect(round(null).join('\n')).toContain('Feedback round');
		expect(round(2)).toContainEqual(expect.stringContaining('Feedback round, round 2/3'));
		expect(round(null).join('\n')).not.toContain('feedback');
	});

	it("shows a Review round as one, round N of the build's Review rounds, and no Ticket progress", () => {
		const lines = render(
			view(
				status(
					building({
						ticket: null,
						step: 'reviewRound',
						round: 2,
						rounds: 2,
						tickets: undefined
					})
				)
			)
		);
		expect(lines).toContainEqual(expect.stringContaining('Review round, round 2/2'));
		expect(lines.join('\n')).not.toContain('reviewRound');
	});

	it('shows the newest say() line at the foot, and holds every line to the width', () => {
		const lines = render(
			view(status(building()), { tail: ['x'.repeat(200)] }),
			40,
			'nightjar: #272 failed: ' + 'y'.repeat(100)
		);
		expect(lines.at(-1)).toMatch(/^nightjar: #272 failed: y+…$/);
		for (const l of lines) expect(Array.from(l).length).toBeLessThanOrEqual(40);
	});
});
