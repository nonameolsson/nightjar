// Which of a repo's pull requests conflict with the base, and which two clash with each other, by git's test merges alone: no Session, no worktree, and no ref, index or file of the repo changed.
import { firstLine, run, type Env, type Run } from './git.js';
import { GitFailure } from './worktree.js';

export interface PullBranch {
	readonly number: number;
	readonly branch: string;
}

export interface TestedPull extends PullBranch {
	// the files it conflicts with the base in; none when it is clean, and none where `unclean` is set
	readonly conflicts: readonly string[];
	// set where git could not merge it into the base and names no file, as when a directory was moved two ways
	readonly unclean?: boolean | undefined;
}

export interface Clash {
	// the lower number first
	readonly pulls: readonly [number, number];
	readonly files: readonly string[];
}

// The commits that were compared.
export interface Tips {
	readonly base: string;
	// each head branch the remote has, by its name
	readonly branches: Readonly<Record<string, string>>;
}

export interface TestMerges {
	readonly kind: 'merges';
	readonly tips: Tips;
	readonly pulls: readonly TestedPull[];
	readonly clashes: readonly Clash[];
	// the pull requests whose branch the remote no longer has, left out of the comparisons
	readonly unread: readonly number[];
}

// Git could not answer, which says nothing of whether any pull request conflicts.
export interface TestMergeFault {
	readonly kind: 'fault';
	readonly reason: string;
}

export type TestMergeAnswer = TestMerges | TestMergeFault;

type ReadPull = PullBranch & { readonly tip: string };

type Git = (args: readonly string[]) => Promise<Run>;

// No ref points at the commit a clean test merge is kept as, and a machine may have no git identity.
const AUTHOR = {
	GIT_AUTHOR_NAME: 'Nightjar',
	GIT_AUTHOR_EMAIL: 'nightjar@localhost',
	GIT_COMMITTER_NAME: 'Nightjar',
	GIT_COMMITTER_EMAIL: 'nightjar@localhost'
};

const TREE = /^[0-9a-f]{40,64}$/;

const failure = (args: readonly string[], got: Run) =>
	new GitFailure(
		got.missing
			? 'git is not on the PATH.'
			: `git ${args[0] ?? ''} failed: ${firstLine(got.err) || 'it said nothing'}`
	);

async function must(git: Git, args: readonly string[]): Promise<string> {
	const got = await git(args);
	if (!got.ok) throw failure(args, got);
	return got.out;
}

// Exit code 1 is a conflict only with a tree id printed first: git exits with it for other faults too.
async function mergeTree(git: Git, ours: string, theirs: string) {
	const args = [
		'merge-tree',
		'--write-tree',
		'--name-only',
		'--no-messages',
		// a name is written as it is, not quoted with escapes
		'-z',
		ours,
		theirs
	];
	const got = await git(args);
	const [tree = '', ...files] = got.out.split('\0');
	const clean = got.ok;
	if (!clean && !(got.code === 1 && TREE.test(tree))) throw failure(args, got);
	return { clean, tree, files: files.filter((f) => f !== '').sort() };
}

// The tip of each branch the remote has, by the branch's name.
async function remoteTips(git: Git, branches: readonly string[]): Promise<Map<string, string>> {
	const refs = branches.map((b) => `refs/heads/${b}`);
	const out = await must(git, ['ls-remote', 'origin', ...refs]);
	const found = new Map(
		out.split('\n').map((line): [string, string] => {
			const [tip = '', ref = ''] = line.split('\t');
			return [ref, tip];
		})
	);
	// git matches a pattern against the end of a ref's name, so only the exact name counts
	return new Map(
		branches.flatMap((b): [string, string][] => {
			const tip = found.get(`refs/heads/${b}`);
			return tip === undefined ? [] : [[b, tip]];
		})
	);
}

function sameAs(
	before: TestMerges,
	base: string,
	read: readonly ReadPull[],
	unread: readonly number[]
): boolean {
	return (
		before.tips.base === base &&
		before.pulls.length === read.length &&
		read.every((p, i) => {
			const was = before.pulls[i];
			return (
				was?.number === p.number &&
				was.branch === p.branch &&
				before.tips.branches[p.branch] === p.tip
			);
		}) &&
		before.unread.join() === unread.join()
	);
}

