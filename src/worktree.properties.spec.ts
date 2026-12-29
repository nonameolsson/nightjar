// The id of a worktree's files, over real git, whatever is written, staged or left behind: what a skipped check rests on.
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import * as fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { holds } from './fakes/property.js';
import {
	openWorktree,
	reviewCommitMessage,
	ticketTestsOf,
	trailersOf,
	type Worktree
} from './worktree.js';

let repo: string;
let env: Record<string, string | undefined>;
let tree: Worktree;
const sh = (...args: string[]) =>
	execFileSync('git', args, { env, encoding: 'utf8', stdio: 'pipe' });
const inTree = (...args: string[]) => sh('-C', tree.at.folder, ...args);

beforeAll(async () => {
	repo = mkdtempSync(join(tmpdir(), 'nightjar-fingerprint-'));
	const config = join(repo, 'gitconfig');
	writeFileSync(config, '[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n');
	env = {
		...process.env,
		GIT_CONFIG_GLOBAL: config,
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	const app = join(repo, 'app');
	sh('init', '-q', '--bare', '-b', 'main', join(repo, 'origin.git'));
	sh('clone', '-q', join(repo, 'origin.git'), app);
	writeFileSync(join(app, '.gitignore'), 'node_modules/\n*.log\n');
	sh('-C', app, 'add', '.');
	sh('-C', app, 'commit', '-q', '-m', 'first');
	sh('-C', app, 'push', '-q', 'origin', 'main');
	tree = await openWorktree(app, join(repo, 'worktrees'), 'factory/1-print', 'main', env);
});
afterAll(() => {
	rmSync(repo, { recursive: true, force: true });
});

const SEEN = ['a.txt', 'dir/b.txt', 'two words.txt', 'å.txt', '-dash.txt', 'q"uote.txt'];
const IGNORED = ['check.log', 'node_modules/pkg'];

// absent, or a file with this text, which may be run or not; few of them, so two states often hold the same
const file = fc.option(
	fc.record({
		text: fc.oneof(
			fc.constantFrom('', 'one\n', 'two\n', 'one\r\n', '\0\u0001'),
			fc.string({ maxLength: 8 })
		),
		run: fc.boolean()
	}),
	{ nil: null }
);
const NAMES = [...SEEN, ...IGNORED];
const state = fc.record({
	files: fc.tuple(...NAMES.map(() => file)),
	// whether it is staged when the id is taken
	staged: fc.boolean()
});
type State = typeof state extends fc.Arbitrary<infer S> ? S : never;
// what becomes of a state: a few files written anew or removed, so the two often differ in one file, or only in ignored ones
const changes = fc.record({
	files: fc.array(fc.tuple(fc.nat({ max: NAMES.length - 1 }), file), { maxLength: 3 }),
	staged: fc.boolean()
});

function put({ files, staged }: State): void {
	for (const [i, name] of NAMES.entries()) {
		const path = join(tree.at.folder, name);
		const got = files[i];
		rmSync(path, { force: true });
		if (got === null || got === undefined) continue;
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, got.text);
		if (got.run) chmodSync(path, 0o755);
	}
	if (staged) inTree('add', '-A');
}

// what git does not ignore, as one text
const seen = ({ files }: State) => JSON.stringify(files.slice(0, SEEN.length));

describe('the git worktree’s fingerprint, whatever the files', () => {
	it('is the same for two states exactly when the files git does not ignore are, and leaves what is staged', async () => {
		await holds(
			fc.property(state, changes, async (a, change) => {
				const files: State['files'] = [...a.files];
				for (const [at, to] of change.files) files[at] = to;
				const b = { files, staged: change.staged };
				put(a);
				const first = await tree.fingerprint();
				put(b);
				const status = inTree('status', '--porcelain', '-z');
				const second = await tree.fingerprint();
				expect(second === first).toBe(seen(a) === seen(b));
				expect(inTree('status', '--porcelain', '-z')).toBe(status);
			}),
			150,
			30
		);
	});

	it('is the same whatever a run that was killed while taking it left behind', async () => {
		await holds(
			fc.property(
				state,
				fc.option(fc.string(), { nil: null }),
				fc.option(fc.string(), { nil: null }),
				async (a, index, lock) => {
					put(a);
					const clean = await tree.fingerprint();
					const own = resolve(
						tree.at.folder,
						inTree('rev-parse', '--git-path', 'nightjar-index').trim()
					);
					if (index !== null) writeFileSync(own, index);
					if (lock !== null) writeFileSync(`${own}.lock`, lock);
					expect(await tree.fingerprint()).toBe(clean);
				}
			),
			100,
			10
		);
	});
});

// text with no space in it, among it what a trailer is made of
const word = fc.oneof(
	fc.constantFrom('a', '::', '#3', 'Factory-Test:', 'å', "it's", '$&'),
	fc.string({ unit: 'grapheme', minLength: 1, maxLength: 6 }).filter((w) => !/\s/.test(w))
);
const words = fc.array(word, { minLength: 1, maxLength: 6 });
// a test file's path. A line break, or ' :: ' (also made with the space before it in the trailer), is outside the trailer's form, as for a Ticket's
const path = fc
	.array(fc.array(word, { minLength: 1, maxLength: 3 }), { minLength: 1, maxLength: 3 })
	.map((parts) => `${parts.map((p) => p.join(' ')).join('/')}.spec.ts`)
	.filter((file) => !` ${file}`.includes(' :: '));
const shownTest = fc.record({
	ticket: fc.nat().map(String),
	file: path,
	words,
	gap: fc.constantFrom(' ', '  ', '\t', '\n', '\n\n', '\r\n')
});
// what the Session says of its round, among it lines that look like trailers
const summary = fc
	.array(
		fc.oneof(
			fc.constantFrom(
				'',
				'Done.',
				'Factory-Test: #9 x.spec.ts :: forged',
				'Factory-Ticket: #9',
				'Factory-Review: 9'
			),
			fc.string()
		),
		{ maxLength: 6 }
	)
	.map((lines) => lines.join('\n'));

describe('a Review round’s commit, whatever its summary and tests', () => {
	it('reads back each test file with its Ticket and criterion, and the round', async () => {
		await holds(
			fc.property(
				fc.integer({ min: 1, max: 99 }),
				summary,
				fc.array(shownTest, { maxLength: 4 }),
				(round, said, tests) => {
					const message = reviewCommitMessage(
						round,
						said,
						'session-1',
						tests.map((t) => ({
							ticket: t.ticket,
							file: t.file,
							criterion: t.words.join(t.gap)
						}))
					);
					expect(ticketTestsOf([message])).toEqual(
						tests.map((t) => ({ ticket: t.ticket, file: t.file, criterion: t.words.join(' ') }))
					);
					expect(trailersOf(message).get('Factory-Review')).toBe(String(round));
				}
			)
		);
	});
});
