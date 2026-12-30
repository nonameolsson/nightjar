import {
	existsSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BACKOFF_MS, backoffMsOf, PAUSE_MS, pauseMsOf } from './queue.js';
import { ConfigError } from './config.js';
import {
	appSetting,
	loadPersonConfig,
	PERSON_DEFAULTS,
	PERSON_KEYS,
	personConfigMark,
	personConfigPath,
	readPersonConfig,
	rereadPersonConfig,
	savePersonConfig,
	slotsFor,
	writePersonConfig
} from './person-config.js';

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

describe('readPersonConfig', () => {
	it('gives only the keys the file sets, none where there is no file, and names a wrong one', () => {
		expect(readPersonConfig({ HOME: dir })).toEqual({});
		write(join(dir, '.config'), { dailyUsd: 60, useOverage: false });
		expect(readPersonConfig({ HOME: dir })).toEqual({ dailyUsd: 60, useOverage: false });
		write(join(dir, '.config'), { dailyUsd: -1 });
		expect(() => readPersonConfig({ HOME: dir })).toThrow(ConfigError);
		expect(() => readPersonConfig({ HOME: dir })).toThrow(/dailyUsd: a dollar amount above 0/);
	});
});

describe('rereadPersonConfig', () => {
	const path = () => join(dir, '.config', 'nightjar', 'config.json');

	it('gives what loadPersonConfig gives, and null where there is no file, so a run can tell one that is gone', () => {
		expect(rereadPersonConfig({ HOME: dir })).toBeNull();
		write(join(dir, '.config'), {});
		expect(rereadPersonConfig({ HOME: dir })).toEqual(PERSON_DEFAULTS);
		write(join(dir, '.config'), { dailyUsd: 80, assignee: 'zed' });
		expect(rereadPersonConfig({ HOME: dir })).toEqual(loadPersonConfig({ HOME: dir }));
	});

	it('names what is wrong with a file that does not load, one that cannot be read included', () => {
		write(join(dir, '.config'), { dailyUsd: -1 });
		expect(() => rereadPersonConfig({ HOME: dir })).toThrow(/dailyUsd: a dollar amount above 0/);
		writeFileSync(path(), '{ nope');
		expect(() => rereadPersonConfig({ HOME: dir })).toThrow(/config\.json is not JSON/);
		rmSync(path());
		mkdirSync(path());
		expect(() => rereadPersonConfig({ HOME: dir })).toThrow(/config\.json cannot be read/);
	});
});

describe('PERSON_KEYS', () => {
	it('lists each key once, each with a description, the Daily limit’s saying it counts per repo', () => {
		const keys = PERSON_KEYS.map((k) => k.key);
		expect(new Set(keys).size).toBe(keys.length);
		for (const { key, description } of PERSON_KEYS) expect(description, key).toMatch(/\S/);
		expect(PERSON_KEYS.find((k) => k.key === 'dailyUsd')?.description).toContain('per repo');
	});

	it('says the kind of value each key takes, and that no one field holds the App', () => {
		const kinds = Object.fromEntries(PERSON_KEYS.map((k) => [k.key, k.kind]));
		expect(kinds).toMatchObject({
			app: 'other',
			dailyUsd: 'number',
			parallel: 'number',
			costlyShare: 'number',
			assignee: 'string',
			profile: 'string',
			profiles: 'list',
			useOverage: 'boolean'
		});
	});
});

