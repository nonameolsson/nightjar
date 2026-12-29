import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from '../src/fakes/property.js';
import { reached, startsTsx } from './session-scripts.js';

// what may stand between the commands of one line
const then = fc.constantFrom(' && ', ' || ', '; ', ';', ' | ', ' & ', '&', '\n');
const script = fc.constantFrom('scripts/a.ts', './scripts/b.ts --check', '"a b.ts"', '');
const env = fc.array(
	fc.constantFrom('A=1 ', 'B= ', 'C="x y" ', "D='x y' ", 'E=a\\ b ', 'F="x; y" ', "G='&& (' "),
	{ maxLength: 2 }
);

// a command that has nothing to do with the `tsx` command, though it may say its name
const other = fc.constantFrom(
	'node --import tsx scripts/a.ts',
	'node --import=tsx scripts/a.ts',
	'vitest run scripts/tsx.spec.ts',
	'prettier --write "**/*.tsx"',
	'npx tsc --noEmit',
	'echo tsx',
	'echo "a; tsx b"',
	'eslint . 2>&1'
);
const tsx = fc
	.tuple(
		env,
		fc.constantFrom(
			'',
			'npx ',
			'npx --no-install ',
			'npx --yes ',
			'npm exec ',
			'npm exec -- ',
			'exec '
		),
		fc.constantFrom('tsx', 'node_modules/.bin/tsx', './node_modules/.bin/tsx'),
		script
	)
	.map(([vars, how, bin, path]) => `${vars.join('')}${how}${bin} ${path}`.trim());

const line = (commands: string[], joins: string[]) =>
	commands.map((c, i) => (i ? `${joins[i % joins.length] ?? ''}${c}` : c)).join('');
const joins = fc.array(then, { minLength: 1, maxLength: 4 });

describe('a command line', () => {
	it('that starts tsx anywhere is flagged, bare or in brackets', async () => {
		await holds(
			fc.property(
				fc.array(other, { maxLength: 3 }),
				fc.array(other, { maxLength: 3 }),
				tsx,
				joins,
				fc.boolean(),
				(before, after, command, between, bracketed) => {
					const part = bracketed ? `(${command})` : command;
					expect(startsTsx(line([...before, part, ...after], between))).toBe(true);
				}
			)
		);
	});

	it('that starts no tsx is not flagged', async () => {
		await holds(
			fc.property(fc.array(other), joins, (commands, between) => {
				expect(startsTsx(line(commands, between))).toBe(false);
			})
		);
	});
});

describe('the scripts reached', () => {
	const name = fc.constantFrom('a', 'b:c', 'd-e', 'f.g', 'quick:fix', 'h_1');
	const flags = fc.array(fc.constantFrom('--silent', '-s', '--if-present'), { maxLength: 2 });
	const call = fc
		.tuple(flags, fc.constantFrom('run', 'run-script'), flags, name)
		.map(([before, run, after, to]) => ({
			to,
			command: ['npm', ...before, run, ...after, to].join(' ')
		}));

	it('are every script a chain of npm runs leads to', async () => {
		await holds(
			fc.property(fc.array(call, { minLength: 1, maxLength: 6 }), then, (calls, join) => {
				const scripts: Record<string, string> = { root: calls.map((c) => c.command).join(join) };
				for (const { to } of calls) scripts[to] = 'tsc';
				expect(reached(scripts, ['root']).sort()).toEqual(
					[...new Set(['root', ...calls.map((c) => c.to)])].sort()
				);
			})
		);
	});
});
