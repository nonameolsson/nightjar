// The GitHub adapters against the contract suites, over a fake GitHub: no spec here reaches the network.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../git.js';
import {
	DEFAULT_SIGNAL_NAMES,
	GitHubCodeHost,
	GitHubTracker,
	assignContract,
	botPullsContract,
	codeHostContract,
	explorationsContract,
	commitChecksContract,
	pushProtectionContract,
	evidenceContract,
	featureWriterContract,
	mergedPullsContract,
	nightjarDraftsContract,
	openItemsContract,
	openPullsContract,
	publishContract,
	pullStateContract,
	referencedContract,
	releaseStateContract,
	reviewThreadsContract,
	sourcesContract,
	feedbackContract,
	shelfContract,
	statusNoteContract,
	closeFeatureContract,
	closeItemContract,
	sweepMakerContract,
	ticketCountsContract,
	trackerContract,
	waitingOnContract,
	type Given,
	type Pull,
	type ReviewBench,
	type SignalNames,
	type TrackerWorld
} from '../index.js';
import { FakeGitHub } from './fake-github.js';
import { gitHubDrafts } from './fake-drafts.js';

// Signal names and a trusted list as a repo's factory.json may set them.
const CONFIGURED: SignalNames = {
	go: 'build-this',
	ready: 'agent-may-build',
	working: 'agent-on-it',
	needsInfo: 'agent-asks',
	human: 'for-a-person',
	explore: 'look-into-it'
};

// With a trusted list every author gets write access, so only the list can make the world's trust.
const gitHubTracker =
	(
		names: SignalNames,
		trust: 'write access' | 'trusted list',
		// tracker.reach: "owner" reads every repo of o, and searches them all for Sweeps
		reach: 'repo' | 'owner' = 'repo'
	) =>
	(world: TrackerWorld) => {
		const { github, id } = gitHubWorld(world, names);
		const list = trust === 'trusted list' ? world.trusted : undefined;
		if (list) {
			for (const item of world.items) {
				for (const c of item.comments ?? []) github.grant(c.author, 'write');
			}
			github.grant(world.person, 'write');
		} else {
			for (const person of world.trusted) github.grant(person, 'write');
		}
		return Promise.resolve({
			tracker: new GitHubTracker(
				'o/r',
				github.gh,
				names,
				list,
				undefined,
				undefined,
				undefined,
				reach
			),
			id: (key: string) => String(id(key))
		});
	};

function gitHubWorld(world: TrackerWorld, names: SignalNames) {
	const github = new FakeGitHub('o/r', world.person);
	const numbers = new Map<string, number>();
	const id = (key: string) => {
		const found = numbers.get(key);
		if (found === undefined) throw new Error(`the world has no item ${key}`);
		return found;
	};
	for (const item of world.items) {
		numbers.set(
			item.key,
			github.issue({
				title: item.title,
				body: item.body ?? null,
				state: item.open === false ? 'closed' : 'open',
				labels: [...(item.signals ?? []).map((s) => names[s]), ...(item.labels ?? [])],
				assignees: item.assignees ?? [],
				...(item.author === undefined ? {} : { author: item.author }),
				...(item.milestone === undefined ? {} : { milestone: item.milestone })
			})
		);
	}
	for (const item of world.items) {
		for (const child of item.children ?? []) github.addSubIssue(id(item.key), id(child));
		for (const blocker of item.blockedBy ?? []) github.block(id(item.key), id(blocker));
		for (const c of item.comments ?? []) github.say(id(item.key), c.author, c.body);
	}
	return { github, id };
}

