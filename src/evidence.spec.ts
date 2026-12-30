import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Shot } from './capture.js';
import {
	evidenceSection,
	MAX_PAGES,
	pagesToCapture,
	takeEvidence,
	type EvidenceRun
} from './evidence.js';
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
		named: () => Promise.resolve([]),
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
			pages: [{ path: '/' }, { path: '/settings' }],
			left: 0,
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

	it('captures the pages the Sessions named after capture.paths, when capture.paths is empty too', async () => {
		const { run, seen } = runOf({
			config: { paths: [], viewports: VIEWPORTS },
			named: () => Promise.resolve([{ ticket: '8', path: '/filters', shows: 'saved filters list' }])
		});
		const got = await takeEvidence(run);

		expect(seen.fake.requests.map((r) => r.paths)).toEqual([['/filters']]);
		expect(got).toMatchObject({
			kind: 'captured',
			pages: [{ path: '/filters', named: { ticket: '8', shows: 'saved filters list' } }],
			left: 0
		});
	});

	it('says how many pages it left out over the most a capture opens', async () => {
		const named = Array.from({ length: 14 }, (_, i) => ({
			ticket: '8',
			path: `/p${String(i)}`,
			shows: 'it'
		}));
		const { run, seen } = runOf({ named: () => Promise.resolve(named) });
		const got = await takeEvidence(run);

		expect(seen.fake.requests[0]?.paths).toHaveLength(MAX_PAGES);
		expect(got).toMatchObject({ kind: 'captured', left: 4 });
		expect(seen.said).toContain(
			'#7: capture: 4 more pages left out, as a capture opens at most 12'
		);
	});
});

describe('pagesToCapture', () => {
	it('takes capture.paths, then the Sessions’ pages in Build order, each path once with its first criterion', () => {
		const got = pagesToCapture(
			['/', '/settings'],
			[
				{ ticket: '8', path: '/settings', shows: 'the settings page' },
				{ ticket: '8', path: '/filters', shows: 'saved filters list' },
				{ ticket: '9', path: '/filters', shows: 'a filter can be renamed' },
				{ ticket: '9', path: '/audit', shows: 'the audit log' }
			]
		);
		expect(got).toEqual({
			pages: [
				{ path: '/' },
				{ path: '/settings' },
				{ path: '/filters', named: { ticket: '8', shows: 'saved filters list' } },
				{ path: '/audit', named: { ticket: '9', shows: 'the audit log' } }
			],
			left: 0
		});
	});

	it('takes at most 12 pages and counts the rest', () => {
		const paths = Array.from({ length: 10 }, (_, i) => `/c${String(i)}`);
		const named = Array.from({ length: 5 }, (_, i) => ({
			ticket: '8',
			path: `/s${String(i)}`,
			shows: 'it'
		}));
		const got = pagesToCapture(paths, named);
		expect(got.pages.map((p) => p.path)).toEqual([...paths, '/s0', '/s1']);
		expect(got.left).toBe(3);
	});
});

describe('evidenceSection', () => {
	const shots: Shot[] = [
		{ path: '/', viewport: 'desktop', file: '/w/7/.factory/evidence/1-desktop.png' },
		{ path: '/', viewport: 'phone', why: 'the browser exited with code 3\nGPU fault' }
	];

	it('lists each page, then each viewport with its file or why it was not taken', () => {
		expect(evidenceSection({ pages: [{ path: '/' }], shots, left: 0 })).toMatch(
			/^## Evidence\n\n.+\/docs\/running-app\/\)\)\.\n\n- `\/`\n {2}- desktop: `1-desktop\.png`\n {2}- phone: not taken: the browser exited with code 3$/
		);
	});

	it('names the Ticket and the criterion of a page a Session named, and how many pages were left out', () => {
		const section = evidenceSection(
			{
				pages: [{ path: '/', named: { ticket: '8', shows: 'saved filters list' } }],
				shots,
				left: 2
			},
			(id) => `PROJ-${id}`
		);
		expect(section).toContain('- `/`, from PROJ-8: saved filters list\n  - desktop:');
		expect(section).toMatch(/\n\n2 more pages were left out: a capture opens at most 12, .+$/);
	});

	it('is none with no screenshot', () => {
		expect(evidenceSection({ pages: [], shots: [], left: 0 })).toBeNull();
	});

	describe('with the links of a Code host that attaches the screenshots', () => {
		const dir = '/w/7/.factory/evidence';
		const three: Shot[] = [
			{ path: '/[id]', viewport: 'desktop', file: `${dir}/1-desktop.png` },
			{ path: '/[id]', viewport: 'phone', file: `${dir}/1-phone.png` },
			{ path: '/s', viewport: 'desktop', file: `${dir}/2-desktop.png` },
			{ path: '/s', viewport: 'phone', why: 'the page took more than 30 seconds' }
		];
		const captured = { pages: [{ path: '/[id]' }, { path: '/s' }], shots: three, left: 0 };

		it('embeds each attached screenshot under its page, named by its page and viewport', () => {
			const section = evidenceSection(captured, undefined, [
				{ file: `${dir}/1-desktop.png`, url: 'https://img.example/a?raw=true' },
				{ file: `${dir}/1-phone.png`, url: 'https://img.example/b?raw=true' },
				{ file: `${dir}/2-desktop.png`, url: 'https://img.example/c?raw=true' }
			]);
			expect(section).toContain(
				[
					'- `/[id]`',
					'  - desktop: ![/\\[id\\] at desktop](https://img.example/a?raw=true)',
					'  - phone: ![/\\[id\\] at phone](https://img.example/b?raw=true)',
					'- `/s`',
					'  - desktop: ![/s at desktop](https://img.example/c?raw=true)',
					'  - phone: not taken: the page took more than 30 seconds'
				].join('\n')
			);
		});

		it('names a screenshot the Code host could not attach by its file, with why, or that it gave no word of it', () => {
			const section = evidenceSection(captured, undefined, [
				{
					file: `${dir}/1-desktop.png`,
					why: 'git could not push factory-evidence/7-a: denied\nmore'
				},
				{ file: `${dir}/2-desktop.png`, url: 'https://img.example/c?raw=true' }
			]);
			expect(section).toContain(
				[
					'  - desktop: `1-desktop.png`, taken but not attached: git could not push factory-evidence/7-a: denied',
					'  - phone: `1-phone.png`, taken but not attached: the Code host did not attach it',
					'- `/s`',
					'  - desktop: ![/s at desktop](https://img.example/c?raw=true)'
				].join('\n')
			);
		});
	});
});
