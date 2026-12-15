// Azure Repos against the Code host contract, over a fake Azure DevOps and real git pushing to a bare origin.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run, type Env } from '../git.js';
import {
	botPullsContract,
	codeHostContract,
	evidenceContract,
	feedbackContract,
	type EvidenceLink,
	mergedPullsContract,
	nightjarDraftsContract,
	openPullsContract,
	publishContract,
	pullStateContract,
	reviewThreadsContract,
	type Given,
	type Pull,
	type ReviewBench
} from '../index.js';
import { AzureDevOpsApi } from './api.js';
import { AzureReposCodeHost, REFERENCES_MARK, type ReferencesAs } from './code-host.js';
import { FakeAzureDevOps } from './fake-azure-devops.js';
import { azureReposDrafts } from './fake-drafts.js';

// A project and a repo name with spaces, as many have, so every address must encode them.
const PROJECT = 'Fabrikam Fiber';
const REPO = 'Fiber App';

// The references a person sees: the lines Nightjar placed in the body, and the linked work items.
function referencesShown(body: string, linked: readonly number[]): string[] {
	const at = body.indexOf(REFERENCES_MARK);
	// only the bullets placeReferences writes count; a mark of Nightjar's below the block is no reference
	const lines =
		at < 0
			? []
			: body
					.slice(at + REFERENCES_MARK.length)
					.split('\n')
					.map((l) => l.trim())
					.filter((l) => l.startsWith('- '))
					.map((l) => l.slice(2));
	return [...lines, ...linked.map((id) => `#${String(id)}`)];
}

// The statuses a service posts for each conclusion; a pass, a skip and a neutral one are not red.
const STATUS_STATES = {
	failure: 'failed',
	timed_out: 'error',
	success: 'succeeded',
	skipped: 'notApplicable',
	neutral: 'notSet'
} as const;

// A person on Azure DevOps is trusted when in the project's Contributors group.
const person = (ado: FakeAzureDevOps, author: string, trusted: boolean) =>
	ado.join(author, { contributor: trusted });

// Feedback as Azure Repos shows it. A check is a status, trusted when Azure Pipelines posts it. A comment is a thread, or a line comment. Azure Repos has two votes that are reviews: Waiting for author asks for changes, Rejected does not start a Feedback round by itself, so Rejected stands in for a review that only comments. An approval is a vote that is no feedback; the words that come with one are a comment.
function giveOnAzure(ado: FakeAzureDevOps, pull: Pull, given: Given): string {
	if (given.kind === 'check') {
		const id = ado.status(pull.id, {
			name: given.name,
			genre: given.trusted ? 'Azure Pipelines' : 'unknown-app',
			state: STATUS_STATES[given.conclusion],
			description: given.output
		});
		return `check:${String(id)}`;
	}
	person(ado, given.author, given.trusted);
	if (given.kind === 'comment') {
		const on = given.on ?? null;
		const said = ado.sayOnPull(pull.id, given.author, given.body, { on });
		return `comment:${String(said.thread)}.${String(said.comment)}`;
	}
	if (given.approval === true) {
		const thread = ado.vote(pull.id, given.author, 10);
		if (given.body === '') return `review:${String(thread)}`;
		const said = ado.sayOnPull(pull.id, given.author, given.body);
		return `comment:${String(said.thread)}.${String(said.comment)}`;
	}
	const vote = given.changes === true ? -5 : -10;
	return `review:${String(ado.vote(pull.id, given.author, vote, given.body))}`;
}

const threadOf = (id: string) => Number(/^comment:(\d+)\./.exec(id)?.[1]);

