// The stacks `nightjar doctor` takes a check to install for itself, for any check a repo may write.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import { installedByCheck, type Stack } from './install-commands.js';

// commands as a check holds them, each with the stack it installs
const COMMANDS: readonly (readonly [command: string, stack: Stack | null])[] = [
	['npm ci', 'node'],
	['npm install --no-audit', 'node'],
	['pnpm install --frozen-lockfile', 'node'],
	['bun install', 'node'],
	['yarn', 'node'],
	['yarn install --immutable', 'node'],
	['pip install -e .', 'python'],
	['pip3 install -r requirements.txt', 'python'],
	['python -m pip install .', 'python'],
	['python3 -m pip install pytest', 'python'],
	['uv sync', 'python'],
	['uv run pytest', 'python'],
	['uv pip install -e .', 'python'],
	['poetry install', 'python'],
	['npm test', null],
	['npm run install', null],
	['yarn test', null],
	['yarn --version', null],
	['pip list', null],
	['poetry run pytest', null],
	['uv --version', null],
	['pytest', null],
	['go mod download', null],
	['cargo fetch', null],
	['constructor', null],
	['__proto__ install', null],
	// quoted text is an argument, whatever it says
	['echo "npm ci"', null],
	['echo "no packages; npm ci"', null],
	["echo 'run (pip install x) first'", null],
	['git commit -m "a && uv sync && b"', null],
	['echo "say \\"hi; npm ci"', null],
	['echo \\"', null]
];

// variables set for one command
const VARIABLES = ['CI=1', 'A=', 'OPTS="--a --b"', "OPTS='x y'", 'SEP="a;b|c"', 'P=$HOME/x'];

const part = fc.record({
	command: fc.constantFrom(...COMMANDS),
	variables: fc.array(fc.constantFrom(...VARIABLES), { maxLength: 3 }),
	subshell: fc.boolean(),
	space: fc.constantFrom('', ' ', '  ', '\t')
});
const separator = fc.constantFrom('&&', '||', ';', '|', '\n', '\r\n');

describe('installedByCheck, for any check', () => {
	it('names a stack exactly when one of the commands installs it', async () => {
		await holds(
			fc.property(fc.array(fc.tuple(part, separator), { maxLength: 6 }), (parts) => {
				const check = parts
					.map(([{ command, variables, subshell, space }, next], i) => {
						const one = [...variables, command[0]].join(' ');
						const wrapped = subshell ? `(${one})` : one;
						return `${space}${wrapped}${space}${i === parts.length - 1 ? '' : next}`;
					})
					.join('');
				const wanted = parts.flatMap(([{ command }]) => command[1] ?? []);
				expect([...installedByCheck(check)].sort()).toEqual([...new Set(wanted)].sort());
			})
		);
	});

	it('answers any text with Node, Python, both or neither', async () => {
		const text = fc.oneof(
			fc.string({ unit: 'binary', maxLength: 200 }),
			fc
				.array(
					fc.constantFrom('"', "'", '\\', '&', '|', ';', '(', ' ', '=', 'A', 'npm ci', 'uv sync')
				)
				.map((words) => words.join(''))
		);
		await holds(
			fc.property(text, (check) => {
				for (const stack of installedByCheck(check)) expect(['node', 'python']).toContain(stack);
			})
		);
	});
});
