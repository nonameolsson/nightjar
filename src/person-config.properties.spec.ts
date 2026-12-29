import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { loadPersonConfig, personConfigMark, savePersonConfig } from './person-config.js';

const dir = mkdtempSync(join(tmpdir(), 'nightjar-person-config-properties-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
let homes = 0;

// an entry as a person may type it: a name, a path, `default`, blank, or any text
const name = fc.oneof(
	fc.constantFrom('default', 'work', '~/.claude work', '', '  '),
	fc.string({ unit: 'binary' })
);
// what a save sends for the two keys: each left alone, taken out, or set
const changes = fc.record(
	{
		profile: fc.option(name),
		profiles: fc.option(fc.array(name, { maxLength: 4 }))
	},
	{ requiredKeys: [] }
);

describe('the two keys that name Claude logins, for any order of saves', () => {
	it('reads back what is saved, never holds both, and takes a save back with its undo', async () => {
		await holds(
			fc.property(fc.array(changes, { maxLength: 6 }), (saves) => {
				const env = { XDG_CONFIG_HOME: join(dir, String(homes++)) };
				const read = () => {
					const { profile, profiles } = loadPersonConfig(env);
					return { profile, profiles };
				};
				for (const save of saves) {
					const before = read();
					const got = savePersonConfig(env, personConfigMark(env), save);
					const after = read();
					expect(after.profile === undefined || after.profiles === undefined).toBe(true);
					if (got.kind !== 'saved') {
						expect(got.kind).toBe('refused');
						if (got.kind === 'refused') expect(Object.keys(got.faults)).not.toEqual([]);
						expect(after).toEqual(before);
						continue;
					}
					for (const key of ['profile', 'profiles'] as const)
						expect(after[key]).toEqual(key in save ? (save[key] ?? undefined) : before[key]);
					const undone = savePersonConfig(env, got.held, got.undo);
					expect(undone.kind).toBe('saved');
					expect(read()).toEqual(before);
					savePersonConfig(env, personConfigMark(env), save);
				}
			}),
			1_000,
			200
		);
	});
});
