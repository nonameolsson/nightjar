// When a check on a branch is skipped, whatever was edited, committed, checked and set up before it.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { branchCheck } from './branch-check.js';
import type { CheckResult } from './check.js';
import { deps, setup, worldOf } from './fakes/build-world.js';
import { holds } from './fakes/property.js';

const FILES = ['a.txt', 'b.txt'];
const COMMANDS = ['make check', 'make all'];

const act = fc.oneof(
	{
		weight: 3,
		arbitrary: fc.record({
			kind: fc.constant('edit' as const),
			file: fc.constantFrom(...FILES),
			// few texts, so an edit often puts a file back as it was
			text: fc.constantFrom('one\n', 'two\n')
		})
	},
	// Nightjar's own commit of what the worktree holds; an `empty` one is made with nothing to commit too, as a Step's excuse is
	{
		weight: 3,
		arbitrary: fc.record({ kind: fc.constant('commit' as const), empty: fc.boolean() })
	},
	{ weight: 1, arbitrary: fc.constant({ kind: 'person' as const }) },
	{ weight: 1, arbitrary: fc.constant({ kind: 'setup' as const }) },
	// a piece of work ends: its check is skipped, or runs with this result
	{
		weight: 6,
		arbitrary: fc.record({
			kind: fc.constant('check' as const),
			end: fc.constantFrom('green', 'green', 'green', 'red', 'broken'),
			command: fc.constantFrom('make check', ...COMMANDS),
			forTicket: fc.boolean()
		})
	}
);

type Act = typeof act extends fc.Arbitrary<infer A> ? A : never;
type Files = ReadonlyMap<string, string>;

const same = (a: Files, b: Files) =>
	a.size === b.size && [...a].every(([file, text]) => b.get(file) === text);

const RESULTS = {
	green: { ok: true, tail: '' },
	red: { ok: false, tail: 'lint: 1 problem' },
	broken: { ok: false, tail: 'not found', broken: true }
} satisfies Record<string, CheckResult>;

// Plays the acts, and gives for each check whether it was skipped, and whether the check before it that ran was green on the same files, command and environment, with no `setup` and no commit since but Nightjar's own of those files.
async function play(acts: readonly Act[]) {
	const world = worldOf({ git: false, root: '/spec/app', env: {}, dir: '/spec' });
	const tree = await world.trees.open(
		world.root,
		world.worktrees,
		'nightjar/1-one-escape',
		'main',
		world.env
	);
	let result: CheckResult = RESULTS.green;
	const own = { ...setup(world) };
	const checks = branchCheck(
		{ ...deps(world), runCheck: () => Promise.resolve(result) },
		own,
		tree,
		() => undefined
	);
	// the files as the acts leave them, and as the last commit holds them
	let now = new Map<string, string>();
	let committed: Files = new Map();
	// the last check that ran, and whether what came after it still lets its result stand
	let last: { files: Files; end: string; command: string; forTicket: boolean } | null = null;
	let stands = false;
	const asked: { skipped: boolean; known: boolean }[] = [];
	for (const a of acts) {
		switch (a.kind) {
			case 'edit':
				world.trees.write(tree.at.folder, a.file, a.text);
				now = new Map(now).set(a.file, a.text);
				break;
			case 'commit': {
				const made = await tree.commitStep({
					workflow: 'w',
					step: 'lint',
					key: 'w/lint',
					after: null,
					summary: 'did it',
					session: 's',
					empty: a.empty
				});
				if (!made) break;
				if (last === null || !same(now, last.files) || same(now, committed)) stands = false;
				committed = now;
				break;
			}
			case 'person':
				world.trees.commitAsPerson(tree.at.folder, 'By hand', 'mine.txt');
				now = new Map(now).set('mine.txt', 'by hand\n');
				committed = new Map(committed).set('mine.txt', 'by hand\n');
				stands = false;
				break;
			case 'setup':
				checks.setupRan();
				stands = false;
				break;
			case 'check': {
				const { command, forTicket, end } = a;
				own.check = command;
				const work = { run: 'work' as const, ticket: null, session: 's', forTicket };
				const known =
					stands &&
					last !== null &&
					last.end === 'green' &&
					last.command === command &&
					last.forTicket === forTicket &&
					same(last.files, now);
				const skipped = await checks.skips(work, '#1');
				asked.push({ skipped, known });
				if (skipped) break;
				result = RESULTS[end];
				await checks.run(work);
				last = { files: now, end, command, forTicket };
				stands = true;
			}
		}
	}
	return asked;
}

it('skips a check only after a green one on the same files with the same command and environment, and then always', async () => {
	let skips = 0;
	await holds(
		fc.property(fc.array(act, { maxLength: 25 }), async (acts) => {
			for (const { skipped, known } of await play(acts)) {
				expect(skipped).toBe(known);
				if (skipped) skips += 1;
			}
		})
	);
	// the made-up acts do reach a skip, so the Property is not held by never skipping
	expect(skips).toBeGreaterThan(0);
});