// A pull request's diff, reviews and line threads as Azure Repos shows them. A review is a thread with no file that the signed-in identity started with the review's heading; a line thread is resolved once its status is neither active nor pending. A person who replies trusted is a Contributor.
function azureReposReviews(ado: FakeAzureDevOps): ReviewBench {
	// a Decision is a thread with no file that Nightjar started to ask Choices: not a review's top text, which holds the verdict
	const decisionThreads = (pull: Pull) =>
		ado.pullThreads(pull.id).filter((t) => {
			const [first] = t.comments;
			return (
				t.on === null &&
				first?.author === ado.person &&
				!first.content.startsWith('**Nightjar review: ') &&
				first.content.includes('**A**')
			);
		});
	return {
		diff: (pull, files) => {
			ado.diff(pull.id, files);
			return Promise.resolve();
		},
		reviews: (pull) =>
			Promise.resolve(
				ado
					.pullThreads(pull.id)
					.filter((t) => {
						const [first] = t.comments;
						return (
							t.on === null &&
							first?.author === ado.person &&
							first.content.startsWith('**Nightjar review: ')
						);
					})
					.map((t) => ({ url: ado.threadUrl(pull.id, t.id), body: t.comments[0]?.content ?? '' }))
			),
		threads: (pull) =>
			Promise.resolve(
				ado.pullThreads(pull.id).flatMap((t) =>
					t.on === null
						? []
						: [
								{
									id: String(t.id),
									path: t.on.path,
									line: t.on.line ?? 0,
									comments: t.comments.map((c) => ({ author: c.author, body: c.content })),
									resolved: t.status !== 'active' && t.status !== 'pending'
								}
							]
				)
			),
		reply: (pull, thread, said) => {
			person(ado, said.author, said.trusted);
			const comment = ado.replyOnPull(pull.id, Number(thread), said.author, said.body);
			return Promise.resolve(`comment:${thread}.${String(comment)}`);
		},
		decisions: (pull) =>
			Promise.resolve(decisionThreads(pull).map((t) => ({ body: t.comments[0]?.content ?? '' }))),
		decide: (pull, number, said) => {
			const thread = decisionThreads(pull)[number - 1];
			if (thread === undefined) {
				return Promise.reject(new Error(`the pull request has no Decision ${String(number)}`));
			}
			person(ado, said.author, said.trusted);
			const note = said.note === '' ? '' : ` ${said.note}`;
			const comment = ado.replyOnPull(pull.id, thread.id, said.author, `${said.letter}${note}`);
			return Promise.resolve(`comment:${String(thread.id)}.${String(comment)}`);
		}
	};
}

