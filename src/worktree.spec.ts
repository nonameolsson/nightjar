import { execFileSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { memoryWorktrees } from './fakes/worktree.js';
import { OUTPUT_LIMIT } from './git.js';
import {
	assumptionsOf,
	BASE_WORKTREE,
	BRANCH_PREFIX,
	branchFor,
	branchPrefixesOf,
	folderFor,
	isFeatureBranch,
	exploreFolder,
	openScratch,
	branchHead,
	branchPushed,
	evidenceBranchFor,
	openBaseWorktree,
	openWorktree,
	pagesOn,
	ticketAssumptionsOf,
	ticketSummariesOf,
	ticketTestsOf,
	testsShownOf,
	trailersOf,
	takeBranch,
	ticketCommitMessage,
	reviewCommitMessage,
	worktreesFor,
	addedLinesOf,
	rawDiffFiles,
	type OpenWorktree,
	type Worktree
} from './worktree.js';

describe("reading a branch's diff for the Tripwire check", () => {
	it('takes each file of a raw diff with its new blob id, and none for a file deleted', () => {
		const zero = '0'.repeat(40);
		const a = 'a'.repeat(40);
		const b = 'b'.repeat(40);
		const raw = `:100644 100644 ${a} ${b} M\0src/b.ts\0:100644 000000 ${a} ${zero} D\0eslint.config.js\0`;
		expect(rawDiffFiles(raw)).toEqual([
			{ file: 'eslint.config.js', content: null },
			{ file: 'src/b.ts', content: b }
		]);
	});

	it("takes each added line with its number in the new file, and no deleted file's, header or removed line", () => {
		const diff = [
			'diff --git a/a.ts b/a.ts',
			'--- a/a.ts',
			'+++ b/a.ts',
			'@@ -3 +3,2 @@',
			'-old',
			'+new',
			'+++ looks like a header',
			'@@ -10,0 +12 @@',
			"+it.skip('x')",
			'diff --git a/gone.ts b/gone.ts',
			'--- a/gone.ts',
			'+++ /dev/null',
			'@@ -1 +0,0 @@',
			'-it.skip(1)',
			'diff --git "a/odd \\"name\\".ts" "b/odd \\"name\\".ts"',
			'--- "a/odd \\"name\\".ts"',
			'+++ "b/odd \\"name\\".ts"',
			'@@ -0,0 +1 @@',
			'+// @ts-expect-error'
		].join('\n');
		expect(addedLinesOf(diff)).toEqual([
			{ file: 'a.ts', line: 3, text: 'new' },
			{ file: 'a.ts', line: 4, text: '++ looks like a header' },
			{ file: 'a.ts', line: 12, text: "it.skip('x')" },
			{ file: 'odd "name".ts', line: 1, text: '// @ts-expect-error' }
		]);
	});

	it('takes a path with a space as the name `--raw -z` gives, without the TAB git ends its header with', () => {
		const diff = [
			'diff --git a/my docs/a b.ts b/my docs/a b.ts',
			'--- a/my docs/a b.ts\t',
			'+++ b/my docs/a b.ts\t',
			'@@ -0,0 +1 @@',
			"+it.skip('x')"
		].join('\n');
		expect(addedLinesOf(diff)).toEqual([{ file: 'my docs/a b.ts', line: 1, text: "it.skip('x')" }]);
	});
});

describe('ticketCommitMessage', () => {
	it('puts an Assumptions paragraph of `- ` lines between the summary and the trailers', () => {
		expect(ticketCommitMessage('2', 'Share it', 'Done.\n', 's1', undefined, ['One.', 'Two.'])).toBe(
			'Share it (#2)\n\nDone.\n\nAssumptions:\n- One.\n- Two.\n\nFactory-Ticket: #2\nFactory-Session: s1'
		);
	});

	it('has no such paragraph when there are none, or only blank ones', () => {
		const plain = 'Share it (#2)\n\nDone.\n\nFactory-Ticket: #2\nFactory-Session: s1';
		expect(ticketCommitMessage('2', 'Share it', 'Done.', 's1')).toBe(plain);
		expect(ticketCommitMessage('2', 'Share it', 'Done.', 's1', undefined, [])).toBe(plain);
		expect(ticketCommitMessage('2', 'Share it', 'Done.', 's1', undefined, ['  ', '\n'])).toBe(
			plain
		);
	});

	it('keeps each Assumption on one line', () => {
		const message = ticketCommitMessage('2', 'Share it', 'Done.', 's1', undefined, ['A\n\nB  C']);
		expect(message).toContain('Assumptions:\n- A B C\n\nFactory-Ticket');
	});

	it('reads the same trailers with the paragraph as without it', () => {
		const without = ticketCommitMessage('2', 'Share it', 'Done.', 's1');
		const withThem = ticketCommitMessage('2', 'Share it', 'Done.', 's1', undefined, [
			'One.',
			'Key: value'
		]);
		expect(trailersOf(withThem)).toEqual(trailersOf(without));
		expect(trailersOf(withThem)).toEqual(
			new Map([
				['Factory-Ticket', '#2'],
				['Factory-Session', 's1']
			])
		);
	});
});

describe('testsShownOf', () => {
	it('reads each `Factory-Test` trailer of the last paragraph, and splits at the first separator', () => {
		const message = ticketCommitMessage(
			'2',
			'T',
			'Done.',
			's',
			{ k: 1, of: 2 },
			[],
			[],
			[
				{ file: 'src/a.spec.ts', criterion: 'a :: b' },
				{ file: 'src/b.spec.ts', criterion: 'c' }
			]
		);
		expect(testsShownOf(message)).toEqual([
			{ file: 'src/a.spec.ts', criterion: 'a :: b' },
			{ file: 'src/b.spec.ts', criterion: 'c' }
		]);
		expect(trailersOf(message).get('Factory-Take')).toBe('1/2');
	});

	it('reads none from a message without such trailers, one in the summary, or one without a criterion', () => {
		expect(testsShownOf(ticketCommitMessage('2', 'T', 'Done.', 's'))).toEqual([]);
		expect(
			testsShownOf('T (#2)\n\nFactory-Test: src/a.spec.ts :: in the summary\n\nFactory-Ticket: #2')
		).toEqual([]);
		expect(testsShownOf('T (#2)\n\nFactory-Test: src/a.spec.ts\nFactory-Test:  :: x')).toEqual([]);
	});

	it('gives the Tickets a list of commit messages built with their tests, and skips a commit that is no Ticket’s', () => {
		const shown = [{ file: 'src/a.spec.ts', criterion: 'a' }];
		expect(
			ticketTestsOf([
				ticketCommitMessage('2', 'T', 'Done.', 's', undefined, [], [], shown),
				'Answer the Review\n\nFactory-Review: 1\nFactory-Test: src/z.spec.ts :: z'
			])
		).toEqual([{ ticket: '2', file: 'src/a.spec.ts', criterion: 'a' }]);
	});

	it('reads a Review round’s trailers, each naming its Ticket', () => {
		const shown = [
			{ ticket: '2', file: 'src/a b.spec.ts', criterion: 'a' },
			{ ticket: '3', file: 'src/c.spec.ts', criterion: 'c' }
		];
		expect(ticketTestsOf([reviewCommitMessage(1, 'Done.', 's', shown)])).toEqual(shown);
	});

	it('adds what a Review round names for a file, and replaces it with what a later commit of the Ticket names', () => {
		const file = 'src/a.spec.ts';
		const built = (criterion: string) =>
			ticketCommitMessage('2', 'T', 'Done.', 's', undefined, [], [], [{ file, criterion }]);
		const round = reviewCommitMessage(1, 'Done.', 's', [{ ticket: '2', file, criterion: 'b' }]);
		const named = (criterion: string) => ({ ticket: '2', file, criterion });
		expect(ticketTestsOf([built('a'), round])).toEqual([named('a'), named('b')]);
		expect(ticketTestsOf([built('a'), round, built('c')])).toEqual([named('c')]);
	});
});

describe('assumptionsOf', () => {
	it('reads back what the message lists, and none when it lists none', () => {
		const listed = ticketCommitMessage('2', 'T', 'Done.', 's', undefined, [
			'One.',
			'Two, with: a colon.'
		]);
		expect(assumptionsOf(listed)).toEqual(['One.', 'Two, with: a colon.']);
		expect(assumptionsOf(ticketCommitMessage('2', 'T', 'Done.', 's'))).toEqual([]);
		expect(assumptionsOf('By hand')).toEqual([]);
	});

	it('reads only the paragraph just before the trailers', () => {
		const message =
			'T (#2)\n\nAssumptions:\n- In the summary.\n\nMore summary.\n\nFactory-Ticket: #2';
		expect(assumptionsOf(message)).toEqual([]);
	});
});

describe('ticketAssumptionsOf', () => {
	it('gives each Ticket commit its Assumptions in order, and skips the commits that built none', () => {
		expect(
			ticketAssumptionsOf([
				ticketCommitMessage('2', 'A', 'Done.', 's', undefined, ['One.']),
				'By hand',
				ticketCommitMessage('3', 'B', 'Done.', 's')
			])
		).toEqual([
			{ ticket: '2', assumptions: ['One.'] },
			{ ticket: '3', assumptions: [] }
		]);
	});
});

describe('ticketSummariesOf', () => {
	const line = (message: string) => ticketSummariesOf([message])[0]?.line;

	it('gives each Ticket the first line of its last commit’s summary, in order, and skips the commits that built none', () => {
		expect(
			ticketSummariesOf([
				ticketCommitMessage('2', 'A', 'Escapes once.\n\nIn src/a.ts.', 's', undefined, ['One.']),
				'By hand',
				ticketCommitMessage('3', 'B', 'Uses it.\nEverywhere.', 's'),
				ticketCommitMessage('2', 'A', 'Escapes once, again.', 's'),
				reviewCommitMessage(1, 'Fixed it.', 's')
			])
		).toEqual([
			{ ticket: '2', line: 'Escapes once, again.' },
			{ ticket: '3', line: 'Uses it.' }
		]);
	});

	it('drops the mark of a heading or a list item, and gives the title when there is no summary', () => {
		expect(line(ticketCommitMessage('2', 'T', '## Escapes once (#9)\n\nMore.', 's'))).toBe(
			'Escapes once (#9)'
		);
		expect(line(ticketCommitMessage('2', 'T', '- Escapes once\n- Uses it', 's'))).toBe(
			'Escapes once'
		);
		expect(line(ticketCommitMessage('2', 'Share it', '', 's'))).toBe('Share it');
		expect(line(ticketCommitMessage('2', 'Share it', '', 's', undefined, ['One.']))).toBe(
			'Share it'
		);
	});
});

describe('worktreesFor', () => {
	it('keeps the worktrees in a Nightjar folder in the home directory, one per checkout', () => {
		const one = worktreesFor('/home/ann', '/work/app');
		const other = worktreesFor('/home/ann', '/elsewhere/app');
		expect(one).toMatch(/^\/home\/ann\/\.nightjar\/worktrees\/app-[0-9a-f]{8}$/);
		expect(other).toMatch(/^\/home\/ann\/\.nightjar\/worktrees\/app-[0-9a-f]{8}$/);
		expect(one).not.toBe(other);
		expect(worktreesFor('/home/ann', '/work/app')).toBe(one);
	});
});

describe('ticketCommitMessage and pagesOn', () => {
	it('writes one Factory-Page trailer per page on one line, and reads them back by Ticket', () => {
		const message = ticketCommitMessage(
			'2',
			'Share it',
			'Done.',
			's1',
			undefined,
			[],
			[{ path: '/share', shows: 'a\nb  ' }]
		);
		expect(message.split('\n').at(-1)).toBe('Factory-Page: /share a b');
		expect(pagesOn([{ message }])).toEqual([{ ticket: '2', path: '/share', shows: 'a b' }]);
	});

	it("leaves out a trailer that is no page the capture may open, and a commit that is no Ticket's", () => {
		const ticket = `Share it (#2)\n\nDone.\n\nFactory-Ticket: #2\nFactory-Page: http://evil.example/ x\nFactory-Page: //evil.example x\nFactory-Page: /ok fine`;
		const step = `w: lint\n\nok\n\nFactory-Step: w/lint\nFactory-Page: /step x`;
		expect(pagesOn([{ message: ticket }, { message: step }])).toEqual([
			{ ticket: '2', path: '/ok', shows: 'fine' }
		]);
	});
});

describe('a branch prefix of factory.json', () => {
	it("starts a Feature branch with it, and keeps the default factory/ one Nightjar's too", () => {
		expect(branchFor('12', 'Dark mode', 'nightjar/')).toBe('nightjar/12-dark-mode');
		expect(branchPrefixesOf(undefined)).toEqual(['factory/']);
		expect(branchPrefixesOf('factory/')).toEqual(['factory/']);
		expect(branchPrefixesOf('nightjar/')).toEqual(['nightjar/', 'factory/']);
		const both = branchPrefixesOf('nightjar/');
		expect(isFeatureBranch('factory/12-dark-mode', '12', 'Dark mode', both)).toBe(true);
		expect(isFeatureBranch('nightjar/12-dark-mode', '12', 'Dark mode', both)).toBe(true);
		expect(isFeatureBranch('other/12-dark-mode', '12', 'Dark mode', both)).toBe(false);
		expect(isFeatureBranch('nightjar/12-dark-mode', '12', 'Dark mode', ['factory/'])).toBe(false);
	});

	it("keeps a factory/ branch in its folder as before, and gives another prefix's its whole name", () => {
		expect(folderFor('/w', 'factory/12-dark-mode')).toBe(join('/w', '12-dark-mode'));
		expect(folderFor('/w', 'team/nj/12-dark-mode')).toBe(join('/w', 'team-nj-12-dark-mode'));
	});
});

describe('branchFor', () => {
	it('names the branch by the Feature and a short slug of its title', () => {
		expect(branchFor('12', 'Add a "dark" mode — at last!')).toBe(
			'factory/12-add-a-dark-mode-at-last'
		);
		expect(branchFor('7', '???')).toBe('factory/7');
	});

	it('keeps a key such as PROJ-123 as it is, and turns what a branch name cannot hold into a dash', () => {
		expect(branchFor('PROJ-123', 'Escape')).toBe('factory/PROJ-123-escape');
		expect(branchFor('team/a b:1', 'Escape')).toBe('factory/team-a-b-1-escape');
	});
});

describe('evidenceBranchFor', () => {
	it("names the branch's evidence branch by its name after factory/, outside BRANCH_PREFIX, so no listing of Nightjar's branches reads it as a Feature's", () => {
		const branch = branchFor('12', 'Dark mode');
		expect(evidenceBranchFor(branch)).toBe('factory-evidence/12-dark-mode');
		expect(evidenceBranchFor(branch).startsWith(BRANCH_PREFIX)).toBe(false);
	});
});

// What the contract needs of an adapter beyond the seam: a way to play the Session that leaves files.
interface Harness {
	readonly open: OpenWorktree;
	readonly worktrees: string;
	write(tree: Worktree, file: string, text?: string): void;
	has(tree: Worktree, file: string): boolean;
	// the files written and not committed
	left(tree: Worktree): string[];
	// the first lines of the branch's own commits, newest first
	subjects(tree: Worktree): string[];
	// the whole message of the branch's newest commit
	message(tree: Worktree): string;
	// the files a side branch keeps
	kept(tree: Worktree, side: string): string[];
	// a person's own commit of one file on the branch, with no trailer
	personCommit(tree: Worktree, file: string): void;
	// a commit of one file on a base branch, made on the first; a Feature's branch holds it only once it is merged in, and a reopened worktree sees it
	moveBase(baseBranch: string, file: string, text: string): void;
}

// The real adapter runs real git over a repo made once for the file, and each test takes a branch of its own.
let repo: string;
let env: Record<string, string | undefined>;
let bases = 0;
const sh = (...args: string[]) =>
	execFileSync('git', args, { env, encoding: 'utf8', stdio: 'pipe' }).trim();

beforeAll(() => {
	repo = mkdtempSync(join(tmpdir(), 'nightjar-worktree-'));
	const config = join(repo, 'gitconfig');
	// git starts gc and maintenance detached, and they can still be writing when the folder is removed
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
	sh('init', '-q', '--bare', '-b', 'main', join(repo, 'origin.git'));
	sh('clone', '-q', join(repo, 'origin.git'), join(repo, 'app'));
	writeFileSync(join(repo, 'app', 'README.md'), 'hello\n');
	sh('-C', join(repo, 'app'), 'add', '.');
	sh('-C', join(repo, 'app'), 'commit', '-q', '-m', 'first');
	sh('-C', join(repo, 'app'), 'push', '-q', 'origin', 'main');
});
// removing the many temp repos can pass the default 10s hook timeout when the whole suite runs under load
afterAll(() => rmSync(repo, { recursive: true, force: true }), 60_000);

const inTree = (tree: Worktree, ...args: string[]) => sh('-C', tree.at.folder, ...args);

const lines = (text: string) => text.split('\n').filter(Boolean);

function gitHarness(): Harness {
	const worktrees = join(repo, 'worktrees');
	return {
		worktrees,
		open: (_root, folders, branch, baseBranch) =>
			openWorktree(join(repo, 'app'), folders, branch, baseBranch, env),
		write: (tree, file, text = 'work\n') => writeFileSync(join(tree.at.folder, file), text),
		has: (tree, file) => existsSync(join(tree.at.folder, file)),
		left: (tree) => lines(inTree(tree, 'status', '--porcelain')).map((l) => l.slice(3)),
		subjects: (tree) => lines(inTree(tree, 'log', '--format=%s', `${tree.at.base}..HEAD`)),
		message: (tree) => inTree(tree, 'log', '-1', '--format=%B'),
		kept: (tree, side) => lines(inTree(tree, 'show', '--name-only', '--format=', side)),
		personCommit: (tree, file) => {
			writeFileSync(join(tree.at.folder, file), 'by hand\n');
			inTree(tree, 'add', '-A');
			inTree(tree, 'commit', '-q', '-m', 'By hand');
		},
		moveBase: (baseBranch, file, text) => {
			const exists = sh('ls-remote', '--heads', join(repo, 'origin.git'), baseBranch) !== '';
			const clone = join(repo, `base-${String((bases += 1))}`);
			sh('clone', '-q', '-b', exists ? baseBranch : 'main', join(repo, 'origin.git'), clone);
			if (!exists) sh('-C', clone, 'checkout', '-q', '-b', baseBranch);
			writeFileSync(join(clone, file), text);
			sh('-C', clone, 'add', '-A');
			sh('-C', clone, 'commit', '-q', '-m', `The base writes ${file}`);
			sh('-C', clone, 'push', '-q', 'origin', baseBranch);
		}
	};
}

function memoryHarness(): Harness {
	const trees = memoryWorktrees();
	return {
		worktrees: '/memory/worktrees',
		open: trees.open,
		write: (tree, file, text) => trees.write(tree.at.folder, file, text),
		has: (tree, file) => trees.has(tree.at.folder, file),
		left: (tree) => trees.left(tree.at.folder),
		subjects: (tree) => trees.subjects(tree.at.folder),
		message: (tree) => (trees.messages(tree.at.folder)[0] ?? '').trim(),
		kept: (_tree, side) => trees.sides.get(side) ?? [],
		personCommit: (tree, file) => trees.commitAsPerson(tree.at.folder, 'By hand', file),
		moveBase: (baseBranch, file, text) => {
			trees.moveBase(baseBranch, file, text);
		}
	};
}

const adapters: [string, () => Harness][] = [
	['git', gitHarness],
	['in-memory', memoryHarness]
];

describe.each(adapters)('the %s worktree', (_name, make) => {
	let n = 0;
	// a Feature's worktree on a branch of its own
	const fresh = async () => {
		const world = make();
		const branch = `factory/${String((n += 1))}-feature`;
		const tree = await world.open('/unused', world.worktrees, branch, 'main', {});
		return { world, branch, tree };
	};

	it('saves each Pull check’s whole log where the Session reads it, and no commit or change holds it', async () => {
		const { world, tree } = await fresh();
		const paths = await tree.savePullLogs(['one\ntwo', undefined, 'three']);
		expect(paths).toEqual(['.factory/check/pull/1.log', undefined, '.factory/check/pull/3.log']);
		expect(await tree.read('.factory/check/pull/1.log')).toBe('one\ntwo');
		expect(await tree.read('.factory/check/pull/2.log')).toBeNull();
		expect(await tree.read('.factory/check/pull/3.log')).toBe('three');
		expect(world.left(tree)).toEqual([]);
		// the next round's logs replace these
		expect(await tree.savePullLogs([undefined])).toEqual([undefined]);
		expect(await tree.read('.factory/check/pull/1.log')).toBeNull();
	});

	it('opens on the base with nothing built, set up, or left', async () => {
		const { world, tree } = await fresh();
		expect(tree.at).toMatchObject({ base: 'origin/main' });
		expect(await tree.ahead()).toBe(0);
		expect(await tree.built()).toEqual(new Set());
		expect(await tree.stepsDone()).toEqual(new Set());
		expect(await tree.setupStatus()).toBe('fresh');
		expect(world.left(tree)).toEqual([]);
	});

	it('names the base commit the branch holds, which a move of the base changes only once it is merged in', async () => {
		const { world, branch, tree } = await fresh();
		const held = await tree.baseCommit();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		world.moveBase('main', `moved-${branch.replace(/\W/g, '-')}.txt`, 'from the base\n');
		const reopened = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(await reopened.baseCommit()).toBe(held);
		await reopened.mergeBase();
		await reopened.commitConflictFix(1, 'Took it.', 's2');
		expect(await reopened.baseCommit()).not.toBe(held);
	});

	it('reads a file of the worktree, and says none when it has none', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'x.md');
		expect(await tree.read('x.md')).toBe('work\n');
		expect(await tree.read('none.md')).toBeNull();
	});

	it.runIf(_name === 'git')(
		'reads no file that a symlink or a directory puts out of reach',
		async () => {
			const { tree } = await fresh();
			const outside = mkdtempSync(join(tmpdir(), 'outside-'));
			writeFileSync(join(outside, 'secret.md'), 'secret\n');
			symlinkSync(join(outside, 'secret.md'), join(tree.at.folder, 'link.md'));
			symlinkSync(outside, join(tree.at.folder, 'dir'));
			expect(await tree.read('link.md')).toBeNull();
			expect(await tree.read('dir/secret.md')).toBeNull();
			expect(await tree.read('.')).toBeNull();
			rmSync(outside, { recursive: true, force: true });
		}
	);

	it('commits what a session left, naming the Ticket, and says when it left nothing', async () => {
		const { world, tree } = await fresh();
		expect(await tree.commitTicket('2', 'Share it', 'Done.', 's1')).toBe(false);

		world.write(tree, 'a.txt');
		expect(await tree.commitTicket('2', 'Share it', 'Done.', 's1')).toBe(true);
		expect(world.subjects(tree)).toEqual(['Share it (#2)']);
		expect(await tree.built()).toEqual(new Set(['2']));
		expect(await tree.ahead()).toBe(1);
		expect(world.left(tree)).toEqual([]);
		expect(world.has(tree, 'a.txt')).toBe(true);
	});

	it('commits a Ticket the branch already did as a commit with no change, which still names the Ticket and counts as built', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(
			await tree.commitTicket(
				'3',
				'Use it',
				'Already there.',
				's2',
				undefined,
				[],
				undefined,
				[],
				true
			)
		).toBe(true);
		expect(world.subjects(tree)).toEqual(['Use it (#3)', 'Share it (#2)']);
		expect(await tree.built()).toEqual(new Set(['2', '3']));
		expect(await tree.ahead()).toBe(2);
		expect(world.left(tree)).toEqual([]);
	});

	it("writes each page a Session named as a Factory-Page trailer on its Ticket's commit, which a reopened worktree reads back in Build order", async () => {
		const { world, branch, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket(
			'2',
			'Share it',
			'Done.',
			's1',
			undefined,
			[],
			[
				{ path: '/share', shows: 'the share button \n  copies a link  ' },
				{ path: '/', shows: 'the home page' }
			]
		);
		world.write(tree, 'b.txt');
		await tree.commitStep({
			workflow: 'w',
			step: 'lint',
			key: 'w/lint',
			after: '2',
			summary: 'ok',
			session: 's'
		});
		world.write(tree, 'c.txt');
		await tree.commitTicket(
			'3',
			'Use it',
			'Done.',
			's2',
			undefined,
			[],
			[{ path: '/use', shows: 'it is used' }]
		);
		expect(await tree.built()).toEqual(new Set(['2', '3']));
		const reopened = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(await reopened.pages()).toEqual([
			{ ticket: '2', path: '/share', shows: 'the share button copies a link' },
			{ ticket: '2', path: '/', shows: 'the home page' },
			{ ticket: '3', path: '/use', shows: 'it is used' }
		]);
	});

	it('writes a Ticket’s Assumptions between its summary and its trailers, and reads them back', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1', undefined, [
			'Used the older helper.',
			'Put it in\nsrc/a.ts, as the others are.'
		]);
		expect(world.message(tree)).toBe(
			[
				'Share it (#2)',
				'',
				'Done.',
				'',
				'Assumptions:',
				'- Used the older helper.',
				'- Put it in src/a.ts, as the others are.',
				'',
				'Factory-Ticket: #2',
				'Factory-Session: s1'
			].join('\n')
		);
		expect(await tree.headTrailers()).toEqual(
			new Map([
				['Factory-Ticket', '#2'],
				['Factory-Session', 's1']
			])
		);
		expect(await tree.built()).toEqual(new Set(['2']));
		expect(await tree.assumptions()).toEqual([
			{
				ticket: '2',
				assumptions: ['Used the older helper.', 'Put it in src/a.ts, as the others are.']
			}
		]);
	});

	it('writes the test files a Ticket names with the criterion each shows as trailers, and reads them back with each Ticket from the branch’s own commits', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket(
			'2',
			'Share it',
			'Done.',
			's1',
			undefined,
			['Used the older helper.'],
			[],
			[
				{ file: 'src/a.spec.ts', criterion: 'one module\n exports   escapeHtml' },
				{ file: 'e2e/a.e2e.ts', criterion: 'the page shows it: with a colon' }
			]
		);
		expect(world.message(tree)).toBe(
			[
				'Share it (#2)',
				'',
				'Done.',
				'',
				'Assumptions:',
				'- Used the older helper.',
				'',
				'Factory-Ticket: #2',
				'Factory-Session: s1',
				'Factory-Test: src/a.spec.ts :: one module exports escapeHtml',
				'Factory-Test: e2e/a.e2e.ts :: the page shows it: with a colon'
			].join('\n')
		);
		world.write(tree, 'b.txt');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2');
		world.write(tree, 'c.txt');
		await tree.commitTicket(
			'4',
			'More',
			'Done.',
			's3',
			undefined,
			[],
			[],
			[{ file: 'src/c.spec.ts', criterion: 'it is used' }]
		);

		// the trailers do not hide the Assumptions or the other trailers
		expect((await tree.assumptions()).slice(0, 2)).toEqual([
			{ ticket: '2', assumptions: ['Used the older helper.'] },
			{ ticket: '3', assumptions: [] }
		]);
		expect(await tree.summaries()).toEqual(
			['2', '3', '4'].map((ticket) => ({ ticket, line: 'Done.' }))
		);
		expect(await tree.built()).toEqual(new Set(['2', '3', '4']));
		expect(await tree.testsShown()).toEqual([
			{ ticket: '2', file: 'src/a.spec.ts', criterion: 'one module exports escapeHtml' },
			{ ticket: '2', file: 'e2e/a.e2e.ts', criterion: 'the page shows it: with a colon' },
			{ ticket: '4', file: 'src/c.spec.ts', criterion: 'it is used' }
		]);
	});

	it('names no test in a commit when none is given, or only blank ones', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket(
			'2',
			'Share it',
			'Done.',
			's1',
			undefined,
			[],
			[],
			[
				{ file: ' ', criterion: 'x' },
				{ file: 'src/a.spec.ts', criterion: '  ' }
			]
		);
		expect(world.message(tree)).toBe(
			'Share it (#2)\n\nDone.\n\nFactory-Ticket: #2\nFactory-Session: s1'
		);
		expect(await tree.testsShown()).toEqual([]);
	});

	it('writes no Assumptions paragraph for a Ticket that named none', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1', undefined, []);
		expect(world.message(tree)).toBe(
			'Share it (#2)\n\nDone.\n\nFactory-Ticket: #2\nFactory-Session: s1'
		);
		expect(await tree.assumptions()).toEqual([{ ticket: '2', assumptions: [] }]);
	});

	it('reads back each built Ticket’s Assumptions in the order built, from the branch’s own commits', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1', undefined, ['First.']);
		world.personCommit(tree, 'hand.txt');
		world.write(tree, 'b.txt');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2', undefined, ['Second.', 'Third.']);
		world.write(tree, 'c.txt');
		await tree.commitStep({
			workflow: 'w',
			step: 'lint',
			key: 'w/lint',
			after: '3',
			summary: 'ok',
			session: 's'
		});
		expect(await tree.assumptions()).toEqual([
			{ ticket: '2', assumptions: ['First.'] },
			{ ticket: '3', assumptions: ['Second.', 'Third.'] }
		]);
	});

	it('commits what a Step left under its key, and says when it left nothing', async () => {
		const { world, tree } = await fresh();
		const step = {
			workflow: 'w',
			step: 'lint',
			key: 'w/lint',
			after: '2',
			summary: 'ok',
			session: 's'
		};
		expect(await tree.commitStep(step)).toBe(false);

		world.write(tree, 'lint.txt');
		expect(await tree.commitStep(step)).toBe(true);
		expect(world.subjects(tree)).toEqual(['w: lint (after #2)']);
		expect(await tree.stepsDone()).toEqual(new Set(['w/lint']));
		expect(await tree.built()).toEqual(new Set());
	});

	it('commits a Step that left nothing when it asks for an empty commit, so its message and key stay on the branch', async () => {
		const { world, tree } = await fresh();
		const step = {
			workflow: 'w',
			step: 'changelog',
			key: 'w/changelog',
			after: null,
			summary: 'No entry.\n\nChangelog: none, a typo',
			session: 's'
		};
		expect(await tree.commitStep({ ...step, empty: true })).toBe(true);
		expect(world.subjects(tree)).toEqual(['w: changelog']);
		expect(world.message(tree)).toContain('Changelog: none, a typo');
		expect(await tree.stepsDone()).toEqual(new Set(['w/changelog']));
	});

	it('keeps a Take on a side branch, counts the lines it changes, and moves the branch to it', async () => {
		const { world, branch, tree } = await fresh();
		const before = await tree.head();
		world.write(tree, 'a.txt');
		world.write(tree, 'b.txt');
		expect(await tree.commitTicket('2', 'Share it', 'Done.', 's1', { k: 2, of: 3 })).toBe(true);
		expect((await tree.headTrailers()).get('Factory-Take')).toBe('2/3');
		expect(await tree.linesSince(before)).toBe(2);
		const diff = await tree.diffSince(before, 60_000);
		expect(diff.truncated).toBe(false);
		expect(diff.text).toContain('+++ b/a.txt');
		expect(diff.text).toContain('+++ b/b.txt');
		expect(await tree.diffSince(before, 10)).toEqual({
			text: diff.text.slice(0, 10),
			truncated: true
		});
		const side = takeBranch(branch, '2', 2);
		expect(side).toBe(`${branch}-take-2-2`);
		await tree.keep(side);
		await tree.revert(before);
		expect(await tree.ahead()).toBe(0);
		expect(world.has(tree, 'a.txt')).toBe(false);

		await tree.adopt(side);
		expect(world.subjects(tree)).toEqual(['Share it (#2)']);
		expect(await tree.built()).toEqual(new Set(['2']));
		expect(world.has(tree, 'b.txt')).toBe(true);
		expect(world.left(tree)).toEqual([]);
		// the side branch is gone once the branch holds its commit
		await expect(tree.adopt(side)).rejects.toThrow();
	});

	it('discards what a session left onto a side branch, and leaves the worktree clean', async () => {
		const { world, branch, tree } = await fresh();
		const before = await tree.head();
		world.write(tree, 'a.txt');

		expect(await tree.discard(before, '2')).toBe(`${branch}-attempt-2`);
		expect(world.has(tree, 'a.txt')).toBe(false);
		expect(world.left(tree)).toEqual([]);
		expect(await tree.head()).toBe(before);
		expect(world.kept(tree, `${branch}-attempt-2`)).toEqual(['a.txt']);
	});

	it('discards a commit the session made as well, so the Ticket is not built', async () => {
		const { world, tree } = await fresh();
		const before = await tree.head();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		world.write(tree, 'b.txt');

		expect(await tree.discard(before, '2')).not.toBeNull();
		expect(await tree.built()).toEqual(new Set());
		expect(await tree.ahead()).toBe(0);
		expect(world.has(tree, 'a.txt')).toBe(false);
		expect(world.has(tree, 'b.txt')).toBe(false);
	});

	it('restores a snapshot of the uncommitted work, losing the file a failed try left after it', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'built.txt');
		const mark = await tree.snapshot();
		world.write(tree, 'junk.txt');

		await tree.restore(mark);
		expect(world.has(tree, 'junk.txt')).toBe(false);
		expect(world.has(tree, 'built.txt')).toBe(true);
	});

	it('gives the same files one fingerprint, which each file added or changed moves and its own commit does not', async () => {
		const { world, tree } = await fresh();
		const empty = await tree.fingerprint();
		world.write(tree, 'a.txt', 'one\n');
		const one = await tree.fingerprint();
		expect(one).not.toBe(empty);
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await tree.fingerprint()).toBe(one);
		world.write(tree, 'a.txt', 'two\n');
		expect(await tree.fingerprint()).not.toBe(one);
		world.write(tree, 'a.txt', 'one\n');
		expect(await tree.fingerprint()).toBe(one);
	});

	it('names the commit its own commit of the files was made on, and none for any other head', async () => {
		const { world, branch, tree } = await fresh();
		const start = await tree.head();
		expect(await tree.committedOn(await tree.fingerprint())).toBeNull();
		const other = await tree.fingerprint();
		world.write(tree, 'a.txt');
		const files = await tree.fingerprint();
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await tree.committedOn(files)).toBe(start);
		expect(await tree.committedOn(other)).toBeNull();

		// a commit with no change in it, such as one that holds an excuse line
		await tree.commitStep({
			workflow: 'w',
			step: 'changelog',
			key: 'w/changelog',
			after: null,
			summary: 'Changelog: none, nothing to see',
			session: 's2',
			empty: true
		});
		expect(await tree.fingerprint()).toBe(files);
		expect(await tree.committedOn(files)).toBeNull();

		world.personCommit(tree, 'mine.txt');
		expect(await tree.committedOn(await tree.fingerprint())).toBeNull();

		world.moveBase('main', `print-${branch.replace(/\W/g, '-')}.txt`, 'from the base\n');
		const reopened = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(await reopened.baseMerge()).toBe('merged');
		expect(await reopened.committedOn(await reopened.fingerprint())).toBeNull();
	});

	it('discards nothing, and keeps no branch, when the session left nothing', async () => {
		const { tree } = await fresh();
		expect(await tree.discard(await tree.head(), '2')).toBeNull();
	});

	it('reverts a Step to where it was, keeping nothing of it', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		const before = await tree.head();
		world.write(tree, 'lint.txt');
		await tree.commitStep({
			workflow: 'w',
			step: 'lint',
			key: 'w/lint',
			after: null,
			summary: '',
			session: 's'
		});
		world.write(tree, 'more.txt');

		await tree.revert(before);
		expect(await tree.head()).toBe(before);
		expect(await tree.stepsDone()).toEqual(new Set());
		expect(await tree.built()).toEqual(new Set(['2']));
		expect(world.has(tree, 'lint.txt')).toBe(false);
		expect(world.left(tree)).toEqual([]);
	});

	it('goes on in the worktree a stopped run left: its commits and setup kept, its dirt cleaned', async () => {
		const { world, branch, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		await tree.markSetUp();
		world.write(tree, 'half-done.txt');

		const again = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(again.at).toEqual(tree.at);
		expect(await again.built()).toEqual(new Set(['2']));
		expect(await again.setupStatus()).toBe('done');
		expect(world.has(again, 'half-done.txt')).toBe(false);
		expect(world.left(again)).toEqual([]);
	});

	it("reads the Feature's diff, and cuts it at the limit", async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');

		const whole = await tree.diff(10_000);
		expect(whole.truncated).toBe(false);
		expect(whole.text).toContain('+++ b/a.txt');
		expect(await tree.diff(10)).toEqual({ text: whole.text.slice(0, 10), truncated: true });
	});

	it("lists the files the branch changes against its base, in its commits and not yet committed, and none of the base's own", async () => {
		const { world, tree } = await fresh();
		expect(await tree.branchFiles()).toEqual([]);
		world.write(tree, 'b.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		world.write(tree, 'a.txt');
		expect(await tree.branchFiles()).toEqual(['a.txt', 'b.txt']);
	});

	it("reads what the branch's commits change against its base: each file with its content id, and each line added where it stands", async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.ts', 'one\n// eslint-disable-next-line\n');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		const first = await tree.branchChanges();
		expect(first.changed.map((c) => c.file)).toEqual(['a.ts']);
		expect(first.changed[0]?.content).toEqual(expect.any(String));
		expect(first.added).toEqual([
			{ file: 'a.ts', line: 1, text: 'one' },
			{ file: 'a.ts', line: 2, text: '// eslint-disable-next-line' }
		]);

		world.write(tree, 'a.ts', 'one\ntwo\n// eslint-disable-next-line\n');
		await tree.commitTicket('3', 'Share it more', 'Done.', 's2');
		const second = await tree.branchChanges();
		expect(second.changed[0]?.content).not.toBe(first.changed[0]?.content);
		expect(second.added.map((l) => [l.line, l.text])).toEqual([
			[1, 'one'],
			[2, 'two'],
			[3, '// eslint-disable-next-line']
		]);
	});

	// Undo it on a Tripwire's step on the Feature page (docs/adr/0066)
	it("undoes the branch's change to the files a person asked, as one commit of its own, each back as the base has it", async () => {
		const world = make();
		world.moveBase('undo-base', 'a.json', '{}\n');
		const branch = `factory/${String((n += 1))}-undo`;
		const tree = await world.open('/unused', world.worktrees, branch, 'undo-base', {});
		world.write(tree, 'a.json', '{"a":1}\n');
		world.write(tree, 'b.json', '{}\n');
		world.write(tree, 'c.ts', 'kept\n');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		// a file left in the folder is no part of the undo
		world.write(tree, 'd.txt', 'not mine\n');

		expect(await tree.undoFiles(['a.json', 'b.json'])).toMatch(/\S/);

		expect(world.subjects(tree)).toEqual(['Undo the change to 2 files', 'Share it (#2)']);
		expect(world.message(tree)).toContain('Factory-Undo: a.json\nFactory-Undo: b.json');
		expect((await tree.branchChanges()).changed.map((c) => c.file)).toEqual(['c.ts']);
		expect(await tree.read('a.json')).toBe('{}\n');
		expect(world.left(tree)).toEqual(['d.txt']);
		// nothing is left to undo
		expect(await tree.undoFiles(['a.json', 'b.json'])).toBeNull();
		expect(world.subjects(tree)).toHaveLength(2);
	});

	it('commits a Pull-check fix as a new commit with its round, and counts the fixes on the branch', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await tree.pullFixes()).toBe(0);
		expect(await tree.commitPullFix(1, 'Pinned the Node version.', 's1')).toBe(false);

		world.write(tree, 'ci.txt');
		expect(await tree.commitPullFix(1, 'Pinned the Node version.', 's1')).toBe(true);
		expect(world.subjects(tree)).toEqual(['Fix the Pull checks, round 1', 'Share it (#2)']);
		expect(await tree.pullFixes()).toBe(1);
		expect(await tree.built()).toEqual(new Set(['2']));
		world.write(tree, 'ci2.txt');
		await tree.commitPullFix(2, 'Again.', 's1');
		expect(await tree.pullFixes()).toBe(2);
		expect(Object.fromEntries(await tree.headTrailers())).toEqual({
			'Factory-Pull-Fix': '2',
			'Factory-Session': 's1'
		});
	});

	it('counts the Pull-check fixes again in a later run, from the trailers alone', async () => {
		const { world, branch, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		world.write(tree, 'ci.txt');
		await tree.commitPullFix(1, 'Pinned the Node version.', 's1');
		world.write(tree, 'ci2.txt');
		await tree.commitPullFix(2, 'Set TZ.', 's1');

		const again = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(await again.pullFixes()).toBe(2);
		expect((await again.headTrailers()).get('Factory-Pull-Fix')).toBe('2');
	});

	it('commits a Feedback round naming the feedback it answered, and reads every answered id again in a later run', async () => {
		const { world, branch, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await tree.answeredFeedback()).toEqual(new Set());
		expect(await tree.commitFeedback(['comment:12'], 'Renamed it.', 's2')).toBeNull();

		world.write(tree, 'b.txt');
		const short = await tree.commitFeedback(['comment:12', 'review:4'], 'Renamed it.', 's2');
		expect(short).toMatch(/^[0-9a-f]{7,}$/);
		expect(world.subjects(tree)).toEqual(['Answer feedback on the pull request', 'Share it (#2)']);
		expect(Object.fromEntries(await tree.headTrailers())).toEqual({
			'Factory-Feedback': 'comment:12, review:4',
			'Factory-Session': 's2'
		});
		world.write(tree, 'c.txt');
		await tree.commitFeedback(['check:7'], 'Fixed the test.', 's3');
		world.personCommit(tree, 'mine.txt');

		const again = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(await again.answeredFeedback()).toEqual(new Set(['comment:12', 'review:4', 'check:7']));
		expect(await again.built()).toEqual(new Set(['2']));
	});

	it('gives the short id of the commit that answered each piece of feedback, with no id for a commit that answered none', async () => {
		const { world, branch, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await tree.feedbackCommits()).toEqual(new Map());

		world.write(tree, 'b.txt');
		const first = await tree.commitFeedback(['comment:12', 'review:4'], 'Renamed it.', 's2');
		const second = await tree.commitFeedback(
			['comment:13'],
			'Kept it as it is.',
			's3',
			undefined,
			true
		);
		world.personCommit(tree, 'mine.txt');

		const again = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(await again.feedbackCommits()).toEqual(
			new Map([
				['comment:12', first],
				['review:4', first],
				['comment:13', second]
			])
		);
	});

	it('counts the Feedback rounds a request for changes or a person’s picks started, and not those a Go did', async () => {
		const { world, branch, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await tree.feedbackAsked()).toBe(0);
		world.write(tree, 'b.txt');
		await tree.commitFeedback(['comment:12'], 'Renamed it.', 's2', 'comment:12');
		world.write(tree, 'c.txt');
		await tree.commitFeedback(['comment:13'], 'Kept it.', 's3');
		await tree.commitFeedback(['comment:14'], 'Kept it as it is.', 's4', 'comment:14', true);

		const again = await world.open('/unused', world.worktrees, branch, 'main', {});
		expect(await again.feedbackAsked()).toBe(2);
	});

	it('commits a Feedback round that changed no file when asked to, as a round of picked Choices is, with its trailer', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		const short = await tree.commitFeedback(
			['comment:9'],
			'Kept it as it is.',
			's2',
			undefined,
			true
		);
		expect(short).toMatch(/^[0-9a-f]{7,}$/);
		expect(world.subjects(tree)).toEqual(['Answer feedback on the pull request', 'Share it (#2)']);
		expect(await tree.answeredFeedback()).toEqual(new Set(['comment:9']));
	});

	it('commits a Review round as its own commit, naming its round and its Session, and says when it changed no file', async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await tree.commitReview(1, 'Fixed the off-by-one.', 's4')).toBe(false);

		world.write(tree, 'b.txt');
		expect(await tree.commitReview(1, 'Fixed the off-by-one.', 's4')).toBe(true);
		expect(world.subjects(tree)).toEqual(['Answer the Review, round 1', 'Share it (#2)']);
		expect(Object.fromEntries(await tree.headTrailers())).toEqual({
			'Factory-Review': '1',
			'Factory-Session': 's4'
		});
		expect(await tree.built()).toEqual(new Set(['2']));
	});

	it('keeps a thrown-away Review round on the -attempt-review side branch', async () => {
		const { world, branch, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		const before = await tree.head();
		world.write(tree, 'b.txt');

		expect(await tree.discard(before, 'review')).toBe(`${branch}-attempt-review`);
		expect(world.kept(tree, `${branch}-attempt-review`)).toEqual(['b.txt']);
		expect(await tree.built()).toEqual(new Set(['2']));
	});

	// A Feature that built Ticket #2 on `shared.txt`, on a base branch of its own; `reopen` takes the base as it is by then, as a run does that opens the worktree again.
	const forked = async () => {
		const world = make();
		n += 1;
		const base = `moving-${String(n)}`;
		const branch = `factory/${String(n)}-feature`;
		world.moveBase(base, 'seed.txt', 'seed\n');
		const reopen = () => world.open('/unused', world.worktrees, branch, base, {});
		const first = await reopen();
		world.write(first, 'shared.txt');
		await first.commitTicket('2', 'Share it', 'Done.', 's1');
		const moveBase = (file: string, text: string) => world.moveBase(base, file, text);
		return { world, branch, reopen, moveBase };
	};

	it('counts no change to a file that stands as the base has it now, though the branch was cut before the base wrote it', async () => {
		const { world, reopen, moveBase } = await forked();
		const line = '// eslint-disable-next-line\n';
		moveBase('seed.txt', 'grown\n');
		moveBase('copied.ts', line);
		moveBase('differs.ts', 'from the base\n');
		// one the branch leaves as it was cut is the base's change, not the branch's
		moveBase('base.txt', 'from the base\n');
		const tree = await reopen();
		world.write(tree, 'seed.txt', 'grown\n');
		world.write(tree, 'copied.ts', line);
		world.write(tree, 'differs.ts', line);
		await tree.commitTicket('3', 'Copy it', 'Done.', 's2');

		const { changed, added } = await tree.branchChanges();
		expect(changed.map((c) => c.file)).toEqual(['differs.ts', 'shared.txt']);
		expect(added.map((l) => l.file)).toEqual(['differs.ts', 'shared.txt']);
	});

	it('merges a base that wrote the same file differently, naming the conflicting file and not the others', async () => {
		const { world, reopen, moveBase } = await forked();
		moveBase('base.txt', 'from the base\n');
		moveBase('shared.txt', 'from the base\n');
		const tree = await reopen();

		expect(await tree.mergeBase()).toEqual({ kind: 'conflicts', files: ['shared.txt'] });
		expect(await tree.ahead()).toBe(1);
		expect(world.has(tree, 'base.txt')).toBe(true);
	});

	it('commits a resolved merge as one commit with its round and Session, and keeps every earlier commit', async () => {
		const { world, reopen, moveBase } = await forked();
		moveBase('base.txt', 'from the base\n');
		moveBase('shared.txt', 'from the base\n');
		const tree = await reopen();
		await tree.mergeBase();
		world.write(tree, 'shared.txt');

		expect(await tree.commitConflictFix(1, 'Kept both.', 's5')).toBe(true);
		expect(world.subjects(tree)).toEqual([
			`Merge ${tree.at.base} into the branch, conflict fix round 1`,
			'Share it (#2)'
		]);
		expect(Object.fromEntries(await tree.headTrailers())).toEqual({
			'Factory-Conflicts': '1',
			'Factory-Session': 's5'
		});
		expect(await tree.built()).toEqual(new Set(['2']));
		expect(await tree.conflictFixes()).toBe(1);
		expect(world.has(tree, 'base.txt')).toBe(true);
		expect(world.left(tree)).toEqual([]);
	});

	it('leaves a merge that completes ready to commit the same way', async () => {
		const { world, reopen, moveBase } = await forked();
		moveBase('base.txt', 'from the base\n');
		const tree = await reopen();

		expect(await tree.mergeBase()).toEqual({ kind: 'clean' });
		expect(await tree.commitConflictFix(1, 'Nothing to resolve.', 's5')).toBe(true);
		expect(world.subjects(tree)).toHaveLength(2);
		expect(await tree.conflictFixes()).toBe(1);
		expect(world.has(tree, 'base.txt')).toBe(true);
	});

	it('merges nothing, and commits nothing, when the branch already holds the base', async () => {
		const { world, reopen, moveBase } = await forked();
		const tree = await reopen();

		expect(await tree.mergeBase()).toEqual({ kind: 'clean' });
		expect(await tree.commitConflictFix(1, 'Nothing.', 's5')).toBe(false);
		expect(world.subjects(tree)).toEqual(['Share it (#2)']);

		moveBase('base.txt', 'from the base\n');
		const later = await reopen();
		await later.mergeBase();
		await later.commitConflictFix(1, 'Took it.', 's5');
		const merged = await reopen();
		expect(await merged.mergeBase()).toEqual({ kind: 'clean' });
		expect(await merged.commitConflictFix(2, 'Nothing.', 's5')).toBe(false);
	});

	it('commits no merge when none was begun', async () => {
		const { tree } = await fresh();
		expect(await tree.commitConflictFix(1, 'Nothing.', 's5')).toBe(false);
		expect(await tree.conflictFixes()).toBe(0);
	});

	it('counts the Conflict fixes again in a later run, from the trailers alone', async () => {
		const { reopen, moveBase } = await forked();
		for (const round of [1, 2]) {
			moveBase(`base${String(round)}.txt`, 'from the base\n');
			const tree = await reopen();
			expect(await tree.conflictFixes()).toBe(round - 1);
			await tree.mergeBase();
			await tree.commitConflictFix(round, 'Took it.', 's5');
		}

		const again = await reopen();
		expect(await again.conflictFixes()).toBe(2);
		expect((await again.headTrailers()).get('Factory-Conflicts')).toBe('2');
		expect(await again.built()).toEqual(new Set(['2']));
	});

	it('lists the files the branch edits that its base had, not those it adds or the base wrote since', async () => {
		const { world, reopen, moveBase } = await forked();
		const tree = await reopen();
		world.write(tree, 'seed.txt');
		await tree.commitTicket('3', 'Change the seed', 'Done.', 's2');
		moveBase('later.txt', 'from the base\n');
		const merging = await reopen();
		await merging.mergeBase();
		await merging.commitConflictFix(1, 'Took it.', 's5');

		expect(await merging.branchEdits()).toEqual(['seed.txt']);
	});

	it('keeps a thrown-away Conflict fix on the -attempt-conflicts side branch, and the merge is gone', async () => {
		const { world, branch, reopen, moveBase } = await forked();
		moveBase('base.txt', 'from the base\n');
		moveBase('shared.txt', 'from the base\n');
		const tree = await reopen();
		const before = await tree.head();
		await tree.mergeBase();

		const side = `${branch}-attempt-conflicts`;
		expect(await tree.discard(before, 'conflicts')).toBe(side);
		expect(world.kept(tree, side).sort()).toEqual(['base.txt', 'shared.txt']);
		expect(await tree.head()).toBe(before);
		expect(world.left(tree)).toEqual([]);
		expect(world.has(tree, 'base.txt')).toBe(false);
		expect(await tree.commitConflictFix(1, 'Nothing.', 's5')).toBe(false);
		expect(await tree.mergeBase()).toEqual({ kind: 'conflicts', files: ['shared.txt'] });
	});

	it('reads the base commits the branch lacks, naming the files each writes, and cuts them at the limit', async () => {
		const { reopen, moveBase } = await forked();
		moveBase('early.txt', 'from the base\n');
		const tree = await reopen();
		await tree.mergeBase();
		await tree.commitConflictFix(1, 'Took it.', 's5');
		moveBase('later.txt', 'from the base\n');
		moveBase('shared.txt', 'from the base\n');
		const merging = await reopen();

		const got = await merging.baseCommits(10_000);
		expect(got.truncated).toBe(false);
		expect(got.text).toContain('later.txt');
		expect(got.text).toContain('shared.txt');
		expect(got.text).not.toContain('early.txt');
		// what a Session is given while the merge is pending, as before it
		await merging.mergeBase();
		expect(await merging.baseCommits(10_000)).toEqual(got);
		expect(await merging.baseCommits(5)).toEqual({ text: got.text.slice(0, 5), truncated: true });
	});

	it('says the branch is behind its base while the base holds commits it lacks, and not once they are merged', async () => {
		const { reopen, moveBase } = await forked();
		expect(await (await reopen()).behindBase()).toBe(false);
		moveBase('base.txt', 'from the base\n');
		const tree = await reopen();
		expect(await tree.behindBase()).toBe(true);
		await tree.mergeBase();
		await tree.commitConflictFix(1, 'Took it.', 's5');
		expect(await tree.behindBase()).toBe(false);
	});

	it('lists every file a pending merge and what was written after it change against the head commit', async () => {
		const { world, reopen, moveBase } = await forked();
		const tree = await reopen();
		expect(await tree.changed()).toEqual([]);
		moveBase('base.txt', 'from the base\n');
		moveBase('shared.txt', 'from the base\n');
		const merging = await reopen();
		await merging.mergeBase();
		world.write(merging, 'new.txt');
		expect(await merging.changed()).toEqual(['base.txt', 'new.txt', 'shared.txt']);
	});

	it("keeps the files only the base wrote out of the branch's own, while their merge is pending and once it is committed", async () => {
		const { world, reopen, moveBase } = await forked();
		moveBase('base.txt', 'from the base\n');
		moveBase('edited.txt', 'from the base\n');
		moveBase('shared.txt', 'from the base\n');
		const merging = await reopen();
		await merging.mergeBase();
		// the Session resolves the conflict, and changes one of the base's files too
		world.write(merging, 'shared.txt', 'both\n');
		world.write(merging, 'edited.txt', 'both\n');
		world.write(merging, 'new.txt');
		const own = ['edited.txt', 'new.txt', 'shared.txt'];
		expect(await merging.branchFiles()).toEqual(own);
		await merging.commitConflictFix(1, 'Kept both.', 's5');
		expect(await merging.branchFiles()).toEqual(own);
	});

	it('names the base commit a pending merge takes in as the one the branch holds, as it is once that is committed', async () => {
		const { reopen, moveBase } = await forked();
		const held = await (await reopen()).baseCommit();
		moveBase('base.txt', 'from the base\n');
		const tree = await reopen();
		expect(await tree.baseCommit()).toBe(held);
		await tree.mergeBase();
		const merging = await tree.baseCommit();
		expect(merging).not.toBe(held);
		await tree.commitConflictFix(1, 'Took it.', 's5');
		expect(await tree.baseCommit()).toBe(merging);
	});

	it('lists a file by its name as it is, though the name holds a character outside ASCII, a quote or a space', async () => {
		const world = make();
		const base = `names-${String((n += 1))}`;
		world.moveBase(base, 'größe.txt', 'from the base\n');
		const tree = await world.open('/unused', world.worktrees, `factory/${base}`, base, {});
		const before = await tree.head();
		world.write(tree, 'größe.txt');
		world.write(tree, 'prüf.spec.ts');
		const names = ['größe.txt', 'prüf.spec.ts'];
		// not yet committed, one of them untracked
		expect(await tree.branchFiles()).toEqual(names);
		expect(await tree.filesSince(before)).toEqual(names);
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		world.write(tree, 'a "b" c.txt');
		expect(await tree.changed()).toEqual(['a "b" c.txt']);
		expect(await tree.branchFiles()).toEqual(['a "b" c.txt', ...names]);
		expect(await tree.filesSince(before)).toEqual(['a "b" c.txt', ...names]);
		expect(await tree.branchEdits()).toEqual(['größe.txt']);
	});

	it('reads no base commits when the branch holds the base', async () => {
		const { reopen } = await forked();
		expect(await (await reopen()).baseCommits(10_000)).toEqual({ text: '', truncated: false });
	});

	it('keeps the merge pending when a fix round restores a snapshot of what the Session left', async () => {
		const { world, reopen, moveBase } = await forked();
		moveBase('shared.txt', 'from the base\n');
		const tree = await reopen();
		await tree.mergeBase();
		world.write(tree, 'shared.txt');
		const mark = await tree.snapshot();
		world.write(tree, 'junk.txt');
		await tree.restore(mark);

		expect(world.has(tree, 'junk.txt')).toBe(false);
		expect(await tree.commitConflictFix(1, 'Kept both.', 's5')).toBe(true);
		expect(await tree.mergeBase()).toEqual({ kind: 'clean' });
		expect(await tree.commitConflictFix(2, 'Nothing.', 's5')).toBe(false);
	});

	it('makes a Base merge of a base the branch is behind: one commit with a Factory-Base trailer naming the base commit, every earlier commit kept', async () => {
		const { world, reopen, moveBase } = await forked();
		moveBase('base.txt', 'from the base\n');
		const tree = await reopen();
		expect(await tree.behindBase()).toBe(true);

		expect(await tree.baseMerge()).toBe('merged');
		expect(world.subjects(tree)).toEqual([
			`Merge ${tree.at.base} into the branch`,
			'Share it (#2)'
		]);
		expect(Object.fromEntries(await tree.headTrailers())).toEqual({
			'Factory-Base': await tree.baseCommit()
		});
		expect(await tree.behindBase()).toBe(false);
		expect(await tree.built()).toEqual(new Set(['2']));
		expect(await tree.conflictFixes()).toBe(0);
		expect(world.has(tree, 'base.txt')).toBe(true);
		expect(world.left(tree)).toEqual([]);
		// nothing is left pending for a Conflict fix to commit
		expect(await tree.commitConflictFix(1, 'Nothing.', 's5')).toBe(false);
	});

	it('makes no Base merge when the branch holds its base, nor a second one once it has made one', async () => {
		const { world, reopen, moveBase } = await forked();
		const tree = await reopen();
		const head = await tree.head();
		expect(await tree.baseMerge()).toBe('none');
		expect(await tree.head()).toBe(head);
		expect(world.subjects(tree)).toEqual(['Share it (#2)']);

		moveBase('base.txt', 'from the base\n');
		expect(await (await reopen()).baseMerge()).toBe('merged');
		const merged = await reopen();
		const after = await merged.head();
		expect(await merged.baseMerge()).toBe('none');
		expect(await merged.head()).toBe(after);
		expect(world.subjects(merged)).toHaveLength(2);
	});

	it('undoes a Base merge that would conflict: the head, the files and the merge state are as they were', async () => {
		const { world, reopen, moveBase } = await forked();
		moveBase('base.txt', 'from the base\n');
		moveBase('shared.txt', 'from the base\n');
		const tree = await reopen();
		const head = await tree.head();

		expect(await tree.baseMerge()).toBe('conflicts');
		expect(await tree.head()).toBe(head);
		expect(world.subjects(tree)).toEqual(['Share it (#2)']);
		expect(world.has(tree, 'base.txt')).toBe(false);
		expect(world.left(tree)).toEqual([]);
		expect(await tree.changed()).toEqual([]);
		expect(await tree.behindBase()).toBe(true);
		// no merge is pending, and a Conflict fix's own merge starts from the same place
		expect(await tree.commitConflictFix(1, 'Nothing.', 's5')).toBe(false);
		expect(await tree.mergeBase()).toEqual({ kind: 'conflicts', files: ['shared.txt'] });
	});

	it('takes the base in with no merge commit when the branch has no commit of its own', async () => {
		const world = make();
		n += 1;
		const base = `idle-${String(n)}`;
		const reopen = () =>
			world.open('/unused', world.worktrees, `factory/${String(n)}-idle`, base, {});
		world.moveBase(base, 'seed.txt', 'seed\n');
		await reopen();
		world.moveBase(base, 'base.txt', 'from the base\n');
		const tree = await reopen();
		expect(await tree.behindBase()).toBe(true);

		expect(await tree.baseMerge()).toBe('merged');
		expect(await tree.ahead()).toBe(0);
		expect(await tree.behindBase()).toBe(false);
		expect(await tree.baseMerge()).toBe('none');
	});

	it('leaves setup stale when a Base merge took in a lock file', async () => {
		const { reopen, moveBase } = await forked();
		await (await reopen()).markSetUp();
		moveBase('package-lock.json', '{"cross-spawn":"7.1.2"}\n');
		const tree = await reopen();
		expect(await tree.setupStatus()).toBe('done');

		expect(await tree.baseMerge()).toBe('merged');
		expect(await tree.setupStatus()).toBe('stale');
	});

	it("reads the head commit's trailers, and none from a person's own commit", async () => {
		const { world, tree } = await fresh();
		world.write(tree, 'a.txt');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(Object.fromEntries(await tree.headTrailers())).toEqual({
			'Factory-Ticket': '#2',
			'Factory-Session': 's1'
		});

		world.personCommit(tree, 'mine.txt');
		expect(await tree.headTrailers()).toEqual(new Map());
	});
});