// GitHub links a pull request to each issue named after one of its closing keywords.
const CLOSING = /^(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+(\S+)\s*$/gim;

// Real git pushes to a bare origin in a temporary folder; the pull requests live in the fake GitHub.
async function gitHubCodeHost() {
	const base = await mkdtemp(join(tmpdir(), 'nightjar-contract-'));
	const config = join(base, 'gitconfig');
	await writeFile(config, '');
	const env = {
		...process.env,
		GIT_CONFIG_GLOBAL: config,
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_AUTHOR_NAME: 'Test',
		GIT_AUTHOR_EMAIL: 'test@example.com',
		GIT_COMMITTER_NAME: 'Test',
		GIT_COMMITTER_EMAIL: 'test@example.com'
	};
	const git = async (args: readonly string[], cwd: string) => {
		const got = await run('git', args, cwd, env);
		if (!got.ok) throw new Error(`git ${args.join(' ')} failed: ${got.err}`);
		return got.out.trim();
	};
	const origin = join(base, 'origin.git');
	const folder = join(base, 'work');
	await git(['init', '-q', '--bare', '-b', 'main', origin], base);
	await git(['clone', '-q', origin, folder], base);
	let made = 0;
	const commit = async (message?: string) => {
		made += 1;
		await writeFile(join(folder, `${String(made)}.txt`), 'a change\n');
		await git(['add', '.'], folder);
		await git(['commit', '-q', '-m', message ?? `change ${String(made)}`], folder);
		return { folder, commit: await git(['rev-parse', 'HEAD'], folder) };
	};
	await commit();
	await git(['push', '-q', 'origin', 'main'], folder);

	// the commits HEAD holds that the base lacks, oldest first
	const ownCommits = async (cwd: string) => {
		const log = await git(['log', '--reverse', '--format=%H%x00%B%x1e', 'origin/main..HEAD'], cwd);
		return log
			.split('\x1e')
			.map((record) => record.trim())
			.filter((record) => record !== '')
			.map((record) => {
				const at = record.indexOf('\0');
				return { sha: record.slice(0, at), message: record.slice(at + 1).trim() };
			});
	};

	const github = new FakeGitHub('o/r', 'ann');
	// GitHub learns of each push, so a pull request's head commit and commits follow its branch
	const pushing = async (args: readonly string[], cwd: string, input?: string) => {
		const got = await run('git', args, cwd, env, input === undefined ? {} : { input });
		const ref = /^HEAD:refs\/heads\/(.+)$/.exec(args.at(-1) ?? '');
		if (got.ok && args[0] === 'push' && ref) {
			github.pushed(ref[1] ?? '', await git(['rev-parse', 'HEAD'], cwd), await ownCommits(cwd));
		}
		return got;
	};
	return {
		codeHost: new GitHubCodeHost('o/r', github.gh, pushing),
		drafts: gitHubDrafts(github),
		release: {
			cut: (name: string) => Promise.resolve(github.cutBranch(name)),
			commit: (name: string, message: string) => Promise.resolve(github.commitOnto(name, message)),
			pick: (name: string, pull: Pull, line: boolean) =>
				Promise.resolve(github.cherryPick(name, pull.id, line))
		},
		base: 'main',
		commit,
		branch: async (name: string) => {
			const got = await run(
				'git',
				['rev-parse', '--verify', '-q', `refs/heads/${name}`],
				origin,
				env
			);
			return got.ok ? got.out.trim() : null;
		},
		pull: (pull: Pull) => {
			const shown = github.pullAt(pull.id);
			return Promise.resolve({
				...shown,
				references: [...shown.body.matchAll(CLOSING)].map((m) => m[1] ?? ''),
				comments: github.said(pull.id)
			});
		},
		bench: {
			give: (pull: Pull, given: Given) => Promise.resolve(giveOnGitHub(github, pull, given)),
			thread: (_pull: Pull, id: string) => Promise.resolve(github.thread(numberOf(id))),
			resolve: (_pull: Pull, id: string) => {
				github.resolve(numberOf(id));
				return Promise.resolve();
			},
			reopen: (_pull: Pull, id: string) => {
				github.reopen(numberOf(id));
				return Promise.resolve();
			}
		},
		reviews: gitHubReviews(github),
		evidence: {
			// a link GitHub serves a file of a commit by, read from origin
			open: async (url: string) => {
				const at =
					/^https:\/\/github\.com\/o\/r\/blob\/([0-9a-f]{40,64})\/([^/?]+)\?raw=true$/.exec(url);
				if (at === null) return null;
				const name = decodeURIComponent(at[2] ?? '');
				const got = await run('git', ['show', `${at[1] ?? ''}:${name}`], origin, env);
				return got.ok ? got.out : null;
			},
			worktree: async (folder: string) =>
				[
					await git(['symbolic-ref', 'HEAD'], folder),
					await git(['rev-parse', 'HEAD'], folder),
					await git(['ls-files', '--stage'], folder),
					await git(['status', '--porcelain=v1', '--untracked-files=all'], folder),
					await git(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads'], folder)
				].join('\n')
		},
		// the bare repo the pushes go to, which the GitHub evidence cases read
		origin: {
			git: (args: readonly string[]) => git(args, origin),
			path: origin
		},
		close: () => rm(base, { recursive: true, force: true })
	};
}

const numberOf = (id: string) => Number(id.slice(id.indexOf(':') + 1));

// A pull request's diff, reviews and line threads as GitHub shows them; a person who replies trusted has write access.
function gitHubReviews(github: FakeGitHub): ReviewBench {
	return {
		diff: (pull, files) => {
			github.files(pull.id, files);
			return Promise.resolve();
		},
		reviews: (pull) => Promise.resolve(github.postedReviews(pull.id)),
		threads: (pull) =>
			Promise.resolve(
				github.lineThreads(pull.id).map((t) => ({
					id: String(t.id),
					path: t.path,
					line: t.line ?? 0,
					comments: t.comments.map((c) => ({ author: c.login, body: c.body })),
					resolved: t.resolved
				}))
			),
		reply: (_pull, thread, said) => {
			if (said.trusted) github.grant(said.author, 'write');
			const id = github.replyTo(Number(thread), said.author, said.body);
			return Promise.resolve(`comment:${String(id)}`);
		},
		// a Decision is a conversation comment headed `Decision N`, picked by another conversation comment
		decisions: (pull) =>
			Promise.resolve(
				github
					.said(pull.id)
					.filter((body) => body.startsWith('**Decision '))
					.map((body) => ({ body }))
			),
		decide: (pull, number, said) => {
			if (said.trusted) github.grant(said.author, 'write');
			const note = said.note === '' ? '' : ` ${said.note}`;
			const id = github.say(pull.id, said.author, `${String(number)}${said.letter}${note}`).id;
			return Promise.resolve(`comment:${String(id)}`);
		}
	};
}

// Feedback as GitHub shows it: a person who is trusted has write access, and a check app is trusted when it is GitHub Actions.
function giveOnGitHub(github: FakeGitHub, pull: Pull, given: Given): string {
	if (given.kind === 'check') {
		const id = github.checkRun(pull.id, {
			name: given.name,
			conclusion: given.conclusion,
			app: given.trusted ? 'github-actions' : 'unknown-app',
			output: { title: given.conclusion, text: given.output }
		});
		return `check:${String(id)}`;
	}
	if (given.trusted) github.grant(given.author, 'write');
	if (given.kind === 'review') {
		const state = given.approval === true ? 'APPROVED' : 'COMMENTED';
		const id = github.review(pull.id, {
			login: given.author,
			body: given.body,
			state: given.changes === true ? 'CHANGES_REQUESTED' : state
		});
		return `review:${String(id)}`;
	}
	if (given.on !== undefined) {
		const id = github.lineComment(pull.id, { login: given.author, body: given.body, ...given.on });
		return `comment:${String(id)}`;
	}
	return `comment:${String(github.say(pull.id, given.author, given.body).id)}`;
}

describe('GitHubTracker meets the Tracker contract', () => {
	describe('with the default Signal names and write access as trust', () => {
		const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, 'write access');
		for (const c of trackerContract) it(c.name, () => c.run(harness));
	});

	describe("with factory.json's own Signal names and trusted list", () => {
		const harness = gitHubTracker(CONFIGURED, 'trusted list');
		for (const c of trackerContract) it(c.name, () => c.run(harness));
	});
});

describe('GitHubTracker meets the creation contract', () => {
	const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, 'write access');
	for (const c of featureWriterContract) it(c.name, () => c.run(harness));
});

