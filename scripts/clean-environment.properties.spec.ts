import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { holds } from '../src/fakes/property.js';

const outside = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-outside-')));
writeFileSync(join(outside, 'keep'), 'mine');
afterAll(() => rmSync(outside, { recursive: true, force: true }));

function restore(env: NodeJS.ProcessEnv) {
	for (const name of Object.keys(process.env)) {
		if (!(name in env)) Reflect.deleteProperty(process.env, name);
	}
	Object.assign(process.env, env);
}

// Runs the setup file as Vitest does for one spec file, and hands back its hooks instead of registering them.
async function setUp() {
	const before: (() => unknown)[] = [];
	const after: (() => unknown)[] = [];
	vi.resetModules();
	vi.doMock('vitest', () => ({
		beforeAll: (hook: () => unknown) => before.push(hook),
		afterAll: (hook: () => unknown) => after.push(hook)
	}));
	try {
		await import('./clean-environment.js');
	} finally {
		vi.doUnmock('vitest');
	}
	const run = async (hooks: (() => unknown)[]) => {
		for (const hook of hooks) await hook();
	};
	return { start: () => run(before), end: () => run(after) };
}

const tail = fc
	.array(fc.constantFrom('A', 'z', '0', '_', '.', '-', ' ', 'ü', 'NIGHTJAR_'), { maxLength: 6 })
	.map((parts) => parts.join(''));
// names a spec must never see
const settingName = fc.oneof(
	fc.constant('CLAUDE_CONFIG_DIR'),
	tail.map((t) => `NIGHTJAR_${t}`)
);
// names close to those, and the machine's others, which a spec keeps
const otherName = fc
	.tuple(
		fc.constantFrom(
			'NIGHTJAR',
			'nightjar_',
			'X_NIGHTJAR_',
			' NIGHTJAR_',
			'CLAUDE_CONFIG_DIR_',
			'X_CLAUDE_CONFIG_DIR',
			'CLAUDE_CODE_',
			'SPEC_'
		),
		tail
	)
	// the q keeps `NIGHTJAR` and a tail such as `_A` from spelling a setting's name
	.map(([head, t]) => `${head}q${t}`);
const value = fc.string({ unit: 'grapheme', maxLength: 20 }).filter((v) => !v.includes('\0'));
const OWN = ['HOME', 'XDG_CONFIG_HOME', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM'] as const;

const machine = fc.record({
	settings: fc.dictionary(settingName, value, { maxKeys: 6 }),
	others: fc.dictionary(otherName, value, { maxKeys: 6 }),
	own: fc.record(Object.fromEntries(OWN.map((name) => [name, value])), { requiredKeys: [] })
});

describe('the environment of a spec', () => {
	it('keeps every variable of the machine but its Nightjar and Claude settings, and sets its own home and git config', async () => {
		await holds(
			fc.property(machine, async (m) => {
				const env = { ...process.env };
				try {
					Object.assign(process.env, m.own, m.settings, m.others);
					const given = { ...process.env };
					const spec = await setUp();
					await spec.start();
					try {
						const seen = { ...process.env };
						// names only: a failure that printed the values would put the machine's secrets in a log
						expect(Object.keys(m.settings).filter((name) => name in seen)).toEqual([]);
						const theirs = Object.keys(given).filter(
							(name) => !(name in m.settings) && !OWN.some((own) => own === name)
						);
						expect(theirs.filter((name) => seen[name] !== given[name])).toEqual([]);
						const { HOME = '', XDG_CONFIG_HOME, GIT_CONFIG_GLOBAL = '' } = seen;
						expect(dirname(dirname(HOME))).toBe(realpathSync(env.TMPDIR ?? tmpdir()));
						expect(HOME).not.toBe(given.HOME);
						expect(XDG_CONFIG_HOME).toBe(join(HOME, '.config'));
						expect(readdirSync(join(HOME, '.config'))).toEqual([]);
						expect(readFileSync(GIT_CONFIG_GLOBAL, 'utf8')).toBe('');
						expect(seen.GIT_CONFIG_NOSYSTEM).toBe('1');
					} finally {
						await spec.end();
					}
				} finally {
					restore(env);
				}
			}),
			1_000
		);
	});

	const name = fc.stringMatching(/^[a-zA-Z0-9 _-]{1,12}$/);
	// what a spec may leave in its home: files, folders in folders, and links out of it
	const left = fc.array(
		fc.record({
			path: fc.array(name, { minLength: 1, maxLength: 4 }),
			what: fc.constantFrom('file', 'folder', 'link to a folder', 'link to a file', 'dead link')
		}),
		{ maxLength: 8 }
	);
	// what a spec may have set when its file ends
	const moved = fc.subarray(['HOME', 'XDG_CONFIG_HOME', 'GIT_CONFIG_GLOBAL', 'TMPDIR']);

	it('removes its folder after the file, whatever a spec left or set, and nothing outside it', async () => {
		await holds(
			fc.property(left, moved, async (entries, names) => {
				const env = { ...process.env };
				try {
					const spec = await setUp();
					await spec.start();
					const home = process.env.HOME ?? '';
					for (const { path, what } of entries) {
						const at = join(home, ...path);
						try {
							mkdirSync(dirname(at), { recursive: true });
							if (what === 'folder') mkdirSync(at);
							else if (what === 'file') writeFileSync(at, 'x', { flag: 'wx' });
							else if (what === 'link to a folder') symlinkSync(outside, at);
							else if (what === 'link to a file') symlinkSync(join(outside, 'keep'), at);
							else symlinkSync(join(outside, 'gone'), at);
						} catch {
							// two entries that clash, such as a file where another wants a folder: the first stays
						}
					}
					for (const moving of names) process.env[moving] = outside;
					await spec.end();
					expect(existsSync(dirname(home))).toBe(false);
					expect(readdirSync(outside)).toEqual(['keep']);
					expect(readFileSync(join(outside, 'keep'), 'utf8')).toBe('mine');
				} finally {
					restore(env);
				}
			}),
			1_000
		);
	});
});