describe('the git worktree’s fingerprint', () => {
	let n = 0;
	// a worktree whose branch holds the committed files .gitignore, kept.txt and gone.txt, with the fingerprint of them
	const opened = async () => {
		const world = gitHarness();
		const base = `print-${String((n += 1))}`;
		world.moveBase(base, '.gitignore', 'node_modules/\n*.log\n');
		const tree = await world.open('/unused', world.worktrees, `factory/${base}`, base, {});
		world.write(tree, 'kept.txt', 'one\n');
		world.write(tree, 'gone.txt', 'one\n');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		return { world, tree, before: await tree.fingerprint() };
	};
	const path = (tree: Worktree, file: string) => join(tree.at.folder, file);

	it.each<[string, (tree: Worktree) => void]>([
		['an untracked file', (tree) => writeFileSync(path(tree, 'new.txt'), 'new\n')],
		[
			'a file added',
			(tree) => {
				writeFileSync(path(tree, 'new.txt'), 'new\n');
				inTree(tree, 'add', 'new.txt');
			}
		],
		['a file changed', (tree) => writeFileSync(path(tree, 'kept.txt'), 'two\n')],
		['a file removed', (tree) => rmSync(path(tree, 'gone.txt'))]
	])('changes with %s, and stays the same once Nightjar commits it', async (_what, change) => {
		const { tree, before } = await opened();
		change(tree);
		const after = await tree.fingerprint();
		expect(after).not.toBe(before);
		await tree.commitReview(1, 'Fixed.', 's2');
		expect(await tree.fingerprint()).toBe(after);
	});

	it('does not change with a file git ignores', async () => {
		const { tree, before } = await opened();
		mkdirSync(path(tree, 'node_modules'));
		writeFileSync(path(tree, 'node_modules/pkg'), 'x\n');
		writeFileSync(path(tree, 'check.log'), 'x\n');
		expect(await tree.fingerprint()).toBe(before);
	});

	it('leaves what is staged as it was, and nothing of its own behind', async () => {
		const { tree } = await opened();
		writeFileSync(path(tree, 'staged.txt'), 'x\n');
		inTree(tree, 'add', 'staged.txt');
		writeFileSync(path(tree, 'kept.txt'), 'two\n');
		writeFileSync(path(tree, 'new.txt'), 'x\n');
		const status = inTree(tree, 'status', '--porcelain');
		await tree.fingerprint();
		expect(inTree(tree, 'status', '--porcelain')).toBe(status);
		const gitFolder = resolve(tree.at.folder, inTree(tree, 'rev-parse', '--git-dir'));
		expect(readdirSync(gitFolder).filter((f) => f.startsWith('nightjar-index'))).toEqual([]);
	});

	it('still answers after a run killed while taking it left its lock behind', async () => {
		const { tree, before } = await opened();
		const gitFolder = resolve(tree.at.folder, inTree(tree, 'rev-parse', '--git-dir'));
		writeFileSync(join(gitFolder, 'nightjar-index.lock'), '');
		expect(await tree.fingerprint()).toBe(before);
	});

	it('sees an edit of the same length made at once after git last read the file', async () => {
		const { tree } = await opened();
		for (const text of ['aaa\n', 'bbb\n', 'ccc\n']) {
			writeFileSync(path(tree, 'kept.txt'), text);
			inTree(tree, 'add', '-A');
			const was = await tree.fingerprint();
			writeFileSync(path(tree, 'kept.txt'), 'xxx\n');
			expect(await tree.fingerprint()).not.toBe(was);
		}
	});
});