describe('GitHubTracker meets the SweepMaker contract', () => {
	for (const reach of ['repo', 'owner'] as const) {
		describe(`with tracker.reach "${reach}"`, () => {
			const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, 'write access', reach);
			for (const c of sweepMakerContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the waitingOn contract', () => {
	for (const [label, names, trust] of [
		['default', DEFAULT_SIGNAL_NAMES, 'write access'],
		['configured', CONFIGURED, 'trusted list']
	] as const) {
		describe(`with the ${label} Signal names`, () => {
			const harness = gitHubTracker(names, trust);
			for (const c of waitingOnContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the featuresFrom contract', () => {
	const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, 'write access');
	for (const c of sourcesContract) it(c.name, () => c.run(harness));
});

describe('GitHubTracker meets the assign contract', () => {
	for (const trust of ['write access', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of assignContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the ticketCounts contract', () => {
	const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, 'write access');
	for (const c of ticketCountsContract) it(c.name, () => c.run(harness));
});

describe('GitHubTracker meets the shelf contract', () => {
	for (const [label, names, trust] of [
		['default', DEFAULT_SIGNAL_NAMES, 'write access'],
		['configured', CONFIGURED, 'trusted list']
	] as const) {
		describe(`with the ${label} Signal names`, () => {
			const harness = gitHubTracker(names, trust);
			for (const c of shelfContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the statusNote contract', () => {
	for (const trust of ['write access', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of statusNoteContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the referenced contract', () => {
	for (const trust of ['write access', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of referencedContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the explorations contract', () => {
	for (const [label, names, trust] of [
		['default', DEFAULT_SIGNAL_NAMES, 'write access'],
		['configured', CONFIGURED, 'trusted list']
	] as const) {
		describe(`with the ${label} Signal names`, () => {
			const harness = gitHubTracker(names, trust);
			for (const c of explorationsContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the openItems contract', () => {
	for (const reach of ['repo', 'owner'] as const) {
		for (const [label, names, trust] of [
			['default', DEFAULT_SIGNAL_NAMES, 'write access'],
			['configured', CONFIGURED, 'trusted list']
		] as const) {
			describe(`with tracker.reach "${reach}", the ${label} Signal names and ${trust} as trust`, () => {
				const harness = gitHubTracker(names, trust, reach);
				for (const c of openItemsContract) it(c.name, () => c.run(harness));
			});
		}
	}
});

describe('GitHubTracker meets the closeFeature contract', () => {
	for (const trust of ['write access', 'trusted list'] as const) {
		describe(`with ${trust} as trust`, () => {
			const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, trust);
			for (const c of closeFeatureContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubTracker meets the closeItem contract', () => {
	for (const reach of ['repo', 'owner'] as const) {
		describe(`with tracker.reach "${reach}"`, () => {
			const harness = gitHubTracker(DEFAULT_SIGNAL_NAMES, 'write access', reach);
			for (const c of closeItemContract) it(c.name, () => c.run(harness));
		});
	}
});

describe('GitHubCodeHost meets the Code host contract', () => {
	for (const c of codeHostContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the nightjarDrafts contract', () => {
	for (const c of nightjarDraftsContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the feedback contract', () => {
	for (const c of feedbackContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the openPulls contract', () => {
	for (const c of openPullsContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the publish contract', () => {
	for (const c of publishContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the botPulls contract', () => {
	for (const c of botPullsContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the pullState contract', () => {
	for (const c of pullStateContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the releaseState contract', () => {
	for (const c of releaseStateContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the mergedNightjarPulls contract', () => {
	for (const c of mergedPullsContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the reviewThreads contract', () => {
	for (const c of reviewThreadsContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the commitChecks contract', () => {
	for (const c of commitChecksContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the pushProtection contract', () => {
	for (const c of pushProtectionContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost meets the attachEvidence contract', () => {
	for (const c of evidenceContract) it(c.name, () => c.run(gitHubCodeHost));
});

describe('GitHubCodeHost puts the Evidence on a ref of its own (docs/adr/0025)', () => {
	// two screenshots in the worktree's .factory/evidence, and factory/1-a pushed
	async function attached() {
		const subject = await gitHubCodeHost();
		const { folder } = await subject.commit();
		await subject.codeHost.push(folder, 'factory/1-a');
		const dir = join(folder, '.factory', 'evidence');
		await mkdir(dir, { recursive: true });
		const files = [join(dir, '1-desktop.png'), join(dir, '1-phone.png')];
		await writeFile(files[0] ?? '', '\x89PNG desktop');
		await writeFile(files[1] ?? '', '\x89PNG phone');
		return { ...subject, folder, files };
	}

	it('pushes one commit with no parent, holding only the PNGs, to factory-evidence/ and the branch name, and links each by that commit', async () => {
		const subject = await attached();
		try {
			const links = await subject.codeHost.attachEvidence(
				subject.folder,
				'factory/1-a',
				subject.files
			);
			const commit = await subject.branch('factory-evidence/1-a');
			expect(commit).toMatch(/^[0-9a-f]{40}$/);
			expect(await subject.origin.git(['rev-list', '--parents', '-n', '1', commit ?? ''])).toBe(
				commit
			);
			expect(await subject.origin.git(['ls-tree', '--name-only', commit ?? ''])).toBe(
				'1-desktop.png\n1-phone.png'
			);
			expect(links).toEqual([
				{
					file: subject.files[0],
					url: `https://github.com/o/r/blob/${commit ?? ''}/1-desktop.png?raw=true`
				},
				{
					file: subject.files[1],
					url: `https://github.com/o/r/blob/${commit ?? ''}/1-phone.png?raw=true`
				}
			]);
		} finally {
			await subject.close();
		}
	});

	it('force-pushes the ref on each build, over a commit it does not descend from', async () => {
		const subject = await attached();
		try {
			const { codeHost, folder, files } = subject;
			await codeHost.attachEvidence(folder, 'factory/1-a', files);
			const first = await subject.branch('factory-evidence/1-a');
			await writeFile(files[0] ?? '', '\x89PNG desktop, later');
			const links = await codeHost.attachEvidence(folder, 'factory/1-a', files);
			const second = await subject.branch('factory-evidence/1-a');
			expect(second).not.toBe(first);
			expect(links.every((l) => 'url' in l && l.url.includes(second ?? ''))).toBe(true);
			expect(
				await subject.evidence.open(
					`https://github.com/o/r/blob/${second ?? ''}/1-desktop.png?raw=true`
				)
			).toBe('\x89PNG desktop, later');
		} finally {
			await subject.close();
		}
	});

	it('gives each screenshot why, and throws nothing, when the push fails', async () => {
		const subject = await attached();
		try {
			const { codeHost, origin, folder, files } = subject;
			// origin refuses every ref it is pushed
			await writeFile(
				join(origin.path, 'hooks', 'update'),
				'#!/bin/sh\necho "refusing $1" >&2\nexit 1\n',
				{ mode: 0o755 }
			);
			const head = await subject.branch('factory/1-a');
			const links = await codeHost.attachEvidence(folder, 'factory/1-a', files);
			expect(links.map((l) => l.file)).toEqual(files);
			for (const link of links) {
				expect('why' in link ? link.why : link.url).toMatch(
					/^git could not push factory-evidence\/1-a: .*(hook declined|refusing)/
				);
			}
			expect(await subject.branch('factory-evidence/1-a')).toBeNull();
			expect(await subject.branch('factory/1-a')).toBe(head);
		} finally {
			await subject.close();
		}
	});
});
