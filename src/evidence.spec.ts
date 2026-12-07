import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Shot } from './capture.js';
import { evidenceSection, takeEvidence, type EvidenceRun } from './evidence.js';
import { fakeCapture, type FakeCapture } from './fakes/capture.js';
import type { Decision, Place } from './logbook.js';
import type { Served } from './serve.js';

const VIEWPORTS = [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 390, height: 844 }
];

interface Seen {
	readonly said: string[];
	readonly notes: (Decision & Place)[];
	readonly served: { command: string; cwd: string; port: number | null }[];
	stopped: number;
	readonly fake: FakeCapture;
}

// A run over the fake capture and a stand-in serve that fails with `serveTail` when it is set.
function runOf(
	over: Partial<EvidenceRun> = {},
	o: { serveTail?: string; files?: string[] } = {}
): { run: EvidenceRun; seen: Seen } {
	const fake = fakeCapture();
	const seen: Seen = { said: [], notes: [], served: [], stopped: 0, fake };
	const run: EvidenceRun = {
		capture: fake.capture,
		serve: (command, cwd, _env, port): Promise<Served> => {
			seen.served.push({ command, cwd, port });
			if (o.serveTail !== undefined) return Promise.resolve({ ok: false, tail: o.serveTail });
			return Promise.resolve({
				ok: true,
				stop: () => {
					seen.stopped += 1;
					return Promise.resolve();
				}
			});
		},
		say: (line) => seen.said.push(line),
		note: (entry) => seen.notes.push(entry),
		feature: '7',
		command: 'npm run dev',
		config: { paths: ['/', '/settings'], viewports: VIEWPORTS },
		folder: '/w/7',
		env: {},
		port: 4500,
		browser: '/opt/chrome',
		files: () => Promise.resolve(o.files ?? ['src/ui/page.tsx']),
		...over
	};
	return { run, seen };
}

describe('takeEvidence', () => {
	it('serves, captures each page at each viewport into .factory/evidence, and stops serve', async () => {
		const { run, seen } = runOf();
		const got = await takeEvidence(run);

		expect(seen.served).toEqual([{ command: 'npm run dev', cwd: '/w/7', port: 4500 }]);
		expect(seen.fake.requests).toEqual([
			{
				browser: '/opt/chrome',
				port: 4500,
				paths: ['/', '/settings'],
				viewports: VIEWPORTS,
				folder: join('/w/7', '.factory', 'evidence')
			}
		]);
		expect(seen.stopped).toBe(1);
		expect(got).toMatchObject({ kind: 'captured', shots: { length: 4 } });
		expect(seen.notes).toEqual([{ kind: 'capture', taken: 4, notTaken: 0 }]);
		expect(seen.said).toContain('#7: captured 4 of 4 screenshots into .factory/evidence/');
	});

	it('stops serve when the capture throws, and lists every page as not taken', async () => {
		const { run, seen } = runOf({ capture: () => Promise.reject(new Error('disk full')) });
		const got = await takeEvidence(run);

		expect(seen.stopped).toBe(1);
		expect(got?.kind === 'captured' ? got.shots : []).toContainEqual({
			path: '/settings',
			viewport: 'phone',
			why: 'the capture failed: disk full'
		});
		expect(seen.notes).toEqual([{ kind: 'capture', taken: 0, notTaken: 4 }]);
	});

	it("lists every page as not taken with serve's tail when serve fails, and captures nothing", async () => {
		const { run, seen } = runOf({}, { serveTail: 'it exited with code 1\nEADDRINUSE' });
		const got = await takeEvidence(run);

		expect(seen.fake.requests).toEqual([]);
		expect(seen.stopped).toBe(0);
		const why = 'its serve command failed: it exited with code 1\nEADDRINUSE';
		expect(got).toEqual({
			kind: 'captured',
			shots: [
				{ path: '/', viewport: 'desktop', why },
				{ path: '/', viewport: 'phone', why },
				{ path: '/settings', viewport: 'desktop', why },
				{ path: '/settings', viewport: 'phone', why }
			]
		});
		expect(seen.said).toContain(
			'#7: / at desktop not taken: its serve command failed: it exited with code 1'
		);
	});

	it('serves nothing when no port is reserved', async () => {
		const { run, seen } = runOf({ port: null });
		const got = await takeEvidence(run);

		expect(seen.served).toEqual([]);
		expect(got).toMatchObject({ kind: 'captured', shots: { length: 4 } });
		expect(seen.notes).toEqual([{ kind: 'capture', taken: 0, notTaken: 4 }]);
	});

	it('captures when a changed file matches a glob of capture.changed', async () => {
		const { run, seen } = runOf({
			config: { paths: ['/'], viewports: VIEWPORTS, changed: ['docs/**', 'src/ui/**'] }
		});
		await takeEvidence(run);
		expect(seen.fake.requests).toHaveLength(1);
	});

	it('skips, serving nothing, when no changed file matches capture.changed', async () => {
		const { run, seen } = runOf(
			{ config: { paths: ['/'], viewports: VIEWPORTS, changed: ['src/ui/**', '**/*.css'] } },
			{ files: ['src/build.ts', 'README.md'] }
		);
		const got = await takeEvidence(run);

		const why = 'no file the Feature changes matches capture.changed (src/ui/**, **/*.css)';
		expect(got).toEqual({ kind: 'skipped', why });
		expect(seen.served).toEqual([]);
		expect(seen.fake.requests).toEqual([]);
		expect(seen.said).toEqual([`#7: capture skipped: ${why}`]);
		expect(seen.notes).toEqual([{ kind: 'capture', taken: 0, notTaken: 0, skipped: true, why }]);
	});

	it('does nothing with no page to capture', async () => {
		const { run, seen } = runOf({ config: { paths: [], viewports: VIEWPORTS } });
		expect(await takeEvidence(run)).toBeNull();
		expect(seen.served).toEqual([]);
		expect(seen.notes).toEqual([]);
	});
});

describe('evidenceSection', () => {
	it('lists each page, then each viewport with its file or why it was not taken', () => {
		const shots: Shot[] = [
			{ path: '/', viewport: 'desktop', file: '/w/7/.factory/evidence/1-desktop.png' },
			{ path: '/', viewport: 'phone', why: 'the browser exited with code 3\nGPU fault' }
		];
		expect(evidenceSection(shots)).toMatch(
			/^## Evidence\n\n.+\n\n- `\/`\n {2}- desktop: `1-desktop\.png`\n {2}- phone: not taken: the browser exited with code 3$/
		);
	});

	it('is none with no screenshot', () => {
		expect(evidenceSection([])).toBeNull();
	});
});