describe('the git worktree setup', () => {
	let n = 0;
	const opened = async () => {
		const world = gitHarness();
		const base = `with-deps-${String((n += 1))}`;
		world.moveBase(base, '.gitignore', 'node_modules/\n.venv/\n');
		const open = () => world.open('/unused', world.worktrees, `factory/${base}`, base, {});
		return { open, tree: await open() };
	};
	const commitAll = (tree: Worktree) => {
		const git = (...args: string[]) => execFileSync('git', args, { cwd: tree.at.folder });
		git('add', '-A');
		git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', 'inputs');
	};
	const install = (tree: Worktree, dir: string) => {
		mkdirSync(join(tree.at.folder, dir), { recursive: true });
		writeFileSync(join(tree.at.folder, dir, 'pkg'), 'x\n');
	};

	it('opens a worktree that keeps a cut Session as it stands, and cleans it again once the note is gone', async () => {
		const { open, tree } = await opened();
		writeFileSync(join(tree.at.folder, 'half-done.txt'), 'work\n');
		await tree.writeCutNote('{"session":"s1"}\n');

		const kept = await open();
		expect(await kept.cutNote()).toBe('{"session":"s1"}\n');
		expect(await kept.changed()).toEqual(['half-done.txt']);

		await kept.writeCutNote(null);
		const cleaned = await open();
		expect(await cleaned.cutNote()).toBeNull();
		expect(await cleaned.changed()).toEqual([]);
	});

	it('says the setup is lost when a folder it left is gone from a reused worktree, and done again once it is back', async () => {
		const { open, tree } = await opened();
		install(tree, 'node_modules');
		install(tree, '.venv');
		await tree.markSetUp();
		expect(await (await open()).setupStatus()).toBe('done');

		rmSync(join(tree.at.folder, 'node_modules'), { recursive: true });
		expect(await (await open()).setupStatus()).toBe('lost');

		install(tree, 'node_modules');
		expect(await (await open()).setupStatus()).toBe('done');
	});

	it('says the setup is stale when a lock file, .nvmrc or mise.toml changed since it ran, and done once it ran again', async () => {
		const { open, tree } = await opened();
		// committed, as a merge or a pull brings it: opening the worktree cleans what is not
		const put = (file: string, text: string) => {
			writeFileSync(join(tree.at.folder, file), text);
			commitAll(tree);
		};
		install(tree, 'node_modules');
		put('package-lock.json', '{"cross-spawn":"7.0.6"}\n');
		await tree.markSetUp();
		expect(await (await open()).setupStatus()).toBe('done');

		put('README.md', 'not something setup installs from\n');
		expect(await (await open()).setupStatus()).toBe('done');

		for (const [file, text] of [
			['package-lock.json', '{"cross-spawn":"7.1.2"}\n'],
			['.nvmrc', '24\n'],
			['mise.toml', '[tools]\nnode = "24"\n']
		] as const) {
			put(file, text);
			expect(await (await open()).setupStatus()).toBe('stale');
			await tree.markSetUp();
			expect(await (await open()).setupStatus()).toBe('done');
		}

		rmSync(join(tree.at.folder, '.nvmrc'));
		commitAll(tree);
		expect(await (await open()).setupStatus()).toBe('stale');
	});

	it('says lost, not stale, when a folder setup left is gone as well', async () => {
		const { open, tree } = await opened();
		install(tree, 'node_modules');
		await tree.markSetUp();
		writeFileSync(join(tree.at.folder, 'package-lock.json'), '{}\n');
		commitAll(tree);
		rmSync(join(tree.at.folder, 'node_modules'), { recursive: true });
		expect(await (await open()).setupStatus()).toBe('lost');
	});

	it('says stale once for a marker an older Nightjar wrote, which named no fingerprint', async () => {
		const { open, tree } = await opened();
		install(tree, 'node_modules');
		const marker = execFileSync('git', ['rev-parse', '--git-path', 'nightjar-setup'], {
			cwd: tree.at.folder,
			encoding: 'utf8'
		}).trim();
		writeFileSync(resolve(tree.at.folder, marker), 'node_modules\n');
		expect(await (await open()).setupStatus()).toBe('stale');
		await tree.markSetUp();
		expect(await (await open()).setupStatus()).toBe('done');
	});

	it('is done when setup left no ignored folder, and never asks for one a person made later', async () => {
		const { open, tree } = await opened();
		await tree.markSetUp();
		install(tree, 'node_modules');
		rmSync(join(tree.at.folder, 'node_modules'), { recursive: true });
		expect(await (await open()).setupStatus()).toBe('done');
	});
});