describe('savePersonConfig', () => {
	const env = () => ({ HOME: dir });
	const file = () => personConfigPath(env());
	const inFile = (): unknown => JSON.parse(readFileSync(file(), 'utf8'));

	it('writes the changed keys, takes out the ones given as null, and keeps every other key', () => {
		const app = { id: 1234, keyFile: '/keys/app.pem' };
		write(join(dir, '.config'), { app, assignee: 'ann', dailyUsd: 60, parallel: 2 });
		const saved = savePersonConfig(env(), personConfigMark(env()), {
			dailyUsd: 80,
			parallel: null
		});
		expect(inFile()).toEqual({ app, assignee: 'ann', dailyUsd: 80 });
		expect(loadPersonConfig(env()).dailyUsd).toBe(80);
		expect(saved).toEqual({
			kind: 'saved',
			held: personConfigMark(env()),
			undo: { dailyUsd: 60, parallel: 2 }
		});
	});

	it('makes the file and its folder where there is none, with nothing left beside it', () => {
		const held = personConfigMark(env());
		expect(savePersonConfig(env(), held, { pollSeconds: 45 })).toMatchObject({
			kind: 'saved',
			undo: { pollSeconds: null }
		});
		expect(inFile()).toEqual({ pollSeconds: 45 });
		expect(readdirSync(join(dir, '.config', 'nightjar'))).toEqual(['config.json']);
	});

	it('leaves a file changed since it was marked as it is, one made or removed since included', () => {
		const none = personConfigMark(env());
		write(join(dir, '.config'), { dailyUsd: 25 });
		expect(savePersonConfig(env(), none, { dailyUsd: 80 })).toEqual({ kind: 'moved' });
		expect(inFile()).toEqual({ dailyUsd: 25 });
		const held = personConfigMark(env());
		rmSync(file());
		expect(savePersonConfig(env(), held, { dailyUsd: 80 })).toEqual({ kind: 'moved' });
		expect(existsSync(file())).toBe(false);
	});

	it('writes nothing for a value the schema refuses, and gives its words for each key', () => {
		write(join(dir, '.config'), { dailyUsd: 25 });
		const before = readFileSync(file(), 'utf8');
		expect(
			savePersonConfig(env(), personConfigMark(env()), {
				dailyUsd: 'lots',
				parallel: 12.5,
				stuckMinutes: 5
			})
		).toEqual({
			kind: 'refused',
			faults: { dailyUsd: 'a dollar amount above 0', parallel: 'a whole number from 1 to 8' }
		});
		expect(readFileSync(file(), 'utf8')).toBe(before);
	});

	it('refuses profile beside profiles on whichever of the two the save sets, and takes a save that swaps them', () => {
		const words = 'profile or profiles, not both: take one of the two out';
		const save = (changes: Parameters<typeof savePersonConfig>[2]) =>
			savePersonConfig(env(), personConfigMark(env()), changes);
		write(join(dir, '.config'), { profile: 'work' });
		expect(save({ profiles: ['work', 'default'] })).toEqual({
			kind: 'refused',
			faults: { profiles: words }
		});
		expect(save({ profile: null, profiles: ['work', 'default'] })).toMatchObject({
			kind: 'saved',
			undo: { profile: 'work', profiles: null }
		});
		expect(save({ profile: 'work' })).toEqual({ kind: 'refused', faults: { profile: words } });
		expect(inFile()).toEqual({ profiles: ['work', 'default'] });
		// a save of another key finds the two in the file already, which is the person's to put right
		write(join(dir, '.config'), { profile: 'work', profiles: ['work'] });
		expect(() => save({ dailyUsd: 80 })).toThrow(words);
	});

	it('writes nothing over a file that has a fault of its own, and names it', () => {
		write(join(dir, '.config'), { asignee: 'zed' });
		expect(() => savePersonConfig(env(), personConfigMark(env()), { dailyUsd: 80 })).toThrow(
			/config\.json: Unrecognized key: "asignee"/
		);
		expect(inFile()).toEqual({ asignee: 'zed' });
	});
});

describe('writePersonConfig', () => {
	it('writes the file a link names and keeps the link, and keeps the file’s mode', () => {
		const real = join(dir, 'dotfiles.json');
		writeFileSync(real, '{}', { mode: 0o600 });
		const link = join(dir, 'config.json');
		symlinkSync(real, link);
		writePersonConfig(link, { dailyUsd: 5 });
		expect(lstatSync(link).isSymbolicLink()).toBe(true);
		expect(JSON.parse(readFileSync(real, 'utf8'))).toEqual({ dailyUsd: 5 });
		expect(statSync(real).mode & 0o777).toBe(0o600);
	});
});

