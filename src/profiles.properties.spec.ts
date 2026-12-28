import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { shellWords } from './fakes/shell.js';
import { sharedWarnings, type Profile } from './profiles.js';

// Accounts that are each another one, by email or by organization. A profile may spell its email in capitals.
const accounts = fc.uniqueArray(
	fc.record({
		email: fc.oneof(fc.constantFrom('ann@x.io', 'bo@x.io'), fc.emailAddress()),
		organization: fc.oneof(fc.constantFrom(null, 'Acme', 'Globex'), fc.string({ minLength: 1 }))
	}),
	{
		selector: (a) => JSON.stringify([a.email.toLowerCase(), a.organization]),
		minLength: 1,
		maxLength: 4
	}
);
// a home folder can hold any of these
const home = fc.oneof(
	fc.constantFrom('/home/ann', '/home/a b', "/home/o'neil", '/home/$(id)'),
	fc.string({ unit: 'grapheme' }).map((s) => `/home/${s}`)
);
const machine = accounts.chain((all) =>
	fc.record({
		all: fc.constant(all),
		home,
		// which account each profile is on, none for one whose account is not known
		on: fc.array(
			fc.record({
				account: fc.option(fc.nat({ max: all.length - 1 })),
				capitals: fc.boolean()
			}),
			{ maxLength: 7 }
		)
	})
);

describe('the warnings for profiles that share an account, for any profiles', () => {
	it('are one for each account two or more are on, naming them and how to sign the last in again', async () => {
		await holds(
			fc.property(machine, ({ all, home: folder, on }) => {
				const profiles: Profile[] = on.map(({ account, capitals }, i) => {
					const is = account === null ? undefined : all[account];
					return {
						name: `p${String(i)}`,
						folder: `${folder}/.claude-p${String(i)}`,
						account:
							is === undefined
								? { kind: 'unknown' }
								: {
										kind: 'known',
										email: capitals ? is.email.toUpperCase() : is.email,
										organization: is.organization
									}
					};
				});
				const firstOf = (group: readonly Profile[]) =>
					profiles.findIndex((p) => p.name === group[0]?.name);
				const shared = all
					.map((_, a) => profiles.filter((_p, i) => on[i]?.account === a))
					.filter((group) => group.length > 1)
					// in the order of each group's first profile
					.sort((a, b) => firstOf(a) - firstOf(b));
				const warnings = sharedWarnings(profiles);
				expect(warnings).toHaveLength(shared.length);
				shared.forEach((group, i) => {
					const warning = warnings[i] ?? '';
					const names = group.map((p) => p.name);
					expect(warning).toContain(
						`the profiles ${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''} are`
					);
					const command = warning.slice(warning.indexOf('CLAUDE_CONFIG_DIR='));
					expect(shellWords(command)).toEqual([
						`CLAUDE_CONFIG_DIR=${group.at(-1)?.folder ?? ''}`,
						'claude',
						'auth',
						'login'
					]);
				});
			})
		);
	});
});