describe('a worktree folder that git no longer knows', () => {
	let n = 0;
	// a worktree on a branch of its own whose folder then lost its `.git` file, as a `git worktree remove --force` leaves it when a Build writes in the folder again
	const broken = async () => {
		const world = { worktrees: join(repo, `lost-worktrees-${String((n += 1))}`) };
		const branch = `factory/lost-${String(n)}`;
		const say: string[] = [];
		const open = () =>
			openWorktree(join(repo, 'app'), world.worktrees, branch, 'main', env, (l) => say.push(l));
		const tree = await open();
		const folder = tree.at.folder;
		rmSync(join(folder, '.git'));
		for (const dir of ['.factory', 'node_modules', 'src']) {
			mkdirSync(join(folder, dir), { recursive: true });
			writeFileSync(join(folder, dir, 'kept.txt'), `${dir}\n`);
		}
		return { open, tree, folder, say, world };
	};

	it('names the folder in the fault of a git command that fails in it', async () => {
		const { tree, folder } = await broken();
		await expect(tree.head()).rejects.toThrow(`git rev-parse failed in ${folder}: `);
	});

	it('is set aside whole and made a worktree again, so the Build goes on', async () => {
		const { open, folder, say, world } = await broken();

		const again = await open();

		expect(again.at.folder).toBe(folder);
		expect(inTree(again, 'rev-parse', '--show-toplevel')).toMatch(/lost-\d+$/);
		expect(await again.changed()).toEqual([]);
		expect(existsSync(join(folder, 'src'))).toBe(false);
		const shelf = join(world.worktrees, '.set-aside');
		const [moved, ...others] = readdirSync(shelf);
		expect(others).toEqual([]);
		expect(moved).toMatch(/^lost-\d+-/);
		for (const dir of ['.factory', 'node_modules', 'src']) {
			expect(existsSync(join(shelf, moved ?? '', dir, 'kept.txt'))).toBe(true);
		}
		expect(say).toHaveLength(1);
		expect(say[0]).toContain(folder);
		expect(say[0]).toContain(join(shelf, moved ?? ''));
	});

	it('is set aside under a name of its own each time', async () => {
		const { open, folder, world } = await broken();
		await open();
		rmSync(join(folder, '.git'));
		writeFileSync(join(folder, 'again.txt'), 'x\n');
		await open();
		expect(readdirSync(join(world.worktrees, '.set-aside'))).toHaveLength(2);
	});
});

