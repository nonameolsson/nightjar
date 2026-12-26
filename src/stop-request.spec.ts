// The file a Stop passes between the page and the run (src/stop-request.ts), over a temporary repo root: the page's request, the run's answer, and what neither leaves behind.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
	answerStops,
	FLEET_STOP,
	requestStop,
	requestWake,
	stoppedFromFleet,
	stopsFolder,
	takeWakes,
	watchStops
} from './stop-request.js';

let root: string;
let unwatch: (() => void) | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-stop-'));
	unwatch = null;
});
afterEach(() => {
	unwatch?.();
	rmSync(root, { recursive: true, force: true });
});

const requests = () => (existsSync(stopsFolder(root)) ? readdirSync(stopsFolder(root)) : []);

describe('a wake between the page and the run', () => {
	const file = () => join(root, '.factory', 'wake.json');
	const now = new Date('2026-05-01T12:00:00Z');

	it('wakes the run once, and the run removes the request', () => {
		requestWake(root, () => now);
		requestWake(root, () => now);
		expect(takeWakes([root], () => now)).toBe(true);
		expect(existsSync(file())).toBe(false);
		expect(takeWakes([root], () => now)).toBe(false);
	});

	it('removes a request older than a Stop’s life without waking the run', () => {
		requestWake(root, () => new Date(now.getTime() - 31_000));
		expect(takeWakes([root], () => now)).toBe(false);
		expect(existsSync(file())).toBe(false);
	});

	it('wakes the run from its look for Stops', async () => {
		let woke = 0;
		unwatch = watchStops(
			() => [root],
			() => false,
			10,
			() => {
				woke += 1;
			}
		);
		requestWake(root);
		await new Promise((done) => setTimeout(done, 100));
		expect(woke).toBe(1);
	});
});

describe('stoppedFromFleet', () => {
	// the signal a Slot's work runs under, as the run makes it: the whole run's stop, or the Slot's own
	const slot = () => {
		const run = new AbortController();
		const own = new AbortController();
		return {
			signal: AbortSignal.any([run.signal, own.signal]),
			fleet: () => own.abort(FLEET_STOP),
			ctrlC: () => run.abort()
		};
	};

	it('is true for a Stop from the Fleet, and stays true when Ctrl-C follows it', () => {
		const s = slot();
		s.fleet();
		expect(stoppedFromFleet(s.signal)).toBe(true);
		s.ctrlC();
		expect(stoppedFromFleet(s.signal)).toBe(true);
	});

	it('is false for Ctrl-C, and stays false when a Stop from the Fleet follows it', () => {
		const s = slot();
		s.ctrlC();
		expect(stoppedFromFleet(s.signal)).toBe(false);
		s.fleet();
		expect(stoppedFromFleet(s.signal)).toBe(false);
	});

	it('is false while nothing has stopped the work, and for work with no signal', () => {
		expect(stoppedFromFleet(slot().signal)).toBe(false);
		expect(stoppedFromFleet(undefined)).toBe(false);
	});
});

describe('a Stop between the page and the run', () => {
	it('gives the page the run’s answer, and leaves no request behind', async () => {
		const asked: string[] = [];
		unwatch = watchStops(
			() => [root],
			(feature) => {
				asked.push(feature);
				return feature === 'PROJ-1';
			},
			10
		);
		expect(await requestStop(root, 'PROJ-1')).toBe('stopping');
		expect(await requestStop(root, '2')).toBe('notBuilding');
		// an id that is no file name stays one file
		expect(await requestStop(root, 'a/b')).toBe('notBuilding');
		expect(asked).toEqual(['PROJ-1', '2', 'a/b']);
		expect(requests()).toEqual([]);
	});

	it('answers each request once', async () => {
		let times = 0;
		unwatch = watchStops(
			() => [root],
			() => {
				times += 1;
				return true;
			},
			5
		);
		expect(
			await requestStop(root, '1', { sleep: () => new Promise((d) => setTimeout(d, 60)) })
		).toBe('stopping');
		expect(times).toBe(1);
	});

	it('says no run answered when none looks, and removes its request', async () => {
		expect(await requestStop(root, '1', { waitMs: 100 })).toBe('unanswered');
		expect(requests()).toEqual([]);
	});

	it('never acts on a request whose page gave up long ago: a run started later removes it unanswered', () => {
		const now = new Date('2026-05-01T12:00:00Z');
		mkdirSync(stopsFolder(root), { recursive: true });
		writeFileSync(
			join(stopsFolder(root), '1.json'),
			JSON.stringify({ id: 'x', at: new Date(now.getTime() - 60_000).toISOString() })
		);
		const asked: string[] = [];
		answerStops(
			[root],
			(feature) => {
				asked.push(feature);
				return true;
			},
			() => now
		);
		expect(asked).toEqual([]);
		expect(requests()).toEqual([]);
	});

	it('leaves a file it cannot read alone, and a repo with no requests is no fault', () => {
		mkdirSync(stopsFolder(root), { recursive: true });
		writeFileSync(join(stopsFolder(root), '1.json'), 'not json');
		const asked: string[] = [];
		answerStops([root, join(root, 'gone')], (feature) => {
			asked.push(feature);
			return true;
		});
		expect(asked).toEqual([]);
		expect(requests()).toEqual(['1.json']);
	});
});
