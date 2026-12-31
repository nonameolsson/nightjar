// A client's read of the run state, over frozen .factory/ fixtures in src/run.fixtures/. A fixture, once written, is never edited: one that reads differently is a breaking change for a client (docs/adr/0015).
import {
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { statusFile } from './fakes/status.js';
import {
	causeWords,
	readRun,
	runBanners,
	overageWords,
	pauseWords,
	warningWords,
	watchRun,
	type BusySlot,
	type CauseAct,
	type ClaudeAccount,
	type RunRead,
	type RunView,
	type RunWatch
} from './run.js';

const FIXTURES = join(import.meta.dirname, 'run.fixtures');
const now = () => new Date('2026-11-30T11:55:00.000Z');
const live = () => true;
const dead = () => false;

const roots: string[] = [];
// The Claude login a read looks at: an empty folder of the spec's own, so the machine's own login and its Pause never reach a read. `CLAUDE_CONFIG_DIR` names the login, and `XDG_CONFIG_HOME` keeps the person's own config.json (which may pick a profile) out of it.
let login = '';
beforeEach(() => {
	login = mkdtempSync(join(tmpdir(), 'nightjar-login-'));
	roots.push(login);
	vi.stubEnv('CLAUDE_CONFIG_DIR', login);
	vi.stubEnv('XDG_CONFIG_HOME', login);
});
afterEach(() => {
	vi.unstubAllEnvs();
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

// A repo root holding the fixture; its factory/ becomes .factory/, which .gitignore keeps out of the repo under its own name.
function fixture(name: string): string {
	const root = mkdtempSync(join(tmpdir(), 'nightjar-run-'));
	roots.push(root);
	cpSync(join(FIXTURES, name), root, { recursive: true });
	if (existsSync(join(root, 'factory'))) renameSync(join(root, 'factory'), join(root, '.factory'));
	return root;
}

function supported(read: RunRead): RunView {
	if (!read.supported) throw new Error(`read as unsupported format ${String(read.format)}`);
	return read;
}

const DEFAULT_SIGNALS = {
	go: 'factory-go',
	ready: 'ready-for-agent',
	working: 'agent-working',
	needsInfo: 'needs-info',
	human: 'ready-for-human',
	explore: 'factory-explore'
};

const github = (workflows: string[] = []) => ({
	ok: true,
	signals: DEFAULT_SIGNALS,
	trackerKind: 'github',
	featureType: null,
	organization: null,
	project: null,
	workflows
});

// the configuration of the fixture `never`
const NEVER_CONFIGURATION = {
	...github(['bug', 'docs']),
	signals: { ...DEFAULT_SIGNALS, go: 'build-it' }
};

describe('readRun', () => {
	it('reads a repo with no status.json as a run that never started, its configuration resolved with defaults', () => {
		expect(readRun(fixture('never'), { alive: live, now })).toEqual({
			supported: true,
			format: 1,
			run: { state: 'never' },
			slots: null,
			busySlots: [],
			spend: { todayUsd: 0, dailyUsd: null, ticketsBuiltToday: 0, medianTicketMs: null },
			completed: [],
			builds: [],
			configuration: NEVER_CONFIGURATION,
			trackerAccount: null,
			claudeAccount: null,
			warnings: [],
			loginPause: null,
			pool: [],
			usageReserve: null,
			useOverage: false,
			spendingOverage: null,
			settingsFault: null
		});
	});

	it('reads a status.json without a format as format 1, with its spend and completed builds', () => {
		expect(readRun(fixture('format-1-without-field'), { alive: live, now })).toEqual({
			supported: true,
			format: 1,
			run: { state: 'idle', wroteAt: '2026-11-30T11:50:00.000Z' },
			slots: null,
			busySlots: [],
			spend: { todayUsd: 3.5, dailyUsd: 60, ticketsBuiltToday: 2, medianTicketMs: 390_000 },
			completed: [
				{
					feature: { id: '7', title: 'Dark mode' },
					outcome: { kind: 'pull', url: 'https://github.com/o/app/pull/12' },
					finishedAt: '2026-11-30T11:40:00.000Z',
					costUsd: 3,
					tickets: { built: 2, total: 3 }
				},
				{
					feature: { id: '9', title: 'Export to CSV' },
					outcome: { kind: 'failed', why: 'the check failed after 3 fix rounds' },
					finishedAt: '2026-11-30T11:45:00.000Z',
					costUsd: 0.5,
					tickets: { built: 0, total: null }
				}
			],
			builds: [],
			configuration: github(),
			trackerAccount: null,
			claudeAccount: null,
			warnings: [],
			loginPause: null,
			pool: [],
			usageReserve: null,
			useOverage: false,
			spendingOverage: null,
			settingsFault: null
		});
	});

	it('reads a format 1 status.json with its number of Slots', () => {
		expect(readRun(fixture('format-1-with-slots'), { alive: live, now })).toEqual({
			supported: true,
			format: 1,
			run: { state: 'idle', wroteAt: '2026-11-30T11:50:00.000Z' },
			slots: 3,
			busySlots: [],
			spend: { todayUsd: 1.5, dailyUsd: 60, ticketsBuiltToday: 0, medianTicketMs: null },
			completed: [],
			builds: [],
			configuration: github(),
			trackerAccount: null,
			claudeAccount: null,
			warnings: [],
			loginPause: null,
			pool: [],
			usageReserve: null,
			useOverage: false,
			spendingOverage: null,
			settingsFault: null
		});
	});

	it("reads a format 2 status.json with the repo's Builds, from its Logbooks, its ledger and its Queue: one ended in a draft, one failed, and the Feature that failed Queued again", () => {
		const read = supported(readRun(fixture('format-2-with-builds'), { alive: live, now }));
		expect(read.format).toBe(2);
		expect(read.builds).toEqual([
			{
				feature: { id: '7', title: null },
				kind: 'build',
				state: 'draftOpened',
				nth: 1,
				startedAt: '2026-11-30T10:00:00.000Z',
				durationMs: 2_400_000,
				costUsd: 3,
				base: 'main',
				branch: 'factory/7-dark-mode',
				lastStep: null,
				reason: null,
				pullUrl: 'https://github.com/o/app/pull/12'
			},
			{
				feature: { id: '9', title: 'Export to CSV' },
				kind: 'build',
				state: 'failed',
				nth: 1,
				startedAt: '2026-11-30T11:00:00.000Z',
				durationMs: 720_000,
				costUsd: 0.5,
				base: 'main',
				branch: 'factory/9-export-to-csv',
				lastStep: null,
				reason: 'the check failed after 3 fix rounds',
				pullUrl: null
			},
			{
				feature: { id: '9', title: 'Export to CSV' },
				kind: 'build',
				state: 'queued',
				nth: 2,
				startedAt: null,
				durationMs: null,
				costUsd: 0,
				base: 'main',
				branch: 'factory/9-export-to-csv',
				lastStep: null,
				reason: null,
				pullUrl: null
			}
		]);
	});

	it('gives every step a handed back Build asks, in order, one step of its Cause where the hand-back recorded none, and none for a Build that was not handed back', () => {
		const read = supported(readRun(fixture('handed-back-steps'), { alive: live, now }));
		expect(read.builds.map((b) => [b.feature.id, b.state, b.handBackSteps])).toEqual([
			[
				'21',
				'handedBack',
				[
					{ cause: 'review', issues: [0] },
					{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'abc123' }] }
				]
			],
			['22', 'handedBack', [{ cause: 'tripwire' }]]
		]);
		const drafted = supported(readRun(fixture('format-2-with-builds'), { alive: live, now }));
		expect(drafted.builds[0]).not.toHaveProperty('handBackSteps');
	});

	it('reads a Build a Pause ended as paused, with why, never as stopped', () => {
		const read = supported(readRun(fixture('paused-build'), { alive: live, now }));
		expect(read.format).toBe(2);
		expect(read.builds).toEqual([
			{
				feature: { id: '12', title: null },
				kind: 'build',
				state: 'paused',
				nth: 1,
				startedAt: '2026-11-30T10:00:00.000Z',
				durationMs: 1_200_000,
				costUsd: 1.25,
				base: 'main',
				branch: 'factory/12-billing',
				lastStep: null,
				reason: "today's spend reached the daily limit",
				pullUrl: null
			}
		]);
	});

	it('reads a Conflict fix a person stopped as stopped, and leaves the build that opened the draft as it ended', () => {
		const read = supported(readRun(fixture('stopped-conflict-fix'), { alive: live, now }));
		expect(read.format).toBe(2);
		expect(read.builds).toEqual([
			{
				feature: { id: '14', title: null },
				kind: 'build',
				state: 'draftOpened',
				nth: 1,
				startedAt: '2026-11-30T09:00:00.000Z',
				durationMs: 1_800_000,
				costUsd: 2,
				base: 'main',
				branch: 'factory/14-search',
				lastStep: null,
				reason: null,
				pullUrl: 'https://github.com/o/app/pull/14'
			},
			{
				feature: { id: '14', title: null },
				kind: 'conflictFix',
				state: 'stopped',
				nth: 2,
				startedAt: '2026-11-30T10:30:00.000Z',
				durationMs: 600_000,
				costUsd: 0.75,
				conflictUsd: 0.75,
				conflictFix: { gaveUp: false, conflicting: ['src/search.ts'] },
				base: 'main',
				branch: 'factory/14-search',
				lastStep: null,
				reason: 'stopped by a person',
				pullUrl: 'https://github.com/o/app/pull/14'
			}
		]);
	});

	it('reads a Build in a Slot as Building, with no duration that the clock would change, so watchRun settles', () => {
		const read = supported(readRun(fixture('busy-slots'), { alive: live, now }));
		const building = read.builds.find((b) => b.feature.id === '103');
		expect(building).toMatchObject({ kind: 'build', state: 'building', durationMs: null });
		expect(read.builds.find((b) => b.feature.id === '108')).toMatchObject({
			kind: 'pullCheckFix',
			state: 'building'
		});
		expect(read.builds.find((b) => b.feature.id === '110')).toMatchObject({
			kind: 'feedbackRound',
			state: 'building'
		});
	});

	it('still reads format 1 when a later Nightjar adds a field to the file', () => {
		const read = supported(readRun(fixture('format-1-extra-field'), { alive: live, now }));
		expect(read.format).toBe(1);
		expect(read.slots).toBe(2);
		expect(read.run).toEqual({ state: 'idle', wroteAt: '2026-11-30T11:50:00.000Z' });
	});

	it('reads a run whose process died as stopped, with no busy Slot, whatever its file last said', () => {
		const root = fixture('dead-pid');
		const read = supported(readRun(root, { alive: dead, now }));
		expect(read.run).toEqual({ state: 'stopped', wroteAt: '2026-11-30T11:30:00.000Z' });
		expect(read.busySlots).toEqual([]);
		// the same file with its process alive is a run building
		const alive = supported(readRun(root, { alive: live, now }));
		expect(alive.run).toEqual({ state: 'building', wroteAt: '2026-11-30T11:30:00.000Z' });
		expect(alive.busySlots.map((s) => s.feature)).toEqual([{ id: '3', title: 'Search' }]);
	});

	it('reads why a run is paused and until when, from an older file whose doing is the pause', () => {
		const read = supported(readRun(fixture('paused'), { alive: live, now }));
		expect(read.run).toEqual({
			state: 'paused',
			wroteAt: '2026-11-30T11:50:00.000Z',
			pause: {
				why: "today's spend reached the daily limit",
				until: '2026-12-01T00:00:00.000Z',
				// the file is from before Nightjar wrote the Pause as data: none of it is known
				limit: null,
				window: null,
				fill: null,
				reset: null,
				work: null
			}
		});
		expect(read.spend).toMatchObject({ todayUsd: 60.25, dailyUsd: 60 });
	});

	describe('a Pause as data, with each limit', () => {
		const pauseOf = (name: string) => {
			const { run } = supported(readRun(fixture(name), { alive: live, now }));
			if (run.state !== 'paused') throw new Error(`${name} reads as ${run.state}`);
			return run.pause;
		};

		it('reads a Pause on the daily limit, with no window and no reset of its own', () => {
			expect(pauseOf('paused-daily')).toEqual({
				why: "today's estimated spend, $60.25, reached the daily limit of $60.00",
				until: '2026-12-01T00:00:00.000Z',
				limit: 'daily',
				window: null,
				fill: null,
				reset: null,
				work: { feature: '7', ticket: null, kept: true }
			});
		});

		it("reads a Pause on Claude's usage limit, with its window, its fill, its reset and the work set aside", () => {
			const pause = pauseOf('paused-usage');
			expect(pause).toMatchObject({
				until: '2026-11-30T14:50:00.000Z',
				limit: 'usage',
				window: 'fiveHour',
				fill: 100,
				reset: '2026-11-30T14:50:00.000Z',
				work: { feature: '7', ticket: '9', kept: false }
			});
			expect(pause.why).toContain("Claude's five-hour usage limit was reached");
		});

		it('reads a Pause on a Usage reserve, on the weekly window, which goes on days later', () => {
			expect(pauseOf('paused-reserve')).toMatchObject({
				until: '2026-12-03T09:00:00.000Z',
				limit: 'reserve',
				window: 'weekly',
				fill: 80,
				reset: '2026-12-03T09:00:00.000Z',
				work: null
			});
		});

		it('reads the Usage reserve a run keeps, and what it keeps on a Pause on it, as data', () => {
			expect(pauseOf('paused-reserve-kept')).toMatchObject({
				until: '2026-12-03T09:00:00.000Z',
				limit: 'reserve',
				window: 'weekly',
				fill: 80,
				reserve: 20,
				reset: '2026-12-03T09:00:00.000Z'
			});
			expect(
				supported(readRun(fixture('paused-reserve-kept'), { alive: live, now })).usageReserve
			).toBe(20);
			// a file from before the reserve, and a run that keeps none, read as none
			expect(
				supported(readRun(fixture('paused-reserve'), { alive: live, now })).usageReserve
			).toBeNull();
		});

		it('reads a Pause on paid overage, whose reset is not known', () => {
			expect(pauseOf('paused-overage')).toMatchObject({
				until: null,
				limit: 'overage',
				window: null,
				fill: null,
				reset: null,
				work: { feature: '7', ticket: '9', kept: true }
			});
		});

		it("says each Pause in Nightjar's words from its data, with the time counted from the client's clock", () => {
			const at = new Date('2026-11-30T11:55:00.000Z');
			const data = (name: string) => {
				const { why: _why, until: _until, limit, ...rest } = pauseOf(name);
				if (limit === null) throw new Error(`${name} names no limit`);
				return { limit, ...rest };
			};
			const usage = pauseWords(data('paused-usage'), at, 'UTC');
			expect(usage).toBe(
				"Claude's five-hour usage limit was reached. It is your Claude login's, so your own use of Claude spends against it too. It resets at 14:50 (in 2 h 55 min), and the run goes on then. Feature #7, Ticket #9 was in flight; its work was set aside and the Ticket is built again."
			);
			// a file from before Nightjar wrote the reserve says what it knows, never a number it does not have
			expect(pauseWords(data('paused-reserve'), at, 'UTC')).toBe(
				'Your weekly usage is at 80%, you keep the rest: that is your Usage reserve. Nightjar starts no new work until the window resets, so the rest stays yours. It resets at Thu 3 Dec 09:00 (in 2 days 21 h), and the run goes on then.'
			);
			expect(pauseWords(data('paused-reserve-kept'), at, 'UTC')).toBe(
				'Your weekly usage is at 80%, you keep 20%: that is your Usage reserve. Nightjar starts no new work until the window resets, so the rest stays yours. It resets at Thu 3 Dec 09:00 (in 2 days 21 h), and the run goes on then.'
			);
			expect(pauseWords(data('paused-overage'), at, 'UTC')).toBe(
				"Your Claude login's plan limit is used up, and going on would spend past your plan into paid overage, which is billed. Nightjar pauses instead; set useOverage to true in your own config to allow it. It is your Claude login's, so your own use of Claude spends against it too. The limit did not say when it resets, so Nightjar looks again later. Feature #7, Ticket #9 was in flight; its work is kept."
			);
			expect(pauseWords(data('paused-daily'), at, 'UTC')).toContain(
				'Your daily limit for this repo was reached.'
			);
		});

		it("reads a Pause on the daily limit with its amount and its reset, the person's local midnight, and says it as a usage limit's", () => {
			const pause = pauseOf('paused-daily-midnight');
			expect(pause).toMatchObject({
				until: '2026-12-01T00:00:00.000Z',
				limit: 'daily',
				window: null,
				fill: null,
				usd: 60,
				reset: '2026-12-01T00:00:00.000Z'
			});
			const { why: _why, until: _until, limit, ...rest } = pause;
			if (limit === null) throw new Error('names no limit');
			const words = pauseWords({ limit, ...rest }, new Date('2026-11-30T11:50:00.000Z'), 'UTC');
			expect(words).toContain('Your daily limit for this repo, $60.00, was reached.');
			expect(words).toContain(
				'It resets at Tue 1 Dec 00:00 (in 12 h 10 min), and the run goes on then.'
			);
		});
	});

	describe('the warning before a limit', () => {
		it('reads the latest warning of each window, with the time it was read, and leaves out one that is no reading', () => {
			const read = supported(readRun(fixture('with-warnings'), { alive: live, now }));
			expect(read.warnings).toEqual([
				{ window: 'fiveHour', fill: 87, resetsAt: 1796050800, readAt: '2026-11-30T11:45:00.000Z' },
				{ window: 'weekly', fill: 91, resetsAt: 1796374800, readAt: '2026-11-30T11:40:00.000Z' }
			]);
		});

		it('says a warning in words, with its fill, its reset and how old the reading is', () => {
			const [warning] = supported(readRun(fixture('with-warnings'), { alive: live, now })).warnings;
			if (warning === undefined) throw new Error('no warning read');
			const words = warningWords(warning, new Date('2026-11-30T11:55:00.000Z'), 'UTC');
			expect(words).toBe(
				"Claude's five-hour usage limit is 87% used, resets at 15:00; read 10 min ago."
			);
		});

		it('reads no warnings from a file that has none', () => {
			expect(supported(readRun(fixture('paused-usage'), { alive: live, now })).warnings).toEqual(
				[]
			);
		});
	});

	describe('spending past the plan, which useOverage allows', () => {
		const at = new Date('2026-11-30T11:55:00.000Z');

		it('reads that the person allows overage and the latest reading of the run spending past the plan, as data', () => {
			const read = supported(readRun(fixture('spending-overage'), { alive: live, now }));
			expect(read.useOverage).toBe(true);
			expect(read.spendingOverage).toEqual({
				window: 'fiveHour',
				fill: 100,
				resetsAt: 1796050800,
				readAt: '2026-11-30T11:45:00.000Z'
			});
		});

		it('says it as a warning banner, in the words overageWords gives', () => {
			const read = supported(readRun(fixture('spending-overage'), { alive: live, now }));
			expect(runBanners(read, at, 'UTC')).toEqual([
				{
					kind: 'warning',
					overage: true,
					text: "Spending past your plan into paid overage, as useOverage in your own config allows. Claude's five-hour usage limit resets at 15:00. Read 10 min ago."
				}
			]);
			if (read.spendingOverage === null) throw new Error('no reading');
			expect(runBanners(read, at, 'UTC')[0]?.text).toBe(
				overageWords(read.spendingOverage, at, 'UTC')
			);
		});

		it('stops saying it once the window it moved past has reset, or the run has stopped', () => {
			const read = supported(readRun(fixture('spending-overage'), { alive: live, now }));
			expect(runBanners(read, new Date('2026-11-30T15:30:00.000Z'), 'UTC')).toEqual([]);
			const stopped = supported(readRun(fixture('spending-overage'), { alive: dead, now }));
			expect(stopped.spendingOverage).toBeNull();
			expect(runBanners(stopped, at, 'UTC')).toEqual([]);
		});

		it('reads none from a run that does not allow overage', () => {
			const read = supported(readRun(fixture('paused-usage'), { alive: live, now }));
			expect(read.useOverage).toBe(false);
			expect(read.spendingOverage).toBeNull();
		});
	});

	it('reads why the person’s settings do not load while a run goes on, and none once the run has stopped', () => {
		const root = fixture('never');
		const settingsFault = 'config.json: dailyUsd: a dollar amount above 0';
		statusFile(root, { settingsFault });
		const read = supported(readRun(root, { alive: live, now }));
		expect(read.settingsFault).toBe(settingsFault);
		expect(runBanners(read, now(), 'UTC')).toMatchObject([{ kind: 'warning', settings: true }]);
		expect(supported(readRun(root, { alive: dead, now })).settingsFault).toBeNull();
	});

	describe('what a run says first, as banners', () => {
		const at = new Date('2026-11-30T11:55:00.000Z');
		const banners = (name: string, when = at) =>
			runBanners(supported(readRun(fixture(name), { alive: live, now })), when, 'UTC');

		it('says a Pause in its words, counted from the client’s clock, and no warning where none stands', () => {
			const [pause, ...rest] = banners('paused-usage');
			expect(pause?.kind).toBe('pause');
			expect(pause?.text).toContain(
				"Claude's five-hour usage limit was reached. It is your Claude login's, so your own use of Claude spends against it too. It resets at 14:50 (in 2 h 55 min), and the run goes on then."
			);
			expect(pause?.text).toContain('Feature #7, Ticket #9 was in flight');
			expect(rest).toEqual([]);
		});

		it('says each warning in its words, with its fill, its reset and how old the reading is', () => {
			expect(banners('with-warnings')).toEqual([
				{
					kind: 'warning',
					text: "Claude's five-hour usage limit is 87% used, resets at 15:00; read 10 min ago."
				},
				{
					kind: 'warning',
					text: "Claude's weekly usage limit is 91% used, resets at Fri 4 Dec 09:00; read 15 min ago."
				}
			]);
		});

		it('leaves out the warning of a window that has reset since it was read', () => {
			const later = new Date('2026-11-30T15:30:00.000Z');
			const [only, ...rest] = banners('with-warnings', later);
			expect(only?.text).toContain("Claude's weekly usage limit is 91% used");
			expect(rest).toEqual([]);
		});

		it('puts the Pause before the warnings', () => {
			const paused = supported(readRun(fixture('paused-usage'), { alive: live, now }));
			const warned = supported(readRun(fixture('with-warnings'), { alive: live, now }));
			const kinds = runBanners({ run: paused.run, warnings: warned.warnings }, at, 'UTC').map(
				(b) => b.kind
			);
			// the Pause is of the five-hour window, so only the weekly warning is left
			expect(kinds).toEqual(['pause', 'warning']);
		});

		it('says nothing while nothing is paused and no warning stands, and nothing of a Pause once the run has stopped', () => {
			expect(banners('never')).toEqual([]);
			expect(banners('paused-usage')).not.toEqual([]);
			const stopped = supported(readRun(fixture('paused-usage'), { alive: dead, now }));
			expect(runBanners(stopped, at, 'UTC')).toEqual([]);
		});

		it('says a Pause that is no limit’s in the words the run gave, with when it goes on', () => {
			const run = {
				state: 'paused',
				wroteAt: '2026-11-30T11:50:00.000Z',
				pause: {
					why: 'the session billed an API key',
					until: '2026-11-30T14:50:00.000Z',
					limit: null,
					window: null,
					fill: null,
					reset: null,
					work: null
				}
			} as const;
			expect(runBanners({ run, warnings: [] }, at, 'UTC')).toEqual([
				{
					kind: 'pause',
					text: 'the session billed an API key. The run goes on at 14:50 (in 2 h 55 min).'
				}
			]);
		});
	});

	it('reads a factory.json with a fault as that fault, in Nightjar words, and still reads the run', () => {
		const read = supported(readRun(fixture('config-fault'), { alive: live, now }));
		expect(read.configuration).toEqual({
			ok: false,
			fault: 'factory.json: check: missing: name the command that checks the work'
		});
		expect(read.run).toEqual({ state: 'off', wroteAt: '2026-11-30T11:50:00.000Z' });
	});

	describe('several busy Slots', () => {
		const slots = () => supported(readRun(fixture('busy-slots'), { alive: live, now })).busySlots;
		const slot = (feature: string): BusySlot => {
			const found = slots().find((s) => s.feature.id === feature);
			if (found === undefined) throw new Error(`no Slot builds ${feature}`);
			return found;
		};

		it("names each Slot's kind of work in Nightjar's words, oldest first", () => {
			expect(slots().map((s) => [s.feature.id, s.kind])).toEqual([
				['101', 'setup'],
				['102', 'preflight'],
				['103', 'build'],
				['104', 'fixRound'],
				['105', 'stepRound'],
				['106', 'review'],
				['107', 'reviewRound'],
				['108', 'pullCheckFix'],
				['109', 'conflictFix'],
				['110', 'feedbackRound'],
				['111', 'proofRound']
			]);
		});

		it("gives a Slot's Feature and Ticket, its retry, when its Session started, its tail and its Feature's cost since it began", () => {
			expect(slot('103')).toEqual({
				feature: { id: '103', title: 'Sign-in form' },
				ticket: { id: '1031', title: 'Add the form' },
				kind: 'build',
				round: null,
				rounds: null,
				retry: { attempt: 2, of: 3 },
				login: null,
				sessionStartedAt: '2026-11-30T11:40:00.000Z',
				tail: ['Reading the sign-in form.', 'Adding the email field.'],
				featureCostUsd: 2
			});
		});

		it("gives a Slot's round of how many, and a Ticket the run named no title for", () => {
			expect(slot('104')).toEqual({
				feature: { id: '104', title: 'Profile' },
				ticket: { id: '1041', title: null },
				kind: 'fixRound',
				round: 2,
				rounds: 3,
				retry: null,
				login: null,
				sessionStartedAt: '2026-11-30T11:42:00.000Z',
				tail: [],
				featureCostUsd: 0.75
			});
			expect(slot('110')).toMatchObject({ feature: { id: '110', title: null }, ticket: null });
		});

		it("reads an Azure Boards repo's organization, project, Feature type, Signals and Workflows", () => {
			expect(readRun(fixture('busy-slots'), { alive: live, now }).configuration).toEqual({
				ok: true,
				signals: { ...DEFAULT_SIGNALS, needsInfo: 'waiting' },
				trackerKind: 'azure-devops',
				featureType: 'Epic',
				organization: 'org',
				project: 'app',
				workflows: ['design']
			});
		});
	});

	it('reads a format it does not know as unsupported, with the configuration', () => {
		const root = fixture('never');
		mkdirSync(join(root, '.factory'));
		writeFileSync(join(root, '.factory', 'status.json'), '{ "format": 3, "runs": [] }\n');
		expect(readRun(root, { alive: live, now })).toEqual({
			supported: false,
			format: 3,
			configuration: NEVER_CONFIGURATION,
			trackerAccount: null
		});
	});

	it('reads a format of a newer Nightjar as unsupported format N, with the configuration, whatever else the file holds', () => {
		expect(readRun(fixture('unknown-format'), { alive: live, now })).toEqual({
			supported: false,
			format: 7,
			configuration: { ...github(['bug']), signals: { ...DEFAULT_SIGNALS, go: 'ship-it' } },
			trackerAccount: null
		});
	});

	describe('the Tracker account the run is signed in as', () => {
		it('gives its name and id, with the run alive or stopped', () => {
			const root = fixture('with-account');
			const account = { name: 'ann', id: '1234567' };
			expect(supported(readRun(root, { alive: live, now })).trackerAccount).toEqual(account);
			// the last run's account stands while none is alive
			const stopped = supported(readRun(root, { alive: dead, now }));
			expect(stopped.run).toEqual({ state: 'stopped', wroteAt: '2026-11-30T11:50:00.000Z' });
			expect(stopped.trackerAccount).toEqual(account);
		});

		it("gives a null id and the name for a repo's own Adapter that gives only a name", () => {
			const read = supported(readRun(fixture('account-name-only'), { alive: live, now }));
			expect(read.trackerAccount).toEqual({ name: 'ann@contoso.com', id: null });
		});

		it('reads as null, never a fault, in a file from an older Nightjar', () => {
			for (const name of ['never', 'format-1-without-field', 'format-1-with-slots']) {
				const read = supported(readRun(fixture(name), { alive: live, now }));
				expect(read.trackerAccount, name).toBeNull();
			}
		});

		it('reads as null when the file holds one that is no account', () => {
			for (const written of ['"ann"', '{ "id": "1" }', '{ "name": "" }', '{ "name": 7 }', 'null']) {
				const root = fixture('never');
				mkdirSync(join(root, '.factory'));
				writeFileSync(
					join(root, '.factory', 'status.json'),
					`{ "format": 1, "trackerAccount": ${written} }\n`
				);
				expect(supported(readRun(root, { alive: live, now })).trackerAccount, written).toBeNull();
			}
		});

		it('reads an id that is no string as null, and keeps the name', () => {
			const root = fixture('never');
			mkdirSync(join(root, '.factory'));
			writeFileSync(
				join(root, '.factory', 'status.json'),
				'{ "format": 1, "trackerAccount": { "name": "ann", "id": 7 } }\n'
			);
			expect(supported(readRun(root, { alive: live, now })).trackerAccount).toEqual({
				name: 'ann',
				id: null
			});
		});

		it('is still given by the unsupported read of a format it does not know', () => {
			expect(readRun(fixture('unknown-format-with-account'), { alive: live, now })).toEqual({
				supported: false,
				format: 9,
				configuration: github(),
				trackerAccount: { name: 'ann', id: '1234567' }
			});
		});
	});

	describe('the Claude account the run’s Sessions bill', () => {
		// the fixture's status.json with a `claudeAccount` that is none written into it
		const broken = (claudeAccount: unknown) => {
			const root = fixture('with-account');
			const path = join(root, '.factory', 'status.json');
			const status = z
				.record(z.string(), z.unknown())
				.parse(JSON.parse(readFileSync(path, 'utf8')));
			writeFileSync(path, JSON.stringify({ ...status, claudeAccount }));
			return root;
		};

		it('gives what the run wrote, with the run alive or stopped', () => {
			const accounts: readonly ClaudeAccount[] = [
				{ kind: 'known', email: 'ann@work.example', organization: 'Acme' },
				{ kind: 'token' }
			];
			for (const claudeAccount of accounts) {
				const root = fixture('never');
				statusFile(root, { claudeAccount });
				for (const alive of [live, dead])
					expect(supported(readRun(root, { alive, now })).claudeAccount).toEqual(claudeAccount);
			}
		});

		it('reads as null, and the rest as it is, in a file without it or with one that is no account', () => {
			const roots = [
				fixture('with-account'),
				...['ann@work.example', { kind: 'known' }, { kind: 'known', email: '' }, 7, null].map(
					broken
				)
			];
			for (const root of roots) {
				const read = supported(readRun(root, { alive: live, now }));
				expect(read.claudeAccount).toBeNull();
				expect(read.run.state).toBe('off');
				expect(read.trackerAccount?.name).toBe('ann');
			}
		});
	});

	it('reads a format that is no number as unsupported format 0, never a throw', () => {
		const root = fixture('never');
		mkdirSync(join(root, '.factory'));
		writeFileSync(join(root, '.factory', 'status.json'), '{ "format": "two" }\n');
		expect(readRun(root, { alive: live, now })).toMatchObject({ supported: false, format: 0 });
	});

	it('never throws: a folder that is no repo reads as a run that never started, and the missing factory.json as a fault', () => {
		const root = join(tmpdir(), 'nightjar-run-nowhere', 'repo');
		const read = supported(readRun(root, { alive: live, now }));
		expect(read.run).toEqual({ state: 'never' });
		expect(read.configuration).toEqual({
			ok: false,
			fault: `no factory.json in ${root}; run \`nightjar init\` to write one`
		});
	});

	it('never throws on a status.json that is not JSON', () => {
		const root = fixture('never');
		mkdirSync(join(root, '.factory'));
		writeFileSync(join(root, '.factory', 'status.json'), '{ "at": ');
		expect(supported(readRun(root, { alive: live, now })).run).toEqual({ state: 'never' });
	});
});

// The Pause a login holds, as a run stores it in the login's config folder (docs/adr/0019).
const PAUSE_FILE = 'nightjar-pause.json';
const usagePause = (until: string) => ({
	limit: 'usage',
	window: 'fiveHour',
	fill: 100,
	reset: until,
	until,
	at: '2026-11-30T11:50:00.000Z'
});
const storePause = (folder: string, pause: Record<string, unknown>) =>
	writeFileSync(join(folder, PAUSE_FILE), `${JSON.stringify(pause)}\n`);

describe("the Claude login's Pause", () => {
	const at = new Date('2026-11-30T11:55:00.000Z');
	const READS = { alive: live, now };

	it('shows with no run going, in the words every surface says it in, for any repo on the login', () => {
		storePause(login, usagePause('2026-11-30T14:50:00.000Z'));
		const reads = [fixture('never'), fixture('format-1-with-slots')].map((root) =>
			supported(readRun(root, READS))
		);
		for (const read of reads) {
			expect(read.run.state).not.toBe('paused');
			expect(read.loginPause).toMatchObject({
				limit: 'usage',
				window: 'fiveHour',
				fill: 100,
				reset: '2026-11-30T14:50:00.000Z',
				until: '2026-11-30T14:50:00.000Z',
				work: null
			});
			expect(runBanners(read, at, 'UTC')).toEqual([
				{
					kind: 'pause',
					text: "Claude's five-hour usage limit was reached. It is your Claude login's, so your own use of Claude spends against it too. It resets at 14:50 (in 2 h 55 min), and the run goes on then."
				}
			]);
		}
		expect(reads[0]?.loginPause).toEqual(reads[1]?.loginPause);
	});

	it('shows a Pause on the Usage reserve with the reserve it keeps, in the words every surface says it in, and the day and time it goes on', () => {
		storePause(login, {
			limit: 'reserve',
			window: 'weekly',
			fill: 82,
			reserve: 20,
			reset: '2026-12-03T09:00:00.000Z',
			until: '2026-12-03T09:00:00.000Z',
			at: '2026-11-30T11:50:00.000Z'
		});
		const read = supported(readRun(fixture('never'), READS));
		expect(read.loginPause).toMatchObject({
			limit: 'reserve',
			window: 'weekly',
			fill: 82,
			reserve: 20,
			reset: '2026-12-03T09:00:00.000Z'
		});
		expect(runBanners(read, at, 'UTC')).toEqual([
			{
				kind: 'pause',
				text: 'Your weekly usage is at 82%, you keep 20%: that is your Usage reserve. Nightjar starts no new work until the window resets, so the rest stays yours. It resets at Thu 3 Dec 09:00 (in 2 days 21 h), and the run goes on then.'
			}
		]);
	});

	it("is another login's no Pause", () => {
		storePause(login, usagePause('2026-11-30T14:50:00.000Z'));
		const other = mkdtempSync(join(tmpdir(), 'nightjar-other-login-'));
		roots.push(other);
		const read = supported(
			readRun(fixture('never'), { ...READS, env: { CLAUDE_CONFIG_DIR: other } })
		);
		expect(read.loginPause).toBeNull();
	});

	it('is forgotten once its reset has passed', () => {
		storePause(login, usagePause('2026-11-30T11:54:59.000Z'));
		const read = supported(readRun(fixture('never'), READS));
		expect(read.loginPause).toBeNull();
		expect(runBanners(read, at, 'UTC')).toEqual([]);
	});

	it('reads a file that is no Pause as none, never a fault', () => {
		writeFileSync(join(login, PAUSE_FILE), '{ "limit": ');
		expect(supported(readRun(fixture('never'), READS)).loginPause).toBeNull();
		storePause(login, { limit: 'daily', until: '2026-11-30T14:50:00.000Z' });
		expect(supported(readRun(fixture('never'), READS)).loginPause).toBeNull();
	});

	it("shows beside a run's own Pause on another limit, and once when the run says it as its own", () => {
		storePause(login, usagePause('2026-11-30T14:50:00.000Z'));
		const daily = supported(readRun(fixture('paused-daily'), READS));
		expect(runBanners(daily, at, 'UTC').map((b) => b.text.slice(0, 20))).toEqual([
			'Your daily limit for',
			"Claude's five-hour u"
		]);
		const same = supported(readRun(fixture('paused-usage'), READS));
		expect(runBanners(same, at, 'UTC')).toHaveLength(1);
	});
});

describe('watchRun', () => {
	const watches: RunWatch[] = [];
	afterEach(() => {
		for (const w of watches.splice(0)) w.close();
		vi.restoreAllMocks();
	});

	// how long a file event may take: macOS brings one late under load
	const FILE_EVENT = { timeout: 15_000, interval: 500 };
	// Writes again and again until `check` passes. The system never tells of a write made before a file watch is live, and nothing says when it is: under load that takes longer than any pause a spec could make.
	const writeUntil = (write: () => void, check: () => void) =>
		vi.waitFor(() => {
			try {
				check();
			} catch (error) {
				write();
				throw error;
			}
		}, FILE_EVENT);
	// Holds the slow look off, so only a file event can bring a read, and answers a call that makes the slow looks due now. `vi.waitFor` keeps the real timers.
	const noSlowLook = () => {
		const looks: (() => void)[] = [];
		vi.spyOn(globalThis, 'setInterval').mockImplementation((look: () => void) => {
			looks.push(look);
			return setTimeout(() => undefined, 0);
		});
		return () => {
			for (const look of looks) look();
		};
	};

	const statusOf = (root: string) => join(root, '.factory', 'status.json');
	const changeStatus = (root: string, change: Record<string, unknown>) => {
		const status = z
			.record(z.string(), z.unknown())
			.parse(JSON.parse(readFileSync(statusOf(root), 'utf8')));
		writeFileSync(statusOf(root), `${JSON.stringify({ ...status, ...change })}\n`);
	};
	const spentOf = (read: RunRead | undefined) => (read?.supported ? read.spend.todayUsd : null);
	const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

	// watches `root`, whose process is alive until `alive.now` says it is not
	function watching(root: string) {
		const reads: RunRead[] = [];
		const alive = { now: true };
		const watch = watchRun(root, (read) => reads.push(read), {
			alive: () => alive.now,
			now
		});
		watches.push(watch);
		return { reads, alive, watch };
	}

	it('calls onChange with the view at the start, once', () => {
		const root = fixture('format-1-with-slots');
		const { reads } = watching(root);
		expect(reads).toEqual([readRun(root, { alive: live, now })]);
	});

	it('calls onChange with the new view after the status file changes, by the file watch alone', async () => {
		noSlowLook();
		const root = fixture('format-1-with-slots');
		const { reads } = watching(root);
		await writeUntil(
			() => changeStatus(root, { spentTodayUsd: 2.5 }),
			() => expect(reads).toHaveLength(2)
		);
		expect(spentOf(reads[0])).toBe(1.5);
		expect(spentOf(reads[1])).toBe(2.5);
	}, 20_000);

	it('does not call onChange for a rewrite that changes nothing the view shows', async () => {
		noSlowLook();
		const root = fixture('format-1-with-slots');
		const { reads } = watching(root);
		// a change the view shows comes, so the watch is live
		await writeUntil(
			() => changeStatus(root, { spentTodayUsd: 8 }),
			() => expect(reads).toHaveLength(2)
		);
		// the run's pid is no part of the public view
		changeStatus(root, { pid: 4243 });
		changeStatus(root, { pid: 4244 });
		await sleep(400);
		expect(reads).toHaveLength(2);
		// and it still is after them
		await writeUntil(
			() => changeStatus(root, { spentTodayUsd: 9 }),
			() => expect(reads).toHaveLength(3)
		);
	}, 35_000);

	it('calls onChange within the slow look when the run dies with no file change', async () => {
		const root = fixture('format-1-with-slots');
		const { reads, alive } = watching(root);
		expect(reads[0]).toMatchObject({ run: { state: 'idle' } });
		alive.now = false;
		await vi.waitFor(() => expect(reads).toHaveLength(2), { timeout: 4000 });
		expect(reads[1]).toMatchObject({ run: { state: 'stopped' } });
	}, 10_000);

	it('watches a .factory/ that appears after the watch starts, and calls onChange for it', async () => {
		const slowLook = noSlowLook();
		const root = fixture('never');
		const { reads } = watching(root);
		expect(reads[0]).toMatchObject({ run: { state: 'never' } });
		mkdirSync(join(root, '.factory'));
		cpSync(
			join(FIXTURES, 'format-1-with-slots', 'factory', 'status.json'),
			join(root, '.factory', 'status.json')
		);
		// the slow look finds .factory/, reads it and starts the file watch
		slowLook();
		expect(reads).toHaveLength(2);
		expect(reads[1]).toMatchObject({ run: { state: 'idle' }, slots: 3 });
		// a change now comes from the file watch, as no further slow look does
		await writeUntil(
			() => changeStatus(root, { spentTodayUsd: 7 }),
			() => expect(reads).toHaveLength(3)
		);
		expect(spentOf(reads[2])).toBe(7);
	}, 20_000);

	it("calls onChange when the Claude login's Pause is written and when it is cleared, with no run going", async () => {
		noSlowLook();
		const root = fixture('never');
		const { reads } = watching(root);
		const paused = (read: RunRead | undefined) => (read?.supported ? read.loginPause : undefined);
		expect(paused(reads[0])).toBeNull();
		await writeUntil(
			() => storePause(login, usagePause('2026-11-30T14:50:00.000Z')),
			() => expect(reads).toHaveLength(2)
		);
		expect(paused(reads[1])).toMatchObject({ limit: 'usage', window: 'fiveHour' });
		// the watch is live now, so the one removal is not lost
		rmSync(join(login, PAUSE_FILE));
		await vi.waitFor(() => expect(reads).toHaveLength(3), FILE_EVENT);
		expect(paused(reads[2])).toBeNull();
	}, 35_000);

	it('calls onChange no more after close, not for a file change and not for a dead process', async () => {
		const root = fixture('format-1-with-slots');
		const { reads, alive, watch } = watching(root);
		watch.close();
		changeStatus(root, { spentTodayUsd: 5 });
		alive.now = false;
		// past the slow look as well
		await sleep(2400);
		expect(reads).toHaveLength(1);
		// closing twice is no fault
		watch.close();
	}, 10_000);
});

describe('the package surface of @nonameolsson/nightjar/run', () => {
	const PACKAGE = join(import.meta.dirname, '..');

	it('exports ./run with its types and default entries, built from src/run.ts', () => {
		const pkg = z
			.object({ exports: z.record(z.string(), z.unknown()) })
			.parse(JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')));
		expect(pkg.exports['./run']).toEqual({ types: './dist/run.d.ts', default: './dist/run.js' });
		const build = z
			.object({ compilerOptions: z.object({ rootDir: z.string(), outDir: z.string() }) })
			.parse(JSON.parse(readFileSync(join(PACKAGE, 'tsconfig.build.json'), 'utf8')));
		expect(build.compilerOptions).toMatchObject({ rootDir: 'src', outDir: 'dist' });
		expect(existsSync(join(PACKAGE, 'src', 'run.ts'))).toBe(true);
	});

	it('loads no Tracker or Code host Adapter, all the way down its imports', () => {
		const src = join(PACKAGE, 'src');
		const seen = new Set<string>();
		const follow = (file: string) => {
			if (seen.has(file)) return;
			seen.add(file);
			const text = readFileSync(file, 'utf8');
			for (const [, from] of text.matchAll(/(?:^|\n)(?:import|export)[^;]*?from '(\.[^']+)'/g)) {
				if (from !== undefined) follow(join(dirname(file), from.replace(/\.js$/, '.ts')));
			}
		};
		follow(join(src, 'run.ts'));
		const loaded = [...seen].map((f) => relative(src, f));
		expect(loaded).toContain('status-reader.ts');
		expect(loaded.filter((f) => /^(github|azure-devops)\//.test(f))).toEqual([]);
	});
});

describe('the Causes a client reads', () => {
	it('exports where each Cause’s move is made, so a client gives the same button the page gives', () => {
		const acts: readonly CauseAct[] = causeWords('conflict').acts;
		expect(acts).toEqual(['go', 'pull']);
		expect(causeWords('question').acts).toEqual(['answer']);
	});
});