const azureReposCodeHost = (referencesAs: ReferencesAs) => async () => {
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

	const ado = new FakeAzureDevOps('contoso', PROJECT, 'ann@contoso.com');
	ado.repository(REPO);
	// the Tickets the contract references, as work items of the same organization
	for (const n of [1, 2, 3])
		ado.workItem({ type: 'Product Backlog Item', title: `Ticket ${String(n)}` });
	const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
	// Azure Repos learns of each push, so a pull request's head commit follows its branch
	const pushing = async (args: readonly string[], cwd: string, extra: Env) => {
		const got = await run('git', args, cwd, { ...env, ...extra });
		const ref = /^HEAD:refs\/heads\/(.+)$/.exec(args.at(-1) ?? '');
		if (got.ok && args[0] === 'push' && ref) {
			ado.pushed(ref[1] ?? '', await git(['rev-parse', 'HEAD'], cwd), await ownCommits(cwd));
		}
		return got;
	};
	const codeHost = new AzureReposCodeHost(
		api,
		{ project: PROJECT, repo: REPO, referencesAs },
		pushing,
		origin
	);
	return {
		codeHost,
		drafts: azureReposDrafts(ado),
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
			const shown = ado.pullRequestAt(pull.id);
			return Promise.resolve({
				title: shown.title,
				head: shown.sourceRefName.replace(/^refs\/heads\//, ''),
				base: shown.targetRefName.replace(/^refs\/heads\//, ''),
				body: shown.description,
				draft: shown.isDraft,
				references: referencesShown(shown.description, ado.linkedWorkItems(pull.id)),
				comments: ado.conversation(pull.id)
			});
		},
		bench: {
			give: (pull: Pull, given: Given) => Promise.resolve(giveOnAzure(ado, pull, given)),
			thread: (pull: Pull, id: string) => Promise.resolve(ado.repliesIn(pull.id, threadOf(id))),
			resolve: (pull: Pull, id: string) => {
				ado.resolveThread(pull.id, threadOf(id));
				return Promise.resolve();
			},
			reopen: (pull: Pull, id: string) => {
				ado.reopenThread(pull.id, threadOf(id));
				return Promise.resolve();
			}
		},
		reviews: azureReposReviews(ado),
		evidence: {
			// an attachment Azure Repos serves by its address
			open: (url: string) => {
				const bytes = ado.attachmentAt(url);
				return Promise.resolve(bytes === null ? null : Buffer.from(bytes).toString());
			},
			worktree: async (worktree: string) =>
				[
					await git(['symbolic-ref', 'HEAD'], worktree),
					await git(['rev-parse', 'HEAD'], worktree),
					await git(['ls-files', '--stage'], worktree),
					await git(['status', '--porcelain=v1', '--untracked-files=all'], worktree),
					await git(['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads'], worktree)
				].join('\n')
		},
		// the refs the pushes reached, which attachEvidence leaves as they were
		refs: () => git(['for-each-ref', '--format=%(refname) %(objectname)'], origin),
		ado,
		close: () => rm(base, { recursive: true, force: true })
	};
};

describe('AzureReposCodeHost meets the Code host contract', () => {
	describe('linking work items of its own organization', () => {
		for (const c of codeHostContract) it(c.name, () => c.run(azureReposCodeHost('work items')));
	});

	describe('placing references from another Tracker in the body', () => {
		for (const c of codeHostContract) it(c.name, () => c.run(azureReposCodeHost('text')));
	});
});

describe('AzureReposCodeHost meets the nightjarDrafts contract', () => {
	for (const c of nightjarDraftsContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the feedback contract', () => {
	for (const c of feedbackContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the openPulls contract', () => {
	for (const c of openPullsContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the publish contract', () => {
	for (const c of publishContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the botPulls contract', () => {
	for (const c of botPullsContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the pullState contract', () => {
	for (const c of pullStateContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the mergedNightjarPulls contract', () => {
	for (const c of mergedPullsContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the reviewThreads contract', () => {
	for (const c of reviewThreadsContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost meets the attachEvidence contract', () => {
	for (const c of evidenceContract) it(c.name, () => c.run(azureReposCodeHost('text')));
});

describe('AzureReposCodeHost attaches the Evidence to the pull request (docs/adr/0025)', () => {
	// two screenshots in the worktree's .factory/evidence, and factory/1-a pushed, with its draft open when `draft` is set
	async function attached(draft: boolean) {
		const subject = await azureReposCodeHost('text')();
		const { folder } = await subject.commit();
		await subject.codeHost.push(folder, 'factory/1-a');
		const pull = draft
			? await subject.codeHost.createDraft({
					title: 'A',
					head: 'factory/1-a',
					base: 'main',
					body: 'a'
				})
			: null;
		const dir = join(folder, '.factory', 'evidence');
		await mkdir(dir, { recursive: true });
		const files = [join(dir, '1-desktop.png'), join(dir, '1-phone.png')];
		await writeFile(files[0] ?? '', '\x89PNG desktop');
		await writeFile(files[1] ?? '', '\x89PNG phone');
		return { ...subject, folder, files, pull };
	}

	it("uploads each PNG as an attachment of the branch's pull request, links it by the address Azure Repos answers, and pushes no ref", async () => {
		const subject = await attached(true);
		try {
			const refs = await subject.refs();
			const links = await subject.codeHost.attachEvidence(
				subject.folder,
				'factory/1-a',
				subject.files
			);
			const id = subject.pull?.id ?? 0;
			const names = subject.ado.attachmentsOf(id);
			expect(names).toHaveLength(2);
			expect(names[0]).toMatch(/-1-desktop\.png$/);
			expect(names[1]).toMatch(/-1-phone\.png$/);
			const uploads = subject.ado.asked.filter((a) => /\/attachments\//.test(a.url));
			expect(uploads.map((a) => a.method)).toEqual(['POST', 'POST']);
			for (const upload of uploads) {
				expect(upload.url).toContain(`/pullRequests/${String(id)}/attachments/`);
				expect(upload.url).toMatch(/\?api-version=7\.1$/);
			}
			expect(links.map((l) => l.file)).toEqual(subject.files);
			for (const [i, link] of links.entries()) {
				const at = `/pullRequests/${String(id)}/attachments/${encodeURIComponent(names[i] ?? '')}`;
				expect('url' in link ? link.url : link.why).toMatch(
					new RegExp(`^https://dev\\.azure\\.com/contoso/[^/]+/_apis/git/repositories/[^/]+${at}$`)
				);
			}
			expect(Buffer.from(subject.ado.attachmentAt(urlOf(links[0])) ?? []).toString()).toBe(
				'\x89PNG desktop'
			);
			expect(await subject.refs()).toBe(refs);
		} finally {
			await subject.close();
		}
	});

	it('attaches nothing and answers no file while the branch has no pull request open', async () => {
		const subject = await attached(false);
		try {
			const links = await subject.codeHost.attachEvidence(
				subject.folder,
				'factory/1-a',
				subject.files
			);
			expect(links).toEqual([]);
			expect(subject.ado.asked.filter((a) => /\/attachments\//.test(a.url))).toEqual([]);
		} finally {
			await subject.close();
		}
	});

	it('gives an upload that fails why, attaches the rest, and throws nothing', async () => {
		const subject = await attached(true);
		try {
			subject.ado.failNext(/1-desktop\.png/, 500);
			const links = await subject.codeHost.attachEvidence(
				subject.folder,
				'factory/1-a',
				subject.files
			);
			const [desktop, phone] = links;
			expect(desktop?.file).toBe(subject.files[0]);
			expect(desktop && 'why' in desktop ? desktop.why : '').toMatch(
				/^Azure DevOps could not attach 1-desktop\.png to pull request \d+: HTTP 500/
			);
			expect(phone && 'url' in phone).toBe(true);
		} finally {
			await subject.close();
		}
	});
});

const urlOf = (link: EvidenceLink | undefined): string =>
	link !== undefined && 'url' in link ? link.url : '';