describe('loadPersonConfig', () => {
	it('gives the defaults when there is no file: $60 a day, the signed-in person', () => {
		expect(loadPersonConfig({ HOME: dir })).toEqual({
			dailyUsd: 60,
			pollSeconds: 120,
			parallel: 1,
			parallelChecks: 3,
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

	it('gives 3 Turns when parallelChecks is left out, reads a whole number from 1 to 8, and refuses the rest with what is allowed', () => {
		write(join(dir, '.config'), { parallel: 5 });
		expect(loadPersonConfig({ HOME: dir }).parallelChecks).toBe(3);
		for (const good of [1, 8]) {
			write(join(dir, '.config'), { parallelChecks: good });
			expect(loadPersonConfig({ HOME: dir }).parallelChecks).toBe(good);
		}
		for (const bad of [0, 9, 1.5, '3']) {
			write(join(dir, '.config'), { parallelChecks: bad });
			expect(() => loadPersonConfig({ HOME: dir }), String(bad)).toThrow(
				/config\.json: parallelChecks: a whole number from 1 to 8$/
			);
		}
	});

	it('reads the daily spend cap and whose Features to build', () => {
		write(join(dir, '.config'), { dailyUsd: 25, assignee: 'zed' });
		expect(loadPersonConfig({ HOME: dir })).toEqual({
			dailyUsd: 25,
			pollSeconds: 120,
			parallel: 1,
			parallelChecks: 3,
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
			parallelChecks: 3,
			stuckMinutes: 10,
			costlyShare: 0.8,
			profile: 'work'
		});
	});

	it('reads the Login pool in its order, and refuses an empty one, an entry that is no profile, and one beside profile, naming both keys', () => {
		write(join(dir, '.config'), { profiles: ['work', '~/claude/home', 'default'] });
		expect(loadPersonConfig({ HOME: dir }).profiles).toEqual(['work', '~/claude/home', 'default']);
		for (const bad of [[], 'work', ['work', ' '], ['work', 5]]) {
			write(join(dir, '.config'), { profiles: bad });
			expect(() => loadPersonConfig({ HOME: dir }), JSON.stringify(bad)).toThrow(
				/config\.json: profiles\S*: a (list of )?Claude profile/
			);
		}
		write(join(dir, '.config'), { profile: 'work', profiles: ['work'] });
		expect(() => loadPersonConfig({ HOME: dir })).toThrow(ConfigError);
		expect(() => loadPersonConfig({ HOME: dir })).toThrow(
			/config\.json: profile or profiles, not both/
		);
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
			parallelChecks: 3,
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

describe('appSetting', () => {
	const app = { id: 1234, keyFile: '/keys/app.pem' };

	it('is null with neither config.json nor the environment naming an App', () => {
		expect(appSetting({ HOME: dir })).toBeNull();
		write(join(dir, '.config'), { dailyUsd: 5 });
		expect(appSetting({ HOME: dir })).toBeNull();
	});

	it("reads config.json's app, which loadPersonConfig also takes", () => {
		write(join(dir, '.config'), { app, assignee: 'ann' });
		const path = personConfigPath({ HOME: dir });
		expect(appSetting({ HOME: dir })).toEqual({ ...app, from: path });
		expect(loadPersonConfig({ HOME: dir }).app).toEqual(app);
	});

	it('takes NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE over config.json', () => {
		write(join(dir, '.config'), { app });
		const env = { HOME: dir, NIGHTJAR_APP_ID: '99', NIGHTJAR_APP_KEY_FILE: '/srv/app.pem' };
		expect(appSetting(env)).toEqual({
			id: 99,
			keyFile: '/srv/app.pem',
			from: 'NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE'
		});
	});

	it('refuses half a setting, naming what is missing', () => {
		expect(() => appSetting({ HOME: dir, NIGHTJAR_APP_ID: '99' })).toThrow(
			'NIGHTJAR_APP_ID is set but NIGHTJAR_APP_KEY_FILE is not'
		);
		expect(() => appSetting({ HOME: dir, NIGHTJAR_APP_KEY_FILE: '/srv/app.pem' })).toThrow(
			'NIGHTJAR_APP_KEY_FILE is set but NIGHTJAR_APP_ID is not'
		);
		write(join(dir, '.config'), { app: { id: 1234 } });
		const path = personConfigPath({ HOME: dir });
		expect(() => appSetting({ HOME: dir })).toThrow(
			`${path}: app.keyFile: the absolute path of the App's private key file`
		);
		expect(() => loadPersonConfig({ HOME: dir })).toThrow(/app\.keyFile: /);
		write(join(dir, '.config'), { app: { keyFile: '/keys/app.pem' } });
		expect(() => appSetting({ HOME: dir })).toThrow(`${path}: app.id: the App's ID`);
	});

	it('refuses an ID that is no whole number, and a key path that is not absolute', () => {
		expect(() =>
			appSetting({ HOME: dir, NIGHTJAR_APP_ID: 'abc', NIGHTJAR_APP_KEY_FILE: '/srv/app.pem' })
		).toThrow(ConfigError);
		expect(() =>
			appSetting({ HOME: dir, NIGHTJAR_APP_ID: '9', NIGHTJAR_APP_KEY_FILE: 'app.pem' })
		).toThrow(/NIGHTJAR_APP_KEY_FILE: the absolute path/);
		write(join(dir, '.config'), { app: { id: 1.5, keyFile: 'app.pem' } });
		expect(() => appSetting({ HOME: dir })).toThrow(/app\.id: .*\n.*app\.keyFile: /);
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
