import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capturing, type Shot } from './capture.js';
import { holds } from './fakes/property.js';

// The browser is made up in this process and the clock is faked, so a page can take any time under either way
// and the real limits, 10 and 30 seconds, cost nothing. capture.spec.ts holds the same over real processes.
const spawn = vi.hoisted(() =>
	vi.fn<(browser: string, args: readonly string[], options: { detached?: boolean }) => unknown>()
);
vi.mock('node:child_process', () => ({ spawn }));

const dir = mkdtempSync(join(tmpdir(), 'nightjar-capture-properties-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Way = 'virtual' | 'real';
// what the browser does with a page under one way, `ms` after it starts
type Does =
	| { readonly kind: 'writes' | 'writes, then hangs' | 'fails' | 'writes nothing'; ms: number }
	| { readonly kind: 'writes an empty file'; ms: number }
	| { readonly kind: 'hangs' };
type Page = Readonly<Record<Way, Does>>;

// how long a run may take under each way: 30 seconds a screenshot, 10 of them for the virtual time budget
const LIMIT: Readonly<Record<Way, number>> = { virtual: 10_000, real: 20_000 };

interface Run {
	readonly url: string;
	// the screenshot it was asked for
	readonly file: string;
	readonly way: Way;
	readonly started: number;
	ended: number;
	// its process group was killed while it still ran
	killed: boolean;
	wrote: boolean;
}

const valueOf = (args: readonly string[], flag: string): string =>
	args.find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1) ?? '';

// Stands in for spawn and for the group kill. `page` says what the browser does with a URL at a window size.
function browsers(page: (url: string, size: string) => Page) {
	const runs: Run[] = [];
	const running = new Map<number, () => void>();
	let pid = 1_000_000;
	spawn.mockImplementation((_browser, args, options) => {
		// only a detached child leads a group of its own, which the kill of -pid needs
		expect(options.detached).toBe(true);
		const url = args.at(-1) ?? '';
		const file = valueOf(args, '--screenshot');
		const size = valueOf(args, '--window-size');
		const way: Way = args.some((arg) => arg.startsWith('--virtual-time-budget='))
			? 'virtual'
			: 'real';
		const child = Object.assign(new EventEmitter(), {
			pid: ++pid,
			stdout: new EventEmitter(),
			stderr: new EventEmitter()
		});
		const run: Run = {
			url,
			file,
			way,
			started: Date.now(),
			ended: Number.NaN,
			killed: false,
			wrote: false
		};
		runs.push(run);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const end = (code: number | null, signal: string | null) => {
			clearTimeout(timer);
			running.delete(child.pid);
			run.ended = Date.now();
			child.emit('exit', code, signal);
			child.emit('close');
		};
		running.set(child.pid, () => {
			run.killed = true;
			queueMicrotask(() => end(null, 'SIGKILL'));
		});
		const does = page(url, size)[way];
		if (does.kind !== 'hangs') {
			timer = setTimeout(() => {
				if (does.kind === 'writes' || does.kind === 'writes, then hangs') {
					writeFileSync(file, `${url} ${size}`);
					run.wrote = true;
				}
				if (does.kind === 'writes an empty file') writeFileSync(file, '');
				if (does.kind !== 'writes, then hangs') end(does.kind === 'fails' ? 3 : 0, null);
			}, does.ms);
		}
		return child;
	});
	vi.spyOn(process, 'kill').mockImplementation((target) => {
		const kill = running.get(-target);
		if (!kill) throw new Error('no such process');
		running.delete(-target);
		kill();
		return true;
	});
	return { runs, running };
}

// around each limit, and anywhere
const ms = fc.oneof(
	fc.constantFrom(0, 1, 5_000, 9_999, 10_000, 10_001, 19_999, 20_001, 29_999, 30_001),
	fc.integer({ min: 0, max: 40_000 })
);
const does: fc.Arbitrary<Does> = fc.oneof(
	{ weight: 4, arbitrary: fc.record({ kind: fc.constant('writes' as const), ms }) },
	{ weight: 4, arbitrary: fc.constant({ kind: 'hangs' as const }) },
	{
		weight: 2,
		arbitrary: fc.record({
			kind: fc.constantFrom(
				'writes, then hangs' as const,
				'fails' as const,
				'writes nothing' as const,
				'writes an empty file' as const
			),
			ms
		})
	}
);
const page: fc.Arbitrary<Page> = fc.record({ virtual: does, real: does });

const SIZES: Readonly<Record<string, string>> = { desktop: '1280,800', phone: '390,844' };
const VIEWPORTS = [
	{ name: 'desktop', width: 1280, height: 800 },
	{ name: 'phone', width: 390, height: 844 }
] as const;

// Up to four pages, listed in any order and more than once, each doing its own thing at each size.
const capture = fc.record({
	pages: fc.array(fc.record({ desktop: page, phone: page }), { minLength: 1, maxLength: 4 }),
	listed: fc.array(fc.nat(3), { maxLength: 6 }),
	viewports: fc.shuffledSubarray([...VIEWPORTS], { minLength: 1 })
});

let folders = 0;

// Takes the capture `times` times with the limits a build has, and gives each time's Shots and runs.
async function taken(
	{ pages, listed, viewports }: typeof capture extends fc.Arbitrary<infer T> ? T : never,
	times = 1
): Promise<{ paths: string[]; folder: string; got: { shots: readonly Shot[]; runs: Run[] }[] }> {
	const paths = listed.map((n) => `/${String(n % pages.length)}`);
	const folder = join(dir, String(folders++));
	const made = browsers((url, size) => {
		const given = pages[Number(new URL(url).pathname.slice(1))];
		if (!given) throw new Error(`no page at ${url}`);
		return size === SIZES.desktop ? given.desktop : given.phone;
	});
	const take = capturing({ asRoot: false });
	const got = [];
	for (let n = 0; n < times; n++) {
		made.runs.length = 0;
		let shots: readonly Shot[] | undefined;
		const done = take({ browser: 'browser', port: 4321, paths, viewports, folder }).then((all) => {
			shots = all;
		});
		await vi.runAllTimersAsync();
		// a browser nothing killed would leave the capture waiting for ever
		expect([...made.running.keys()]).toEqual([]);
		await done;
		got.push({ shots: shots ?? [], runs: [...made.runs] });
	}
	return { paths, folder, got };
}

// each Shot with the runs that asked for its file, and the page's behaviour
const withRuns = (folder: string, shots: readonly Shot[], runs: readonly Run[], paths: string[]) =>
	shots.map((shot, at) => {
		const index = Math.floor(at / (shots.length / paths.length));
		const file = join(folder, `${String(index + 1)}-${shot.viewport}.png`);
		return { shot, file, runs: runs.filter((run) => run.file === file) };
	});

describe('capturing, however long each page takes under either way', () => {
	beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }));
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('runs the browser a second time, the other way, only after a first that hung with nothing written, within 30 seconds in all', async () => {
		await holds(
			fc.property(capture, async (given) => {
				const { paths, folder, got } = await taken(given);
				const [{ shots, runs } = { shots: [], runs: [] }] = got;
				for (const { runs: own } of withRuns(folder, shots, runs, paths)) {
					const [first, second, ...more] = own;
					expect(more).toEqual([]);
					if (!first) throw new Error('a screenshot with no run');
					// each way has a limit of its own, first or second
					for (const run of own) {
						expect(run.ended - run.started).toBeLessThanOrEqual(LIMIT[run.way]);
					}
					expect((own.at(-1)?.ended ?? 0) - first.started).toBeLessThanOrEqual(30_000);
					const hungEmpty = first.killed && !first.wrote;
					expect(second !== undefined).toBe(hungEmpty);
					if (second) expect(second.way).not.toBe(first.way);
				}
				expect(runs).toHaveLength(
					withRuns(folder, shots, runs, paths).reduce((n, one) => n + one.runs.length, 0)
				);
			}),
			2_000
		);
	});

	it('gives each page and viewport one Shot in order, taken only with its own screenshot written', async () => {
		await holds(
			fc.property(capture, async (given) => {
				const { paths, folder, got } = await taken(given);
				const [{ shots, runs } = { shots: [], runs: [] }] = got;
				expect(shots.map((shot) => `${shot.path} ${shot.viewport}`)).toEqual(
					paths.flatMap((path) => given.viewports.map((v) => `${path} ${v.name}`))
				);
				for (const { shot, file, runs: own } of withRuns(folder, shots, runs, paths)) {
					const size = SIZES[shot.viewport] ?? '';
					if ('file' in shot) {
						expect(shot.file).toBe(file);
						expect(readFileSync(file, 'utf8')).toBe(`http://127.0.0.1:4321${shot.path} ${size}`);
					} else expect(own.filter((run) => run.wrote)).toEqual([]);

					const sizes = given.pages[Number(shot.path.slice(1))];
					const behaves = shot.viewport === 'phone' ? sizes?.phone : sizes?.desktop;
					if (!behaves) throw new Error('a Shot of no page');
					const ways = [behaves.virtual, behaves.real];
					// one way writes within its limit and the other hangs: taken, whatever came before
					const inTime = (way: Way) =>
						behaves[way].kind === 'writes' && behaves[way].ms <= LIMIT[way];
					if (
						(inTime('virtual') && behaves.real.kind === 'hangs') ||
						(inTime('real') && behaves.virtual.kind === 'hangs')
					) {
						expect(shot).toHaveProperty('file');
					}
					if (ways.every((one) => one.kind === 'hangs')) {
						expect(shot).toHaveProperty('why', 'the page took more than 30 seconds');
					}
				}
			}),
			2_000
		);
	});

	it('takes a page, or not, wherever it stands in the capture, when each way writes or hangs', async () => {
		// A way that fails is not tried again the other way, so there the order does decide.
		const settles = fc.oneof(
			fc.record({ kind: fc.constantFrom('writes' as const, 'writes, then hangs' as const), ms }),
			fc.constant({ kind: 'hangs' as const })
		);
		const eachPage = fc.record({ virtual: settles, real: settles });
		const steady = fc.record({
			pages: fc.array(fc.record({ desktop: eachPage, phone: eachPage }), {
				minLength: 1,
				maxLength: 4
			}),
			listed: fc.array(fc.nat(3), { maxLength: 6 }),
			viewports: fc.shuffledSubarray([...VIEWPORTS], { minLength: 1 })
		});
		await holds(
			fc.property(steady, async (given) => {
				const [all] = (await taken(given)).got;
				for (const shot of all?.shots ?? []) {
					const [alone] = (
						await taken({
							pages: given.pages,
							listed: [Number(shot.path.slice(1))],
							viewports: given.viewports.filter((v) => v.name === shot.viewport)
						})
					).got;
					expect([shot.path, 'file' in shot]).toEqual([
						shot.path,
						'file' in (alone?.shots[0] ?? {})
					]);
				}
			}),
			500,
			100
		);
	});

	it('starts with the virtual time budget until a screenshot only the second way took, never after, and afresh the next time', async () => {
		await holds(
			fc.property(capture, async (given) => {
				const { paths, folder, got } = await taken(given, 2);
				const starts = got.map(({ shots, runs }) => {
					const each = withRuns(folder, shots, runs, paths);
					const turn = each.findIndex((one) => 'file' in one.shot && one.runs.length === 2);
					const first = each.map((one) => one.runs[0]?.way);
					expect(first).toEqual(
						each.map((_, at) => (turn === -1 || at <= turn ? 'virtual' : 'real'))
					);
					return runs.map((run) => `${run.url} ${run.way}`);
				});
				expect(starts[1]).toEqual(starts[0]);
			}),
			1_000,
			100
		);
	});
});
