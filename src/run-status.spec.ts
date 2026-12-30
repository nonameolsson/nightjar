import { describe, expect, it } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import { RunStatus } from './run-status.js';
import type { Building, StatusReport } from './status.js';

// Each repo's status as the calls it was told, by root.
function world() {
	const told = new Map<string, string[]>();
	const open = (root: string): StatusReport => {
		const calls: string[] = [];
		told.set(root, calls);
		return {
			doing: (d) => calls.push(d.kind === 'building' ? `building ${d.feature}` : d.kind),
			finished: (f) => calls.push(`finished ${f}`),
			happened: (e) => calls.push(`${e.kind} ${'feature' in e ? e.feature : ''}`.trim()),
			codeMoved: (n) => calls.push(`moved ${n}`),
			refreshed: () => calls.push('refreshed')
		};
	};
	return { status: new RunStatus('/home', open), told };
}

const building = (feature: string) => fromPartial<Building>({ kind: 'building', feature });

describe('a run’s status across its repos', () => {
	it('tells a Feature’s work to the repo it was placed in, and an unplaced one to the Home repo', () => {
		const { status, told } = world();
		status.place('1', '/other');
		status.doing(building('1'));
		status.doing(building('2'));
		status.happened({ kind: 'built', feature: '1', ticket: '3' });
		status.finished('1');
		status.finished('2');
		expect(told.get('/other')).toEqual(['building 1', 'built 1', 'finished 1']);
		expect(told.get('/home')).toEqual(['building 2', 'finished 2']);
	});

	it('tells a Feature’s wait to the repo it was placed in', () => {
		const told: string[] = [];
		const status = new RunStatus('/home', (root) => ({
			doing: () => undefined,
			finished: () => undefined,
			happened: () => undefined,
			codeMoved: () => undefined,
			refreshed: () => undefined,
			waiting: (feature, wait) => told.push(`${root} ${feature} ${wait?.on ?? 'done'}`)
		}));
		status.place('1', '/other');
		status.waiting('1', { run: 'check', on: 'turn', ahead: 0 });
		status.waiting('2', null);
		expect(told).toEqual(['/other 1 turn', '/home 2 done']);
	});

	it('tells every repo the run’s own state, and a repo opened later starts with the last one', () => {
		const { status, told } = world();
		status.doing({ kind: 'idle', nextPollAt: 'soon' });
		status.codeMoved('abc');
		status.place('1', '/other');
		status.doing({ kind: 'off' });
		expect(told.get('/home')).toEqual(['idle', 'moved abc', 'off']);
		expect(told.get('/other')).toEqual(['idle', 'moved abc', 'off']);
	});

	it('tells every repo the settings in force and a Pause that ended early, and a repo opened later does not start paused', () => {
		const told = new Map<string, string[]>();
		const status = new RunStatus('/home', (root) => {
			const calls: string[] = [];
			told.set(root, calls);
			return {
				doing: (d) => calls.push(d.kind),
				finished: () => undefined,
				happened: () => undefined,
				codeMoved: () => undefined,
				refreshed: () => undefined,
				settingsRead: (s) => calls.push(`daily ${String(s.dailyUsd)}`),
				unpaused: () => calls.push('unpaused')
			};
		});
		status.place('1', '/other');
		status.doing({ kind: 'paused', why: 'the day is over', until: null });
		status.settingsRead({ dailyUsd: 80 });
		status.unpaused();
		for (const root of ['/home', '/other'])
			expect(told.get(root)).toEqual(['paused', 'daily 80', 'unpaused']);
		status.place('2', '/third');
		expect(told.get('/third')).toEqual([]);
	});

	it('tells every repo that the run spends past the plan, and that it no longer does', () => {
		const told = new Map<string, string[]>();
		const status = new RunStatus('/home', (root) => {
			const calls: string[] = [];
			told.set(root, calls);
			return {
				doing: () => undefined,
				finished: () => undefined,
				happened: () => undefined,
				codeMoved: () => undefined,
				refreshed: () => undefined,
				overageRead: (reading) => calls.push(`spends ${String(reading.loginName)}`),
				overageEnded: () => calls.push('ended'),
				poolRead: (pool) =>
					calls.push(`skips ${pool.flatMap((l) => (l.signedOut ? [l.name] : [])).join()}`)
			};
		});
		status.place('1', '/other');
		status.overageRead({ window: 'fiveHour', fill: 100, resetsAt: null, loginName: 'work' });
		status.overageEnded();
		const login = { paths: ['/w'], account: { kind: 'unknown' } } as const;
		status.poolRead([
			{ ...login, name: 'work', signedOut: true },
			{ ...login, name: 'home' }
		]);
		for (const root of ['/home', '/other'])
			expect(told.get(root)).toEqual(['spends work', 'ended', 'skips work']);
	});

	it('tells the login of a Session to the repo its Feature is in, and knows the Ticket the Slot works on', () => {
		const told: string[] = [];
		const status = new RunStatus('/home', (root) => ({
			doing: () => undefined,
			finished: () => undefined,
			happened: () => undefined,
			codeMoved: () => undefined,
			refreshed: () => undefined,
			sessionOn: (...on) => told.push([root, ...on].join(' '))
		}));
		status.place('1', '/other');
		status.doing({ ...building('1'), ticket: '3' });
		status.doing({ ...building('2'), ticket: null });
		status.sessionOn('1', 'a', 'work');
		status.sessionOn('2', 'b', 'home');
		expect(told).toEqual(['/other 1 a work', '/home 2 b home']);
		expect([status.ticketOf('1'), status.ticketOf('2')]).toEqual(['3', null]);
		status.finished('1');
		expect(status.ticketOf('1')).toBeNull();
	});

	it('tells every repo whose limit the run is Paused on, one opened later too, until the Pause ends', () => {
		const told = new Map<string, string[]>();
		const status = new RunStatus('/home', (root) => {
			const calls: string[] = [];
			told.set(root, calls);
			return {
				doing: (d) => calls.push(d.kind),
				finished: () => undefined,
				happened: () => undefined,
				codeMoved: () => undefined,
				refreshed: () => undefined,
				pausedOn: (whose) => calls.push(whose.account.kind)
			};
		});
		status.doing({ kind: 'paused', why: 'the plan is used up', until: null });
		status.pausedOn({ account: { kind: 'token' } });
		status.place('1', '/other');
		for (const root of ['/home', '/other']) expect(told.get(root)).toEqual(['paused', 'token']);
		status.unpaused();
		status.place('2', '/third');
		expect(told.get('/third')).toEqual([]);
	});

	it('keeps the Queue and Waiting on you in the Home repo’s status, and an event with no Feature too', () => {
		const { status, told } = world();
		status.place('1', '/other');
		status.refreshed([], { items: [], trackerCannotList: false });
		status.happened({ kind: 'stale', commit: 'abc' });
		expect(told.get('/home')).toEqual(['refreshed', 'stale']);
		expect(told.get('/other')).toEqual([]);
	});
});