describe('the base worktree', () => {
	const root = () => join(repo, 'app');
	const folders = () => join(repo, 'base-worktrees');
	// a base branch of its own, with node_modules ignored, and the commit each change makes on it
	const based = (() => {
		let n = 0;
		return () => {
			const world = gitHarness();
			const base = `based-${String((n += 1))}`;
			const commit = (file: string, text: string) => {
				world.moveBase(base, file, text);
				return sh('--git-dir', join(repo, 'origin.git'), 'rev-parse', base);
			};
			return { commit, fetch: () => sh('-C', root(), 'fetch', '-q', 'origin', base) };
		};
	})();
	const inBase = (folder: string, ...args: string[]) => sh('-C', folder, ...args);

	it('is one folder beside the Feature worktrees, checked out detached at the base commit', async () => {
		const { commit, fetch } = based();
		const at = commit('.gitignore', 'node_modules/\n');
		fetch();
		const tree = await openBaseWorktree(root(), folders(), at, env);
		expect(tree.at.folder).toBe(join(folders(), BASE_WORKTREE));
		expect(inBase(tree.at.folder, 'rev-parse', 'HEAD')).toBe(at);
		expect(() => inBase(tree.at.folder, 'symbolic-ref', '-q', 'HEAD')).toThrow();
	});

	it('is reused for another base commit, reset and cleaned of what the last Base run left', async () => {
		const { commit, fetch } = based();
		const first = commit('.gitignore', 'node_modules/\n');
		const second = commit('b.txt', 'b\n');
		fetch();
		const tree = await openBaseWorktree(root(), folders(), first, env);
		writeFileSync(join(tree.at.folder, 'left.txt'), 'by the check\n');
		writeFileSync(join(tree.at.folder, '.gitignore'), 'changed\n');
		const again = await openBaseWorktree(root(), folders(), second, env);
		expect(again.at.folder).toBe(tree.at.folder);
		expect(inBase(again.at.folder, 'rev-parse', 'HEAD')).toBe(second);
		expect(inBase(again.at.folder, 'status', '--porcelain')).toBe('');
		expect(existsSync(join(again.at.folder, 'left.txt'))).toBe(false);
	});

	it('runs setup again only when a file it installs from changed between base commits', async () => {
		const { commit, fetch } = based();
		const first = commit('.gitignore', 'node_modules/\n');
		const readme = commit('README.md', 'not an input\n');
		const lock = commit('package-lock.json', '{}\n');
		fetch();
		const tree = await openBaseWorktree(root(), folders(), first, env);
		mkdirSync(join(tree.at.folder, 'node_modules'), { recursive: true });
		writeFileSync(join(tree.at.folder, 'node_modules', 'pkg'), 'x\n');
		await tree.markSetUp();
		// what setup installed is ignored, so cleaning keeps it
		expect(await (await openBaseWorktree(root(), folders(), readme, env)).setupStatus()).toBe(
			'done'
		);
		expect(await (await openBaseWorktree(root(), folders(), lock, env)).setupStatus()).toBe(
			'stale'
		);
	});
});

