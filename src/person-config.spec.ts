import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BACKOFF_MS, backoffMsOf, PAUSE_MS, pauseMsOf } from './queue.js';
import { ConfigError } from './config.js';
import { loadPersonConfig, personConfigPath, slotsFor } from './person-config.js';

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'nightjar-person-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (folder: string, value: unknown) => {
	mkdirSync(join(folder, 'nightjar'), { recursive: true });
	writeFileSync(join(folder, 'nightjar', 'config.json'), JSON.stringify(value));
};

describe('personConfigPath', () => {
	it('is under XDG_CONFIG_HOME when set, else ~/.config', () => {
		expect(personConfigPath({ HOME: '/home/ann', XDG_CONFIG_HOME: '/xdg' })).toBe(
			'/xdg/nightjar/config.json'
		);
		expect(personConfigPath({ HOME: '/home/ann' })).toBe('/home/ann/.config/nightjar/config.json');
	});
});

describe('loadPersonConfig', () => {
	it('gives the defaults when there is no file: $60 a day, the signed-in person', () => {
		expect(loadPersonConfig({ HOME: dir })).toEqual({
			dailyUsd: 60,
			pollSeconds: 120,
			parallel: 1,
			stuckMinutes: 10,
			costlyShare: 0.8
		});
	});

	it('gives a Stuck time of 10 minutes and a Costly share of 0.8 when left out, reads others, and refuses the rest naming the field', () => {
		write(join(dir, '.config'), { stuckMinutes: 3, costlyShare: 0.5 });
		const person = loadPersonConfig({ HOME: dir });
		expect(person.stuckMinutes).toBe(3);
		expect(person.costlyShare).toBe(0.5);
		write(join(dir, '.config'), { costlyShare: 1 });
		expect(loadPersonConfig({ HOME: dir }).costlyShare).toBe(1);
		for (const bad of [0, -5, 'ten']) {
			write(join(dir, '.config'), { stuckMinutes: bad });
			expect(() => loadPersonConfig({ HOME: dir })).toThrow(/stuckMinutes: /);
		}
		for (const bad of [0, 1.5, 80]) {
			write(join(dir, '.config'), { costlyShare: bad });
			expect(() => loadPersonConfig({ HOME: dir })).toThrow(/costlyShare: .*at most 1/);
		}
		write(join(dir, '.config'), { costlyShare: '80%' });
		expect(() => loadPersonConfig({ HOME: dir })).toThrow(/costlyShare: /);
	});

	it('gives 1 Slot when parallel is left out, reads one from 1 to 8, and refuses the rest naming the field', () => {
		write(join(dir, '.config'), { dailyUsd: 10 });
		expect(loadPersonConfig({ HOME: dir }).parallel).toBe(1);
		write(join(dir, '.config'), { parallel: 8 });
		expect(loadPersonConfig({ HOME: dir }).parallel).toBe(8);
		for (const bad of [0, 9, 1.5]) {
			write(join(dir, '.config'), { parallel: bad });
			expect(() => loadPersonConfig({ HOME: dir })).toThrow(/parallel: /);
		}
	});

	it('reads the daily spend cap and whose Features to build', () => {
		write(join(dir, '.config'), { dailyUsd: 25, assignee: 'zed' });
		expect(loadPersonConfig({ HOME: dir })).toEqual({
			dailyUsd: 25,
			pollSeconds: 120,
			parallel: 1,
			stuckMinutes: 10,
			costlyShare: 0.8,
			assignee: 'zed'
		});
	});

	it('reads the Claude profile', () => {
		write(join(dir, '.config'), { profile: 'work' });
		expect(loadPersonConfig({ HOME: dir })).toEqual({
			dailyUsd: 60,
			pollSeconds: 120,
			parallel: 1,
			stuckMinutes: 10,
			costlyShare: 0.8,
			profile: 'work'
		});
	});

	it('keeps no Usage reserve when usageReserve is left out, reads a whole percent from 0 to 99, and refuses the rest naming the field', () => {
		write(join(dir, '.config'), { dailyUsd: 10 });
		expect('usageReserve' in loadPersonConfig({ HOME: dir })).toBe(false);
		for (const good of [0, 20, 99]) {
			write(join(dir, '.config'), { usageReserve: good });
			expect(loadPersonConfig({ HOME: dir }).usageReserve).toBe(good);
		}
		for (const bad of [-1, 100, 12.5, '20']) {
			write(join(dir, '.config'), { usageReserve: bad });
			expect(() => loadPersonConfig({ HOME: dir })).toThrow(/usageReserve: /);
		}
	});

	it('reads pauseMinutes and backoffSeconds when set, leaves them out otherwise, and refuses one not above 0', () => {
		write(join(dir, '.config'), { dailyUsd: 10 });
		const plain = loadPersonConfig({ HOME: dir });
		expect('pauseMinutes' in plain || 'backoffSeconds' in plain).toBe(false);
		expect(pauseMsOf(plain)).toBe(PAUSE_MS);
		expect(backoffMsOf(plain)).toBe(BACKOFF_MS);
		write(join(dir, '.config'), { pauseMinutes: 10, backoffSeconds: 15 });
		const set = loadPersonConfig({ HOME: dir });
		expect(pauseMsOf(set)).toBe(10 * 60_000);
		expect(backoffMsOf(set)).toBe(15_000);
		for (const bad of [{ pauseMinutes: 0 }, { backoffSeconds: -1 }, { pauseMinutes: '5' }]) {
			write(join(dir, '.config'), bad);
			expect(() => loadPersonConfig({ HOME: dir })).toThrow(/pauseMinutes: |backoffSeconds: /);
		}
	});

	it('pauses before paid overage unless useOverage is true, reads a true or false and refuses anything else naming the field', () => {
		write(join(dir, '.config'), { dailyUsd: 10 });
		expect('useOverage' in loadPersonConfig({ HOME: dir })).toBe(false);
		for (const good of [true, false]) {
			write(join(dir, '.config'), { useOverage: good });
			expect(loadPersonConfig({ HOME: dir }).useOverage).toBe(good);
		}
		for (const bad of ['yes', 1, null]) {
			write(join(dir, '.config'), { useOverage: bad });
			expect(() => loadPersonConfig({ HOME: dir })).toThrow(/useOverage: /);
		}
	});

	it('reads the poll interval and refuses one under 30 seconds', () => {
		write(join(dir, '.config'), { pollSeconds: 45 });
		expect(loadPersonConfig({ HOME: dir }).pollSeconds).toBe(45);
		write(join(dir, '.config'), { pollSeconds: 10 });
		expect(() => loadPersonConfig({ HOME: dir })).toThrow(/pollSeconds: .*at least 30/);
	});

	it('reads it from XDG_CONFIG_HOME when that is set', () => {
		write(join(dir, 'xdg'), { dailyUsd: 10 });
		expect(loadPersonConfig({ HOME: dir, XDG_CONFIG_HOME: join(dir, 'xdg') })).toEqual({
			dailyUsd: 10,
			pollSeconds: 120,
			parallel: 1,
			stuckMinutes: 10,
			costlyShare: 0.8
		});
	});

	it('refuses a field that is wrong or unknown, naming the file and the field', () => {
		write(join(dir, '.config'), { dailyUsd: -5, asignee: 'zed' });
		const path = join(dir, '.config', 'nightjar', 'config.json');
		let fault: unknown;
		try {
			loadPersonConfig({ HOME: dir });
		} catch (caught) {
			fault = caught;
		}
		if (!(fault instanceof ConfigError)) throw fault;
		const message = fault.message;
		expect(message).toContain(`${path}: dailyUsd: `);
		expect(message).toContain(`${path}: Unrecognized key: "asignee"`);
	});

	it('refuses a file that is not JSON', () => {
		mkdirSync(join(dir, '.config', 'nightjar'), { recursive: true });
		writeFileSync(join(dir, '.config', 'nightjar', 'config.json'), '{ dailyUsd: 5');
		expect(() => loadPersonConfig({ HOME: dir })).toThrow(/config\.json is not JSON/);
	});
});

describe('slotsFor', () => {
	it("takes --parallel over config.json's parallel, and the config's when the flag is left out", () => {
		write(join(dir, '.config'), { parallel: 2 });
		const person = loadPersonConfig({ HOME: dir });
		expect(slotsFor(3, person)).toBe(3);
		expect(slotsFor(undefined, person)).toBe(2);
	});
});