const mergedInBase = (...pulls: readonly TestedPull[]) =>
	pulls.every((p) => p.conflicts.length === 0 && p.unclean !== true);

async function compare(
	git: Git,
	baseBranch: string,
	pulls: readonly PullBranch[],
	before: TestMergeAnswer | undefined
): Promise<TestMerges> {
	const sorted = [...pulls].sort((a, b) => a.number - b.number);
	const tips = await remoteTips(git, [...new Set([baseBranch, ...sorted.map((p) => p.branch)])]);
	const base = tips.get(baseBranch);
	if (base === undefined) throw new GitFailure(`origin has no branch ${baseBranch}.`);
	const read = sorted.flatMap(({ number, branch }): ReadPull[] => {
		const tip = tips.get(branch);
		return tip === undefined ? [] : [{ number, branch, tip }];
	});
	const unread = sorted.filter((p) => !tips.has(p.branch)).map((p) => p.number);
	if (before?.kind === 'merges' && sameAs(before, base, read, unread)) return before;

	const missing: string[] = [];
	for (const [branch, tip] of tips) {
		if (!(await git(['cat-file', '-e', `${tip}^{commit}`])).ok) missing.push(branch);
	}
	if (missing.length > 0) {
		// no remote-tracking ref and no FETCH_HEAD changes under a build running in the same repo
		await must(git, [
			'fetch',
			'--no-tags',
			'--no-write-fetch-head',
			'--refmap=',
			'origin',
			...missing.map((b) => `refs/heads/${b}`)
		]);
	}

	const tested: (TestedPull & { readonly side: string })[] = [];
	for (const { number, branch, tip } of read) {
		const merged = await mergeTree(git, base, tip);
		// a clean one is compared as merged into the base, so no clash is blamed on it for the base's own change
		const side = merged.clean
			? (
					await must(git, ['commit-tree', merged.tree, '-p', base, '-p', tip, '-m', 'Test merge'])
				).trim()
			: tip;
		// git's documentation: an empty list of files does not say the merge is clean, the exit code does
		const unclean = !merged.clean && merged.files.length === 0 ? { unclean: true } : {};
		tested.push({ number, branch, conflicts: merged.files, ...unclean, side });
	}

	const clashes: Clash[] = [];
	for (const [i, a] of tested.entries()) {
		for (const b of tested.slice(i + 1)) {
			const known = new Set([...a.conflicts, ...b.conflicts]);
			const merged = await mergeTree(git, a.side, b.side);
			const files = merged.files.filter((f) => !known.has(f));
			// a conflict that names no file is a clash only of two that merge into the base
			const unnamed = !merged.clean && merged.files.length === 0 && mergedInBase(a, b);
			if (files.length > 0 || unnamed) clashes.push({ pulls: [a.number, b.number], files });
		}
	}

	return {
		kind: 'merges',
		tips: {
			base,
			branches: Object.fromEntries(read.map((p) => [p.branch, p.tip]))
		},
		pulls: tested.map(({ side: _side, ...pull }) => pull),
		clashes,
		unread
	};
}

// `before` is the answer given last time: while every tip stands as it did then, it is given back after `git ls-remote` alone. A fault of git's comes back with its reason and is never thrown.
export async function testMerges(
	root: string,
	baseBranch: string,
	pulls: readonly PullBranch[],
	env: Env,
	before?: TestMergeAnswer
): Promise<TestMergeAnswer> {
	// git never waits for a password
	const quiet: Env = { ...env, ...AUTHOR, GIT_TERMINAL_PROMPT: '0' };
	const git: Git = (args) => run('git', args, root, quiet);
	try {
		return await compare(git, baseBranch, pulls, before);
	} catch (fault) {
		if (fault instanceof GitFailure) return { kind: 'fault', reason: fault.message };
		throw fault;
	}
}