// macOS refuses a path past 1024 bytes (ENAMETOOLONG); its temp folder takes up to about 120 of them
const WITHIN_PATH_MAX = 1024 - 200;

describe('the git worktree after a setup that left many files', () => {
	it('lists more changed files than 16 MB of names', async () => {
		const world = gitHarness();
		world.moveBase('many-files', 'README.md', 'many\n');
		const tree = await world.open(
			'/unused',
			world.worktrees,
			'factory/many-files',
			'many-files',
			{}
		);
		// long names a few folders down, so twenty thousand files make more than 16 MB of paths and none passes PATH_MAX
		const folders = Array.from({ length: 3 }, (_, i) => `${String(i)}${'d'.repeat(200)}`);
		const deep = join(tree.at.folder, ...folders);
		mkdirSync(deep, { recursive: true });
		const names = Array.from({ length: 22_000 }, (_, i) => `${String(i)}${'f'.repeat(195)}`);
		for (const name of names) writeFileSync(join(deep, name), '');
		const paths = names.map((name) => join(...folders, name));
		expect(Math.max(...paths.map((p) => Buffer.byteLength(p)))).toBeLessThanOrEqual(
			WITHIN_PATH_MAX
		);
		expect(paths.reduce((sum, p) => sum + Buffer.byteLength(p) + 1, 0)).toBeGreaterThan(
			OUTPUT_LIMIT
		);
		expect(await tree.changed()).toHaveLength(names.length);
	});
});

