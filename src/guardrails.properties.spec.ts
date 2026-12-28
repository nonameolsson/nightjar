// The commands `doctor` says Nightjar never runs, for any scripts, targets and check lines a repo may have.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { detectGuards } from './detect-check.js';
import { holds } from './fakes/property.js';
import { unrunGuards } from './guardrails.js';

let root: string;
const fresh = () => mkdtempSync(join(tmpdir(), 'nightjar-guardrails-properties-'));
beforeAll(() => {
	root = fresh();
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const clear = () => {
	rmSync(root, { recursive: true, force: true });
	root = fresh();
};
const put = (file: string, text: string) => writeFileSync(join(root, file), text);
const manifest = (scripts: Record<string, string>) =>
	put('package.json', JSON.stringify({ scripts }));

const GUARDS = ['test', 'lint', 'typecheck'] as const;
type Guard = (typeof GUARDS)[number];
const BODIES: Record<Guard, string> = {
	test: 'vitest run',
	lint: 'eslint .',
	typecheck: 'tsc --noEmit'
};
// the same tools, run without the script
const DIRECT: Record<Guard, readonly string[]> = {
	test: ['vitest run', 'npx --no-install vitest', 'vitest --reporter="dot"'],
	lint: ['eslint src "a>b"', './node_modules/.bin/eslint .', "eslint --rule='x: <off>' ."],
	typecheck: ['tsc -b', 'npx tsc --noEmit', 'node_modules/.bin/tsc -p tsconfig.json']
};

// what may be written around a command without changing what it runs
const before = fc.constantFrom(
	'',
	'CI=1 ',
	'CI="true" ',
	"NODE_OPTIONS='--a --b' ",
	'TZ=UTC LANG="C" ',
	'cross-env FORCE_COLOR="1" '
);
const after = fc.constantFrom('', ' > out.log', ' 2>&1', ' >> "my log" 2>/dev/null', ' >&2');
const joiner = fc.constantFrom(' && ', '; ', ' || ', '\n', ' &&\r\n', ' && \\\n ');
const comment = fc.constantFrom('', ' # all of it', ' # not (this) && that');

// how one line is written; `pick` chooses among the ways to call
const writing = fc.record({
	pick: fc.nat(),
	before: fc.array(before, { minLength: 4, maxLength: 4 }),
	after: fc.array(after, { minLength: 4, maxLength: 4 }),
	joiner,
	comment
});
type Writing = typeof writing extends fc.Arbitrary<infer T> ? T : never;
const PLAIN: Writing = { pick: 0, before: [], after: [], joiner: ' && ', comment: '' };

const line = (calls: readonly string[], w: Writing) =>
	calls.map((call, i) => `${w.before[i % 4] ?? ''}${call}${w.after[i % 4] ?? ''}`).join(w.joiner) +
	w.comment;

const oneOf = (ways: readonly string[], pick: number) => ways[pick % ways.length] ?? '';

const LOCKFILES = { npm: 'package-lock.json', pnpm: 'pnpm-lock.yaml', yarn: 'yarn.lock' };
const callScript = (pm: keyof typeof LOCKFILES, name: string, pick: number) =>
	oneOf(
		[
			`${pm} run ${name}`,
			`${pm} run -s ${name}`,
			`${pm} --silent run ${name}`,
			`${pm} run ${name} -- --bail`,
			...(pm === 'npm' ? [] : [`${pm} ${name}`])
		],
		pick
	);

// the scripts that wrap one another, the check's first; `pre…` and `…` names meet on purpose
const LAYERS = ['all', 'ci:full', 'verify', 'preverify'] as const;

const chains = fc.record({
	pm: fc.constantFrom('npm' as const, 'pnpm' as const, 'yarn' as const),
	depth: fc.integer({ min: 0, max: LAYERS.length }),
	// the guards the check reaches, each from some depth of the chain, by its script or by its tool
	ran: fc.uniqueArray(
		fc.record({
			guard: fc.constantFrom(...GUARDS),
			at: fc.nat(LAYERS.length),
			byScript: fc.boolean(),
			hook: fc.constantFrom('', 'pre', 'post'),
			pick: fc.nat()
		}),
		{ selector: (r) => r.guard }
	),
	writings: fc.array(writing, { minLength: 16, maxLength: 16 }),
	loops: fc.boolean()
});

describe('unrunGuards, for any scripts, targets and check lines', () => {
	it('names exactly what no chain of package scripts reaches', async () => {
		await holds(
			fc.property(chains, ({ pm, depth, ran, writings, loops }) => {
				clear();
				put(LOCKFILES[pm], '');
				const scripts: Record<string, string> = { ...BODIES };
				let used = 0;
				const written = (calls: readonly string[]) =>
					line(calls, writings[used++ % writings.length] ?? PLAIN);
				const layers = LAYERS.slice(0, depth);
				const calls = (at: number, hook: string) => [
					...ran
						.filter((r) => Math.min(r.at, depth) === at && (at === 0 ? '' : r.hook) === hook)
						.map((r) =>
							r.byScript ? callScript(pm, r.guard, r.pick) : oneOf(DIRECT[r.guard], r.pick)
						),
					...(hook === '' && at < depth ? [callScript(pm, layers[at] ?? '', at)] : [])
				];
				layers.forEach((name, i) => {
					for (const hook of ['pre', '', 'post']) {
						const own = calls(i + 1, hook);
						// a script that calls back up must not be followed for ever
						if (hook === '' && loops) own.push(callScript(pm, LAYERS[0], 0));
						const key = `${hook}${name}`;
						if (own.length === 0 && hook !== '') continue;
						const body = own.length === 0 ? 'echo done' : written(own);
						scripts[key] = scripts[key] === undefined ? body : `${scripts[key]}\n${body}`;
					}
				});
				manifest(scripts);
				const unreached = GUARDS.filter((g) => !ran.some((r) => r.guard === g));
				const check = calls(0, '');
				expect(unrunGuards(root, [check.length === 0 ? 'true' : written(check)])).toEqual(
					unreached.map((g) => (g === 'test' ? `${pm} test` : `${pm} run ${g}`))
				);
			}),
			2_000
		);
	});

	it('names exactly what no chain of make targets reaches', async () => {
		const names = ['all', 'ci', 'verify'];
		const made = fc.record({
			depth: fc.integer({ min: 0, max: names.length }),
			ran: fc.uniqueArray(
				fc.record({
					guard: fc.constantFrom(...GUARDS),
					at: fc.nat(names.length),
					how: fc.constantFrom('need', 'recipe', 'tool')
				}),
				{ selector: (r) => r.guard }
			),
			mark: fc.constantFrom('', '@', '-', '+@'),
			make: fc.constantFrom('make', '$(MAKE)', '${MAKE}'),
			eol: fc.constantFrom('\n', '\r\n')
		});
		await holds(
			fc.property(made, ({ depth, ran, mark, make, eol }) => {
				clear();
				const layers = names.slice(0, depth);
				const at = (i: number) => ran.filter((r) => Math.min(r.at, depth) === i);
				const rules = layers.map((name, i) => {
					const here = at(i + 1);
					const needs = [
						...here.filter((r) => r.how === 'need').map((r) => r.guard),
						...(i + 1 < depth ? [layers[i + 1] ?? ''] : [])
					];
					const recipe = here
						.filter((r) => r.how !== 'need')
						.map((r) => (r.how === 'tool' ? BODIES[r.guard] : `${make} ${r.guard}`));
					return `${name}: ${needs.join(' ')} ## help\n${recipe.map((c) => `\t${mark}${c}\n`).join('')}`;
				});
				const guards = GUARDS.map((g) => `${g}:\n\t${BODIES[g]}\n`);
				put('Makefile', [...rules, ...guards].join('\n').replaceAll('\n', eol));
				const check = [
					...at(0).map((r) => (r.how === 'tool' ? BODIES[r.guard] : `make ${r.guard}`)),
					...(depth > 0 ? [`make ${layers[0] ?? ''}`] : [])
				];
				expect(unrunGuards(root, [check.join(' && ') || ':'])).toEqual(
					GUARDS.filter((g) => !ran.some((r) => r.guard === g)).map((g) => `make ${g}`)
				);
			}),
			2_000
		);
	});

	it('reaches by two commands together what each reaches alone, whatever hooks they share', async () => {
		// each name is the hook of another, and calls any of them, itself too
		const names = ['a', 'prea', 'preprea', 'posta', 'postposta'];
		const call = fc.constantFrom(...names).map((n) => `npm run ${n}`);
		const body = fc.oneof(fc.constantFrom('echo done', ...Object.values(BODIES)), call);
		await holds(
			fc.property(
				fc.record(Object.fromEntries(names.map((n) => [n, body]))),
				fc.array(call, { minLength: 2, maxLength: 3 }),
				(hooks, commands) => {
					clear();
					manifest({ ...BODIES, ...hooks });
					const alone = commands.map((c) => unrunGuards(root, [c]));
					expect(unrunGuards(root, commands)).toEqual(
						unrunGuards(root, []).filter((g) => alone.every((unrun) => unrun.includes(g)))
					);
				}
			),
			2_000
		);
	});

	// repos whose scripts and targets call one another in any way, readable or not
	const NAMES = [...GUARDS, 'a', 'prea', 'preprea', 'posta', 'pretest'];
	const word = fc.constantFrom(...NAMES, '*', 'a*', '**', '__proto__', '', '(', '[a', 'a+', '\\');
	const command = fc.oneof(
		{ weight: 6, arbitrary: word.map((n) => `npm run ${n}`) },
		{ weight: 2, arbitrary: word.map((n) => `make ${n}`) },
		{ weight: 2, arbitrary: word.map((n) => `just ${n}`) },
		{ weight: 2, arbitrary: word.map((n) => `run-s "${n}"`) },
		{ weight: 4, arbitrary: fc.constantFrom(...Object.values(BODIES), 'npm test', 'true', ':') },
		{ weight: 1, arbitrary: fc.constantFrom('sh ci.sh', 'echo "$(date)"', '(cd x)', '"', "'") },
		{ weight: 1, arbitrary: fc.string({ unit: 'binary' }) }
	);
	const commandLine = fc
		.tuple(fc.array(command, { maxLength: 3 }), joiner)
		.map(([commands, by]) => commands.join(by));
	const rulesFile = fc.option(
		fc.oneof(
			{
				weight: 4,
				arbitrary: fc
					.array(fc.tuple(fc.constantFrom(...NAMES), fc.array(word), commandLine), { maxLength: 6 })
					.map((rules) =>
						rules.map(([n, needs, body]) => `${n}: ${needs.join(' ')}\n\t${body}`).join('\n')
					)
			},
			{ weight: 1, arbitrary: fc.string({ unit: 'binary' }) }
		)
	);
	// mostly there, as a call of a script that is missing cannot be read through, which silences every warning
	const body = fc.option(
		fc.oneof(
			{ weight: 3, arbitrary: fc.constantFrom(...Object.values(BODIES), 'echo done') },
			{ weight: 2, arbitrary: word.map((n) => `npm run ${n}`) },
			{ weight: 1, arbitrary: commandLine }
		),
		{ freq: 12, nil: undefined }
	);
	const scripts = fc
		.record(Object.fromEntries(NAMES.map((n) => [n, body])))
		.map((all) =>
			Object.fromEntries(
				Object.entries(all).flatMap(([name, text]) =>
					text === undefined ? [] : [[name, text] as const]
				)
			)
		);
	const repos = fc.record({
		scripts: fc.option(scripts, { freq: 10 }),
		raw: fc.option(fc.oneof(fc.string({ unit: 'binary' }), fc.json()), { freq: 8 }),
		make: rulesFile,
		just: rulesFile
	});
	type Repo = typeof repos extends fc.Arbitrary<infer T> ? T : never;
	const lay = (repo: Repo) => {
		clear();
		if (repo.scripts !== null) manifest(repo.scripts);
		if (repo.raw !== null) put('package.json', repo.raw);
		if (repo.make !== null) put('Makefile', repo.make);
		if (repo.just !== null) put('justfile', repo.just);
	};
	const commandLines = fc.array(commandLine, { maxLength: 3 });

	it('is silenced by doing what the warning says', async () => {
		await holds(
			fc.property(repos, commandLines, commandLine, (repo, commands, quick) => {
				lay(repo);
				const named = unrunGuards(root, commands);
				expect(unrunGuards(root, [...commands, ...named])).toEqual([]);
				// for a check that can never fail, the warning offers them as the new check
				const offered = unrunGuards(root, ['true', quick]);
				if (offered.length > 0)
					expect(unrunGuards(root, [offered.join(' && '), quick])).toEqual([]);
			}),
			2_000
		);
	});

	it('does not heed the order of the commands, and never warns of more for one more', async () => {
		await holds(
			fc.property(repos, commandLines, commandLine, (repo, commands, more) => {
				lay(repo);
				const named = unrunGuards(root, [...commands, more]);
				expect(unrunGuards(root, [more, ...commands.toReversed()])).toEqual(named);
				const fewer = unrunGuards(root, commands);
				expect(fewer).toEqual(expect.arrayContaining(named));
			}),
			2_000
		);
	});

	it('judges each file’s command of one name, and is silent on one it cannot read', async () => {
		const LINTS = { npm: 'eslint .', make: 'ruff check .', just: 'cargo clippy' };
		const COMMANDS = { npm: 'npm run lint', make: 'make lint', just: 'just lint' };
		const tools = ['npm', 'make', 'just'] as const;
		const state = fc.constantFrom('absent', 'unreadable', 'unrun', 'run');
		await holds(
			fc.property(fc.record({ npm: state, make: state, just: state }), (states) => {
				clear();
				const body = (tool: (typeof tools)[number]) =>
					states[tool] === 'unreadable' ? 'sh lint.sh' : LINTS[tool];
				if (states.npm !== 'absent') manifest({ lint: body('npm') });
				if (states.make !== 'absent') put('Makefile', `lint:\n\t${body('make')}\n`);
				if (states.just !== 'absent') put('justfile', `lint:\n  ${body('just')}\n`);
				const having = (s: string) => tools.filter((t) => states[t] === s).map((t) => COMMANDS[t]);
				const known = having('unrun').length + having('run').length > 0;
				expect(unrunGuards(root, ['true', ...having('run')])).toEqual(
					known ? having('unrun') : having('unreadable').slice(0, 1)
				);
			})
		);
	});

	it('answers any repo, naming only commands it has, each once', async () => {
		await holds(
			fc.property(repos, commandLines, (repo, commands) => {
				lay(repo);
				const named = unrunGuards(root, commands);
				const forms = detectGuards(root).map((f) => f.map((d) => d.command));
				expect(new Set(named).size).toBe(named.length);
				for (const each of named) expect(forms.flat()).toContain(each);
			}),
			2_000
		);
	});
});