describe('the git worktree under the repo’s own commit hook', () => {
	it('commits what a Session left though a pre-commit hook would refuse it', async () => {
		const world = gitHarness();
		world.moveBase('hooked', 'README.md', 'hooked\n');
		const tree = await world.open('/unused', world.worktrees, 'factory/hooked', 'hooked', {});
		const hooks = join(repo, 'refusing-hooks');
		mkdirSync(hooks, { recursive: true });
		writeFileSync(join(hooks, 'pre-commit'), '#!/bin/sh\necho refused >&2\nexit 1\n', {
			mode: 0o755
		});
		inTree(tree, 'config', 'core.hooksPath', hooks);
		try {
			world.write(tree, 'a.txt');
			expect(() => {
				world.personCommit(tree, 'mine.txt');
			}).toThrow(/refused/);
			expect(await tree.commitTicket('2', 'Share it', 'Done.', 's1')).toBe(true);
			expect(world.subjects(tree)).toHaveLength(1);
		} finally {
			inTree(tree, 'config', '--unset', 'core.hooksPath');
		}
	});
});

describe('the git worktree merging its base', () => {
	it('commits a true merge: the branch and the base are its two parents, and the base is never rebased onto', async () => {
		const world = gitHarness();
		world.moveBase('merging', 'seed.txt', 'seed\n');
		const open = () => world.open('/unused', world.worktrees, 'factory/merging', 'merging', {});
		const first = await open();
		world.write(first, 'a.txt');
		await first.commitTicket('2', 'Share it', 'Done.', 's1');
		const ticket = await first.head();
		world.moveBase('merging', 'b.txt', 'from the base\n');

		const tree = await open();
		await tree.mergeBase();
		expect(inTree(tree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')).not.toBe('');
		await tree.commitConflictFix(1, 'Took it.', 's5');

		expect(inTree(tree, 'rev-parse', 'HEAD^1')).toBe(ticket);
		expect(inTree(tree, 'rev-parse', 'HEAD^2')).toBe(inTree(tree, 'rev-parse', tree.at.base));
		expect(inTree(tree, 'status', '--porcelain')).toBe('');
	});

	it('refuses a merge git itself refuses, rather than calling it a conflict', async () => {
		const world = gitHarness();
		const tree = await world.open('/unused', world.worktrees, 'factory/refused', 'main', {});
		inTree(tree, 'checkout', '-q', '--orphan', 'unrelated');
		inTree(tree, 'commit', '-q', '--allow-empty', '-m', 'Unrelated');
		await expect(tree.mergeBase()).rejects.toThrow('git merge failed in ');
	});
});

describe('the git worktree against its remote', () => {
	let n = 0;
	const open = (branch: string) =>
		openWorktree(join(repo, 'app'), join(repo, 'remote-worktrees'), branch, 'main', env);
	const pushed = async () => {
		const branch = `factory/r${String((n += 1))}-feature`;
		const tree = await open(branch);
		writeFileSync(join(tree.at.folder, 'a.txt'), 'work\n');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		inTree(tree, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
		return { branch, tree };
	};

	it('says so when the remote has no such branch', async () => {
		expect(await (await open('factory/nowhere')).toRemote()).toBe(false);
	});

	// what the comment on a Stranded Feature says of its branch
	it("says whether the branch's head is on the remote", async () => {
		const app = join(repo, 'app');
		const { branch, tree } = await pushed();
		expect(await branchPushed(app, branch, env)).toBe(true);
		writeFileSync(join(tree.at.folder, 'b.txt'), 'work\n');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2');
		expect(await branchPushed(app, branch, env)).toBe(false);
		const local = await open(`factory/r${String((n += 1))}-local`);
		writeFileSync(join(local.at.folder, 'a.txt'), 'work\n');
		await local.commitTicket('2', 'Share it', 'Done.', 's1');
		expect(await branchPushed(app, local.at.branch, env)).toBe(false);
	});

	// what the Status note of a Stranded Feature names
	it("gives the branch's head only when it holds a commit its base does not", async () => {
		const app = join(repo, 'app');
		const { branch, tree } = await pushed();
		expect(await branchHead(app, branch, 'main', env)).toBe(await tree.head());
		expect(await branchHead(app, 'factory/never-made', 'main', env)).toBeUndefined();
		const empty = await open(`factory/r${String((n += 1))}-empty`);
		expect(await branchHead(app, empty.at.branch, 'main', env)).toBeUndefined();
	});

	it('stays where it is when it is at the remote', async () => {
		const { tree } = await pushed();
		const head = await tree.head();
		expect(await tree.toRemote()).toBe(true);
		expect(await tree.head()).toBe(head);
	});

	it("moves on to a commit pushed from elsewhere, so the head is the remote's", async () => {
		const { branch } = await pushed();
		// another clone pushes on top
		const other = join(repo, `other-${String(n)}`);
		sh('clone', '-q', '-b', branch, join(repo, 'origin.git'), other);
		writeFileSync(join(other, 'mine.txt'), 'by hand\n');
		sh('-C', other, 'add', '-A');
		sh('-C', other, 'commit', '-q', '-m', 'By hand');
		sh('-C', other, 'push', '-q', 'origin', branch);

		const again = await open(branch);
		expect(await again.toRemote()).toBe(true);
		expect(await again.head()).toBe(sh('-C', other, 'rev-parse', 'HEAD'));
		expect(await again.headTrailers()).toEqual(new Map());
	});

	// a person who fixes the draft by hand pushes to the branch; a build that went on from the stale copy could not push
	it('opens at a commit pushed from elsewhere, so a build goes on from it', async () => {
		const { branch } = await pushed();
		const other = join(repo, `other-${String(n)}`);
		sh('clone', '-q', '-b', branch, join(repo, 'origin.git'), other);
		writeFileSync(join(other, 'fix.txt'), 'by hand\n');
		sh('-C', other, 'add', '-A');
		sh('-C', other, 'commit', '-q', '-m', 'Fix the check');
		sh('-C', other, 'push', '-q', 'origin', branch);

		const again = await open(branch);
		expect(await again.head()).toBe(sh('-C', other, 'rev-parse', 'HEAD'));
		expect(await again.built()).toEqual(new Set(['2']));
	});

	// the build's commits and a person's fix both stand, so the push is a fast-forward
	it('merges the remote in when both it and the remote moved without clashing', async () => {
		const { branch, tree } = await pushed();
		writeFileSync(join(tree.at.folder, 'b.txt'), 'work\n');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2');
		const other = join(repo, `other-${String(n)}`);
		sh('clone', '-q', '-b', branch, join(repo, 'origin.git'), other);
		writeFileSync(join(other, 'fix.txt'), 'by hand\n');
		sh('-C', other, 'add', '-A');
		sh('-C', other, 'commit', '-q', '-m', 'Fix the check');
		sh('-C', other, 'push', '-q', 'origin', branch);

		const again = await open(branch);
		expect(await again.built()).toEqual(new Set(['2', '3']));
		expect(existsSync(join(again.at.folder, 'fix.txt'))).toBe(true);
		expect(existsSync(join(again.at.folder, 'b.txt'))).toBe(true);
		expect(await again.toRemote()).toBe(false);
		inTree(again, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
	});

	it('opens with its own commits when both it and the remote changed the same lines, and leaves the push to say so', async () => {
		const { branch, tree } = await pushed();
		writeFileSync(join(tree.at.folder, 'a.txt'), 'mine\n');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2');
		const head = await tree.head();
		const other = join(repo, `other-${String(n)}`);
		sh('clone', '-q', '-b', branch, join(repo, 'origin.git'), other);
		writeFileSync(join(other, 'a.txt'), 'theirs\n');
		sh('-C', other, 'add', '-A');
		sh('-C', other, 'commit', '-q', '-m', 'Fix the check');
		sh('-C', other, 'push', '-q', 'origin', branch);

		const again = await open(branch);
		expect(await again.head()).toBe(head);
		expect(inTree(again, 'status', '--porcelain')).toBe('');
	});

	it('keeps commits the remote lacks, and says so', async () => {
		const { tree } = await pushed();
		writeFileSync(join(tree.at.folder, 'b.txt'), 'work\n');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2');
		const head = await tree.head();
		expect(await tree.toRemote()).toBe(false);
		expect(await tree.head()).toBe(head);
	});

	describe('after a push that failed', () => {
		// a person pushes a commit of one file to the branch from a clone of their own; its head
		const personPushes = (branch: string, file: string) => {
			const other = join(repo, `person-${String((n += 1))}`);
			sh('clone', '-q', '-b', branch, join(repo, 'origin.git'), other);
			writeFileSync(join(other, file), 'by hand\n');
			sh('-C', other, 'add', '-A');
			sh('-C', other, 'commit', '-q', '-m', 'By hand');
			sh('-C', other, 'push', '-q', 'origin', branch);
			return sh('-C', other, 'rev-parse', 'HEAD');
		};
		// Nightjar's own commit of one file on the branch here, which it has not pushed
		const commit = async (tree: Worktree, file: string) => {
			writeFileSync(join(tree.at.folder, file), 'work\n');
			await tree.commitTicket('3', 'Use it', 'Done.', 's2');
			return tree.head();
		};

		it('counts the push as done when the remote already holds the commit', async () => {
			const { tree } = await pushed();
			expect(await tree.pushOutcome()).toBe('pushed');
		});

		it('counts the push as done when the remote holds the commit and a person pushed on top', async () => {
			const { branch, tree } = await pushed();
			personPushes(branch, 'mine.txt');
			expect(await tree.pushOutcome()).toBe('pushed');
		});

		it('says the branch diverged when both it and the remote have commits the other lacks', async () => {
			const { branch, tree } = await pushed();
			await commit(tree, 'b.txt');
			personPushes(branch, 'mine.txt');
			expect(await tree.pushOutcome()).toBe('diverged');
		});

		it('calls it a fault when the remote did not move', async () => {
			const { tree } = await pushed();
			await commit(tree, 'b.txt');
			expect(await tree.pushOutcome()).toBe('fault');
		});

		it('calls it a fault when the remote has no such branch', async () => {
			const tree = await open(`factory/r${String((n += 1))}-unpushed`);
			await commit(tree, 'b.txt');
			expect(await tree.pushOutcome()).toBe('fault');
		});

		it('holds no unpushed Ticket commit on a branch the remote has in full', async () => {
			const { tree } = await pushed();
			expect(await tree.holdsUnpushedTicket()).toBe(false);
		});

		it('holds none when only a Feedback commit is unpushed', async () => {
			const { tree } = await pushed();
			writeFileSync(join(tree.at.folder, 'b.txt'), 'work\n');
			await tree.commitFeedback(['7'], 'Renamed it.', 's2');
			expect(await tree.holdsUnpushedTicket()).toBe(false);
		});

		it('holds one when a Ticket commit is unpushed, with a Feedback commit on top of it', async () => {
			const { tree } = await pushed();
			await commit(tree, 'b.txt');
			writeFileSync(join(tree.at.folder, 'c.txt'), 'work\n');
			await tree.commitFeedback(['7'], 'Renamed it.', 's3');
			expect(await tree.holdsUnpushedTicket()).toBe(true);
		});

		it('holds one on a branch the remote lacks when a Ticket commit is on it', async () => {
			const tree = await open(`factory/r${String((n += 1))}-unpushed`);
			await commit(tree, 'b.txt');
			expect(await tree.holdsUnpushedTicket()).toBe(true);
		});

		it("sets its own commits aside on the -attempt-push branch and takes the remote's head", async () => {
			const { branch, tree } = await pushed();
			const mine = await commit(tree, 'b.txt');
			const theirs = personPushes(branch, 'mine.txt');
			await tree.pushOutcome();

			expect(await tree.setAsidePush()).toBe(`${branch}-attempt-push`);
			expect(await tree.head()).toBe(theirs);
			expect(inTree(tree, 'rev-parse', `${branch}-attempt-push`)).toBe(mine);
			expect(inTree(tree, 'status', '--porcelain')).toBe('');
			expect(await tree.toRemote()).toBe(true);
		});

		it('sets nothing aside when there is no remote head to go back to', async () => {
			const tree = await open(`factory/r${String((n += 1))}-unpushed`);
			const mine = await commit(tree, 'b.txt');
			expect(await tree.setAsidePush()).toBeNull();
			expect(await tree.head()).toBe(mine);
		});

		it('keeps a copy of its commits on the -attempt-secret branch and leaves the branch as it is, overwriting an earlier copy', async () => {
			const tree = await open(`factory/r${String((n += 1))}-unpushed`);
			const side = `${tree.at.branch}-attempt-secret`;
			const first = await commit(tree, 'b.txt');
			expect(await tree.setAsideSecret()).toBe(side);
			expect(await tree.head()).toBe(first);
			expect(inTree(tree, 'rev-parse', side)).toBe(first);

			const second = await commit(tree, 'c.txt');
			expect(await tree.setAsideSecret()).toBe(side);
			expect(await tree.head()).toBe(second);
			expect(inTree(tree, 'rev-parse', side)).toBe(second);
			expect(inTree(tree, 'status', '--porcelain')).toBe('');
		});

		it('overwrites the -attempt-push branch on a second set-aside', async () => {
			const { branch, tree } = await pushed();
			await commit(tree, 'b.txt');
			personPushes(branch, 'mine.txt');
			await tree.pushOutcome();
			await tree.setAsidePush();

			const mine = await commit(tree, 'c.txt');
			const theirs = personPushes(branch, 'more.txt');
			expect(await tree.pushOutcome()).toBe('diverged');
			expect(await tree.setAsidePush()).toBe(`${branch}-attempt-push`);
			expect(inTree(tree, 'rev-parse', `${branch}-attempt-push`)).toBe(mine);
			expect(await tree.head()).toBe(theirs);
		});
	});
});

describe('openScratch, the throwaway worktree of an Exploration', () => {
	const app = () => join(repo, 'app');
	const branches = () => sh('-C', app(), 'branch', '--list', '--all', '--format=%(refname:short)');

	it('is made at the base branch on no branch, and is gone with what was left in it once removed', async () => {
		const before = branches();
		const folder = exploreFolder(join(repo, 'scratch'), '42');
		const scratch = await openScratch(app(), folder, 'main', env);
		expect(scratch.folder).toBe(folder);
		expect(scratch.base).toBe('origin/main');
		expect(existsSync(join(folder, 'README.md'))).toBe(true);
		expect(sh('-C', folder, 'rev-parse', 'HEAD')).toBe(sh('-C', app(), 'rev-parse', 'origin/main'));
		expect(sh('-C', folder, 'branch', '--show-current')).toBe('');
		expect(branches()).toBe(before);

		writeFileSync(join(folder, 'repro.spec.ts'), 'a failing test\n');
		mkdirSync(join(folder, 'node_modules'));
		await scratch.remove();
		expect(existsSync(folder)).toBe(false);
		expect(sh('-C', app(), 'worktree', 'list')).not.toContain(folder);
		await scratch.remove();
	});

	it('removes the one a run that died left, and makes it again', async () => {
		const folder = exploreFolder(join(repo, 'scratch'), '43');
		await openScratch(app(), folder, 'main', env);
		writeFileSync(join(folder, 'left.txt'), 'left by a run that died\n');
		const again = await openScratch(app(), folder, 'main', env);
		expect(existsSync(join(folder, 'left.txt'))).toBe(false);
		expect(existsSync(join(folder, 'README.md'))).toBe(true);
		await again.remove();
	});

	it('leaves nothing when git makes it and then fails, as over a red post-checkout hook', async () => {
		const folder = exploreFolder(join(repo, 'scratch'), '44');
		const hook = join(app(), '.git', 'hooks', 'post-checkout');
		mkdirSync(join(app(), '.git', 'hooks'), { recursive: true });
		writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
		try {
			await expect(openScratch(app(), folder, 'main', env)).rejects.toThrow('git worktree');
		} finally {
			rmSync(hook);
		}
		expect(existsSync(folder)).toBe(false);
		expect(sh('-C', app(), 'worktree', 'list')).not.toContain(folder);
	});

	it('keeps its folder apart from every Feature branch folder', () => {
		expect(exploreFolder('/w', '42')).toBe('/w/explore-42');
		expect(exploreFolder('/w', 'team/a b')).toBe('/w/explore-team-a-b');
	});
});

// A person squash-merged the Feature's draft, and the build went on from the same branch: the base holds the merged commits under another hash.
describe('the git worktree after its pull request merged', () => {
	let n = 0;
	const origin = () => join(repo, 'origin.git');
	// a branch off a base of its own, with Ticket 2 pushed; the pull request's head is that commit
	const landed = async () => {
		n += 1;
		const base = `landing-${String(n)}`;
		const branch = `factory/m${String(n)}-feature`;
		gitHarness().moveBase(base, 'seed.txt', 'seed\n');
		const open = () =>
			openWorktree(join(repo, 'app'), join(repo, 'merged-worktrees'), branch, base, env);
		const tree = await open();
		writeFileSync(join(tree.at.folder, 'a.txt'), 'work\n');
		await tree.commitTicket('2', 'Share it', 'Done.', 's1');
		inTree(tree, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
		const head = await tree.head();
		// the squash merge, one commit on the base with the branch's changes
		const clone = join(repo, `squash-${String(n)}`);
		sh('clone', '-q', '-b', base, origin(), clone);
		sh('-C', clone, 'fetch', '-q', 'origin', branch);
		sh('-C', clone, 'merge', '-q', '--squash', 'FETCH_HEAD');
		sh('-C', clone, 'commit', '-q', '-m', 'Share it (#7)');
		const mergeCommit = sh('-C', clone, 'rev-parse', 'HEAD');
		sh('-C', clone, 'push', '-q', 'origin', base);
		return { base, branch, open, tree, clone, merged: { head, mergeCommit } };
	};
	const moveOn = (clone: string, base: string, file: string, text: string) => {
		writeFileSync(join(clone, file), text);
		sh('-C', clone, 'add', '-A');
		sh('-C', clone, 'commit', '-q', '-m', `The base writes ${file}`);
		sh('-C', clone, 'push', '-q', 'origin', base);
	};

	it('merges the base in with only what the branch did since, so the merged Tickets stay built', async () => {
		const { base, open, tree, clone, merged } = await landed();
		moveOn(clone, base, 'c.txt', 'from the base\n');
		writeFileSync(join(tree.at.folder, 'b.txt'), 'work\n');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2');
		const ticket = await tree.head();

		const again = await open();
		expect(await again.catchUpMerged(merged)).toEqual({ end: 'merged', pending: false });

		expect(inTree(again, 'rev-parse', 'HEAD^1')).toBe(ticket);
		expect(inTree(again, 'rev-parse', 'HEAD^2')).toBe(inTree(again, 'rev-parse', again.at.base));
		expect(lines(inTree(again, 'diff', '--name-only', again.at.base, 'HEAD'))).toEqual(['b.txt']);
		expect(inTree(again, 'status', '--porcelain')).toBe('');
		expect(await again.built()).toEqual(new Set(['2', '3']));
		expect(await again.behindBase()).toBe(false);
		// once merged, the branch holds the merge commit, and a second open does nothing: nothing is outstanding, so a later clashing Base merge is a Conflict fix's
		expect(await again.catchUpMerged(merged)).toEqual({ end: 'none', pending: false });
	});

	it('merges the base in when the branch has done nothing since, so its content is the base', async () => {
		const { open, merged } = await landed();
		const again = await open();
		expect(await again.catchUpMerged(merged)).toEqual({ end: 'merged', pending: false });
		expect(inTree(again, 'diff', '--name-only', again.at.base, 'HEAD')).toBe('');
		expect(await again.built()).toEqual(new Set(['2']));
	});

	it('leaves the branch as it was when what it did since clashes with the base', async () => {
		const { base, open, tree, clone, merged } = await landed();
		moveOn(clone, base, 'a.txt', 'the base changed it\n');
		writeFileSync(join(tree.at.folder, 'a.txt'), 'the branch changed it\n');
		await tree.commitTicket('3', 'Use it', 'Done.', 's2');
		const ticket = await tree.head();

		const again = await open();
		// the merged work is still not taken in
		expect(await again.catchUpMerged(merged)).toEqual({ end: 'conflicts', pending: true });
		expect(await again.head()).toBe(ticket);
		expect(inTree(again, 'status', '--porcelain')).toBe('');
		expect(inTree(again, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe(again.at.branch);
	});

	it('does nothing, with no merged work outstanding, when the merged head is not on the branch', async () => {
		const { open, merged } = await landed();
		const again = await open();
		const head = await again.head();
		expect(await again.catchUpMerged({ ...merged, head: merged.mergeCommit })).toEqual({
			end: 'none',
			pending: false
		});
		expect(await again.head()).toBe(head);
	});

	it('leaves no merged work outstanding when the base lacks the merge commit, as the base does not hold the merged work', async () => {
		const { open, merged } = await landed();
		const again = await open();
		const head = await again.head();
		// a merge commit the base never held (merged into another branch): the branch holds nothing the base has, so a later clashing Base merge is a Conflict fix's, not a hand-back
		expect(await again.catchUpMerged({ ...merged, mergeCommit: 'f'.repeat(40) })).toEqual({
			end: 'none',
			pending: false
		});
		expect(await again.head()).toBe(head);
	});

	it('leaves no merged work outstanding after a true merge, whose base holds the merged head itself', async () => {
		const { base, branch, open, clone, merged } = await landed();
		// a merge commit on the base whose second parent is the branch's head, as a "Create a merge commit" merge makes
		sh('-C', clone, 'fetch', '-q', 'origin', branch);
		sh('-C', clone, 'merge', '-q', '--no-ff', '-m', 'Merge pull request #8', 'FETCH_HEAD');
		const mergeCommit = sh('-C', clone, 'rev-parse', 'HEAD');
		sh('-C', clone, 'push', '-q', 'origin', base);

		const again = await open();
		const head = await again.head();
		// nothing to replay, and a later clashing Base merge is a Conflict fix's, not a hand-back
		expect(await again.catchUpMerged({ head: merged.head, mergeCommit })).toEqual({
			end: 'none',
			pending: false
		});
		expect(await again.head()).toBe(head);
	});
});
