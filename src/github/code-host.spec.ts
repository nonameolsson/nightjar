import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Choice, Pull, Review } from '../code-host.js';
import { FOOTER } from '../fakes/footer.js';
import { run, type Env, type Run } from '../git.js';
import { PassingFault } from '../passing-fault.js';
import { SecretRefused } from '../secret-refused.js';
import { BRANCH_PREFIX, branchPushed, evidenceBranchFor } from '../worktree.js';
import { GitHubFailure, type GhRunner } from './api.js';
import { GitHubCodeHost, pushedTo, RECHECK_MS, type GitRunner } from './code-host.js';
import { failed, fakeGh, ok, on, type GhCall } from './fake-gh.js';
import { FakeGitHub, type NewCheckRun } from './fake-github.js';

const noGit: GitRunner = () => Promise.resolve(failed('no git here'));

// one pull request, #9, whose body the fake keeps as GitHub would
function onePull(body = '') {
	let current = body;
	const pull = () => ({ number: 9, html_url: 'https://github.com/o/r/pull/9', body: current });
	const routes = [
		on('GET', 'repos/o/r/pulls/9', () => ok(pull())),
		on('PATCH', 'repos/o/r/pulls/9', (call: GhCall) => {
			current = String(call.fields.body);
			return ok(pull());
		})
	];
	return { routes, body: () => current };
}

const PULL = { id: 9, url: 'https://github.com/o/r/pull/9' };

// a pull request as GitHub lists it, whose head branch is at `head<n>`
const PULL_ROW = (n: number) => ({
	number: n,
	html_url: `https://github.com/o/r/pull/${String(n)}`,
	head: { ref: 'factory/1-a', sha: `head${String(n)}` }
});

describe('pushedTo', () => {
	const URL = 'https://github.com/o/r.git';
	const config = (...entries: string[]) => entries.map((e) => `${e}\0`).join('');

	it('is the address itself with no url rule that matches it', () => {
		expect(pushedTo(URL, config('user.name\nAnn', 'url.gh:.insteadof\nhttps://gitlab.com/'))).toBe(
			URL
		);
	});

	it('takes the longest match, and a pushInsteadOf over any insteadOf, as git does', () => {
		const rules = config(
			'url.git@github.com:.insteadof\nhttps://github.com/',
			'url.git@github.com:o/.insteadof\nhttps://github.com/o/'
		);
		expect(pushedTo(URL, rules)).toBe('git@github.com:o/r.git');
		expect(
			pushedTo(URL, rules + config('url.ssh://git@github.com/.pushinsteadof\nhttps://github.com/'))
		).toBe('ssh://git@github.com/o/r.git');
	});
});

describe('GitHubCodeHost', () => {
	it("pushes the worktree's HEAD to the branch on origin", async () => {
		const ran: { args: readonly string[]; cwd: string }[] = [];
		const git: GitRunner = (args, cwd) => {
			ran.push({ args, cwd });
			return Promise.resolve<Run>({ ok: true, out: '', err: '', missing: false });
		};
		await new GitHubCodeHost('o/r', fakeGh().gh, git).push('/work/1-a', 'factory/1-a');
		expect(ran).toEqual([
			{ args: ['push', '-q', '-u', 'origin', 'HEAD:refs/heads/factory/1-a'], cwd: '/work/1-a' }
		]);
	});

	describe('with a Nightjar App', () => {
		const ran: { args: readonly string[]; env: Env | undefined }[] = [];
		// git, as asked for its config: no url rule of the person's
		const pushUrl = (args: readonly string[]): Run | null =>
			args[0] === 'config'
				? { ok: true, out: 'user.name\nAnn\0core.bare\nfalse\0', err: '', missing: false }
				: null;
		const recording =
			(result: Run): GitRunner =>
			(args, _cwd, _input, env) => {
				const asked = pushUrl(args);
				if (asked !== null) return Promise.resolve(asked);
				ran.push({ args, env });
				return Promise.resolve(result);
			};
		const pushed: Run = { ok: true, out: '', err: '', missing: false };
		const token = () => Promise.resolve('ghs_1');
		beforeEach(() => {
			ran.length = 0;
		});

		it("pushes to the repo's https address with the token as a header for github.com alone", async () => {
			await new GitHubCodeHost('o/r', fakeGh().gh, recording(pushed), { pushToken: token }).push(
				'/work/1-a',
				'factory/1-a'
			);
			expect(ran).toEqual([
				{
					args: ['push', '-q', 'https://github.com/o/r.git', 'HEAD:refs/heads/factory/1-a'],
					env: {
						GIT_TERMINAL_PROMPT: '0',
						GIT_CONFIG_COUNT: '2',
						GIT_CONFIG_KEY_0: 'http.https://github.com/.extraHeader',
						GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from('x-access-token:ghs_1').toString('base64')}`,
						GIT_CONFIG_KEY_1: 'credential.helper',
						GIT_CONFIG_VALUE_1: ''
					}
				},
				// then origin's ref for the branch, with no token
				{ args: ['update-ref', 'refs/remotes/origin/factory/1-a', 'HEAD'], env: undefined }
			]);
			// no argument holds the token
			expect(JSON.stringify(ran[0]?.args)).not.toContain('ghs_1');
		});

		it('names the App when its token is refused, and pushes once, never as the person', async () => {
			const refused = failed(
				"remote: Invalid username or token.\nfatal: Authentication failed for 'https://github.com/o/r.git/'"
			);
			const fault: unknown = await new GitHubCodeHost('o/r', fakeGh().gh, recording(refused), {
				pushToken: token
			})
				.push('/w', 'factory/1-a')
				.catch((e: unknown) => e);
			if (!(fault instanceof GitHubFailure)) throw fault;
			expect(fault.message).toMatch(
				/^git could not push factory\/1-a: GitHub refused the Nightjar App's token \(.*\); Nightjar does not push as you instead/
			);
			expect(ran).toHaveLength(1);
		});

		it('says a push that failed for another reason as it is', async () => {
			const rejected = failed(' ! [rejected]        HEAD -> factory/1-a (fetch first)');
			await expect(
				new GitHubCodeHost('o/r', fakeGh().gh, recording(rejected), { pushToken: token }).push(
					'/w',
					'factory/1-a'
				)
			).rejects.toThrow(
				new GitHubFailure(
					'git could not push factory/1-a: ! [rejected] HEAD -> factory/1-a (fetch first)'
				)
			);
		});

		it('does not push when no token can be had, so nothing goes out as the person', async () => {
			const fault = new PassingFault('the Nightjar App got no token for o/r');
			const host = new GitHubCodeHost('o/r', fakeGh().gh, recording(pushed), {
				pushToken: () => Promise.reject(fault)
			});
			await expect(host.push('/w', 'factory/1-a')).rejects.toBe(fault);
			expect(ran).toEqual([]);
		});

		it("sends the evidence ref's push with the token too", async () => {
			const git: GitRunner = (args, _cwd, _input, env) => {
				const asked = pushUrl(args);
				if (asked !== null) return Promise.resolve(asked);
				if (args[0] === 'push') ran.push({ args, env });
				const out = args[0] === 'hash-object' ? 'blob1\n' : 'abc123\n';
				return Promise.resolve<Run>({ ok: true, out, err: '', missing: false });
			};
			const links = await new GitHubCodeHost('o/r', fakeGh().gh, git, {
				pushToken: token
			}).attachEvidence('/w', 'factory/1-a', ['/w/shot.png']);
			expect(links).toHaveLength(1);
			expect(ran).toHaveLength(1);
			expect(ran[0]?.args.slice(0, 4)).toEqual([
				'push',
				'-q',
				'--force',
				'https://github.com/o/r.git'
			]);
			expect(ran[0]?.env).toMatchObject({
				GIT_CONFIG_KEY_0: 'http.https://github.com/.extraHeader',
				GIT_CONFIG_KEY_1: 'credential.helper',
				GIT_CONFIG_VALUE_1: ''
			});
			expect(ran[0]?.env?.GIT_CONFIG_VALUE_0).toMatch(/^Authorization: Basic /);
		});

		// A real checkout with one commit, a bare origin, and a global git config holding `rules`. Its host's git sends a push to the repo's https address to the bare origin, where GitHub would answer it; `pushes` counts the pushes git ran.
		async function realGit(base: string, rules = '') {
			const origin = join(base, 'origin.git');
			const folder = join(base, 'work');
			const config = join(base, 'gitconfig');
			await writeFile(config, rules);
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
			await git(['init', '-q', '--bare', '-b', 'main', origin], base);
			await git(['init', '-q', '-b', 'main', folder], base);
			await git(['commit', '-q', '--allow-empty', '-m', 'one'], folder);
			let pushes = 0;
			const host = new GitHubCodeHost(
				'o/r',
				fakeGh().gh,
				(args, cwd, input, extra) => {
					if (args[0] === 'push') pushes += 1;
					const to = args.map((a) => (a === 'https://github.com/o/r.git' ? origin : a));
					return run('git', to, cwd, { ...env, ...extra }, input === undefined ? {} : { input });
				},
				{ pushToken: token }
			);
			return { origin, folder, config, git, host, pushes: () => pushes };
		}

		it('leaves the token in no git config and no remote, with real git', async () => {
			const base = await mkdtemp(join(tmpdir(), 'nightjar-github-push-'));
			try {
				const { origin, folder, config, git, host } = await realGit(base);
				await host.push(folder, 'factory/1-a');
				expect(await git(['rev-parse', 'refs/heads/factory/1-a'], origin)).toBe(
					await git(['rev-parse', 'HEAD'], folder)
				);
				const secret = /ghs_1|x-access-token|Authorization|eC1hY2Nlc3MtdG9rZW46/;
				for (const file of [join(folder, '.git', 'config'), join(origin, 'config'), config]) {
					expect(await readFile(file, 'utf8')).not.toMatch(secret);
				}
				expect(await git(['remote'], folder)).toBe('');
			} finally {
				await rm(base, { recursive: true, force: true });
			}
		});

		it("moves origin's ref for the branch to what it pushed, as a push to origin would, with real git", async () => {
			const base = await mkdtemp(join(tmpdir(), 'nightjar-github-push-'));
			try {
				const { folder, git, host } = await realGit(base);
				await host.push(folder, 'factory/1-a');
				expect(await git(['rev-parse', 'refs/remotes/origin/factory/1-a'], folder)).toBe(
					await git(['rev-parse', 'HEAD'], folder)
				);
				expect(await branchPushed(folder, 'factory/1-a', process.env)).toBe(true);
			} finally {
				await rm(base, { recursive: true, force: true });
			}
		});

		it.each([
			['insteadOf', '[url "git@github.com:"]\n\tinsteadOf = https://github.com/\n'],
			['pushInsteadOf', '[url "ssh://git@github.com/"]\n\tpushInsteadOf = https://github.com/\n']
		])(
			"refuses to push when git's %s rule sends github.com elsewhere, as the push would go out as the person",
			async (_rule, rules) => {
				const base = await mkdtemp(join(tmpdir(), 'nightjar-github-push-'));
				try {
					const { folder, host, pushes } = await realGit(base, rules);
					const fault: unknown = await host.push(folder, 'factory/1-a').catch((e: unknown) => e);
					if (!(fault instanceof GitHubFailure)) throw fault;
					expect(fault.message).toMatch(
						/^git could not push factory\/1-a: git's url.<base>.insteadOf or pushInsteadOf config sends a push to https:\/\/github.com\/o\/r.git to another address/
					);
					// the address the rule names is not said
					expect(fault.message).not.toContain('git@github.com');
					expect(pushes()).toBe(0);
					const links = await host.attachEvidence(folder, 'factory/1-a', [
						join(folder, '.git', 'HEAD')
					]);
					expect(links).toEqual([
						{
							file: join(folder, '.git', 'HEAD'),
							why: fault.message.replace('factory/1-a', evidenceBranchFor('factory/1-a'))
						}
					]);
					expect(pushes()).toBe(0);
				} finally {
					await rm(base, { recursive: true, force: true });
				}
			}
		);
	});

	it('names the reason a push failed', async () => {
		const git: GitRunner = () =>
			Promise.resolve(failed('remote: Permission denied\nfatal: unable to access'));
		await expect(
			new GitHubCodeHost('o/r', fakeGh().gh, git).push('/w', 'factory/1-a')
		).rejects.toThrow(
			new GitHubFailure('git could not push factory/1-a: remote: Permission denied')
		);
	});

	it('names why git rejected a push, not the line that names the remote', async () => {
		const git: GitRunner = () =>
			Promise.resolve(
				failed(
					[
						'To github.com:o/r.git',
						' ! [rejected]        HEAD -> factory/1-a (fetch first)',
						"error: failed to push some refs to 'github.com:o/r.git'",
						'hint: Updates were rejected because the remote contains work that you do not'
					].join('\n')
				)
			);
		await expect(
			new GitHubCodeHost('o/r', fakeGh().gh, git).push('/w', 'factory/1-a')
		).rejects.toThrow(
			new GitHubFailure(
				'git could not push factory/1-a: ! [rejected] HEAD -> factory/1-a (fetch first)'
			)
		);
	});

	it("throws a SecretRefused naming each file and line when GitHub's push protection refuses the push, and never the secret", async () => {
		const git: GitRunner = () =>
			Promise.resolve(
				failed(
					[
						'remote: error: GH013: Repository rule violations found for refs/heads/factory/1-a.',
						'remote: - GITHUB PUSH PROTECTION',
						'remote:     - Push cannot contain secrets',
						'remote:       —— GitHub Personal Access Token ——————————————————————',
						'remote:        locations:',
						'remote:          - commit: 1a2b3c4d5e6f',
						'remote:            path: src/client.ts:12',
						' ! [remote rejected] HEAD -> factory/1-a (push declined due to repository rule violations)'
					].join('\n')
				)
			);
		const fault = await new GitHubCodeHost('o/r', fakeGh().gh, git)
			.push('/w', 'factory/1-a')
			.catch((e: unknown) => e);
		if (!(fault instanceof SecretRefused)) throw fault;
		expect(fault.spots).toEqual([{ file: 'src/client.ts', line: 12 }]);
		expect(fault.message).toBe(
			"GitHub's push protection refused the push: it holds a secret (src/client.ts:12)"
		);
	});

	it('still fails as before on a rule of the repo that is not about secrets', async () => {
		const git: GitRunner = () =>
			Promise.resolve(
				failed(
					[
						'remote: error: GH013: Repository rule violations found for refs/heads/factory/1-a.',
						'remote: - Changes must be made through a pull request.',
						' ! [remote rejected] HEAD -> factory/1-a (push declined due to repository rule violations)'
					].join('\n')
				)
			);
		const fault = await new GitHubCodeHost('o/r', fakeGh().gh, git)
			.push('/w', 'factory/1-a')
			.catch((e: unknown) => e);
		expect(fault).toBeInstanceOf(GitHubFailure);
	});

	it('finds the open pull request of a branch, or none', async () => {
		const { gh, calls } = fakeGh(
			on('GET', 'repos/o/r/pulls', (call) =>
				ok(
					call.query.get('head') === 'o:factory/1-a'
						? [{ number: 9, html_url: 'https://github.com/o/r/pull/9' }]
						: []
				)
			)
		);
		const host = new GitHubCodeHost('o/r', gh, noGit);
		expect(await host.openPull('factory/1-a')).toEqual(PULL);
		expect(await host.openPull('factory/2-b')).toBeNull();
		expect(calls[0]?.query.get('state')).toBe('open');
	});

	it("lists a branch's merged pull requests, newest first, by the head they merged and the commit the merge made", async () => {
		const { gh, calls } = fakeGh(
			on('GET', 'repos/o/r/pulls', (call) =>
				ok(
					call.query.get('head') === 'o:factory/1-a'
						? [
								{ ...PULL_ROW(12), merged_at: null, merge_commit_sha: 'test-merge' },
								{
									...PULL_ROW(11),
									merged_at: '2026-12-01T18:04:18Z',
									merge_commit_sha: 'squash11'
								},
								{ ...PULL_ROW(9), merged_at: '2026-11-20T10:00:00Z', merge_commit_sha: 'squash9' }
							]
						: []
				)
			)
		);
		const host = new GitHubCodeHost('o/r', gh, noGit);
		expect(await host.mergedPulls('factory/1-a')).toEqual([
			{
				head: 'head11',
				mergeCommit: 'squash11',
				mergedAt: '2026-12-01T18:04:18Z',
				url: 'https://github.com/o/r/pull/11'
			},
			{
				head: 'head9',
				mergeCommit: 'squash9',
				mergedAt: '2026-11-20T10:00:00Z',
				url: 'https://github.com/o/r/pull/9'
			}
		]);
		expect(await host.mergedPulls('factory/2-b')).toEqual([]);
		expect(calls[0]?.query.get('state')).toBe('closed');
	});

	it('opens a draft pull request with each field as its own argument', async () => {
		const { gh, calls } = fakeGh(
			on('POST', 'repos/o/r/pulls', ok({ number: 9, html_url: 'https://github.com/o/r/pull/9' }))
		);
		const pull = await new GitHubCodeHost('o/r', gh, noGit).createDraft({
			title: 'A $(title)',
			head: 'factory/1-a',
			base: 'main',
			body: 'The body'
		});
		expect(pull).toEqual(PULL);
		expect(calls[0]?.fields).toEqual({
			title: 'A $(title)',
			head: 'factory/1-a',
			base: 'main',
			body: 'The body',
			draft: 'true'
		});
	});

	it('places each Ticket reference once as a Closes line, and keeps them when the body is edited', async () => {
		const pull = onePull('First body');
		const host = new GitHubCodeHost('o/r', fakeGh(...pull.routes).gh, noGit);
		await host.placeReferences(PULL, [
			{ id: '2', text: '#2' },
			{ id: '3', text: '#3' }
		]);
		await host.placeReferences(PULL, [
			{ id: '1', text: '#1' },
			{ id: '3', text: '#3' }
		]);
		await host.editBody(PULL, 'Second body');
		const body = pull.body();
		expect(body.startsWith('Second body\n\n')).toBe(true);
		expect(body).not.toContain('First body');
		expect(body.match(/^Closes .*$/gm)).toEqual(['Closes #2', 'Closes #3', 'Closes #1']);
	});

	it('keeps one references block when the body it is given holds blocks already, and keeps the marks', async () => {
		const pull = onePull('First body');
		const host = new GitHubCodeHost('o/r', fakeGh(...pull.routes).gh, noGit);
		await host.placeReferences(PULL, [{ id: '1044', text: '#1044' }]);
		const block = '<!-- nightjar:references -->\nCloses #1044';
		await host.editBody(
			PULL,
			`Built.\n\n${block}\n\n<!-- nightjar-published -->\n\n${block}\n\n<!-- nightjar-conflicts: handed to a person -->`
		);
		const body = pull.body();
		expect(body.match(/nightjar:references/g)).toHaveLength(1);
		expect(body.match(/^Closes .*$/gm)).toEqual(['Closes #1044']);
		expect(body).toContain('<!-- nightjar-published -->');
		expect(body).toContain('<!-- nightjar-conflicts: handed to a person -->');
		expect(body.endsWith('Closes #1044')).toBe(true);
	});

	it('places a reference from another Tracker as it is, AB#N or PROJ-123, with no Closes', async () => {
		const pull = onePull('Body');
		const host = new GitHubCodeHost('o/r', fakeGh(...pull.routes).gh, noGit);
		await host.placeReferences(PULL, [
			{ id: '7', text: 'AB#7' },
			{ id: 'PROJ-123', text: 'PROJ-123' },
			{ id: '2', text: '#2' }
		]);
		const lines = pull.body().split('<!-- nightjar:references -->\n')[1]?.split('\n');
		expect(lines).toEqual(['AB#7', 'PROJ-123', 'Closes #2']);
	});

	it('closes an issue of another repo as owner/name#N, and one of its own repo named in full as #N (docs/adr/0026)', async () => {
		const pull = onePull('Body');
		const host = new GitHubCodeHost('o/r', fakeGh(...pull.routes).gh, noGit);
		await host.placeReferences(PULL, [
			{ id: 'o/other#4', text: 'o/other#4' },
			{ id: '5', text: 'O/R#5' },
			{ id: '6', text: '#6' }
		]);
		const lines = pull.body().split('<!-- nightjar:references -->\n')[1]?.split('\n');
		expect(lines).toEqual(['Closes o/other#4', 'Closes #5', 'Closes #6']);
	});

	it('comments on the pull request', async () => {
		const { gh, calls } = fakeGh(on('POST', 'repos/o/r/issues/9/comments', ok({})));
		await new GitHubCodeHost('o/r', gh, noGit).comment(PULL, 'A review');
		expect(calls[0]?.fields).toEqual({ body: 'A review' });
	});
});

describe('GitHubCodeHost.markPull', () => {
	const setUp = (mark?: string) => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, noGit, mark === undefined ? {} : { mark });
		const draft = (head: string) =>
			host.createDraft({ title: 'A Feature', head, base: 'main', body: 'The body' });
		return { github, host, draft };
	};

	it('adds the nightjar label to the pull request and to no other', async () => {
		const { github, host, draft } = setUp();
		const mine = await draft('factory/1-a');
		const theirs = await draft('feature/by-a-person');
		await host.markPull(mine);
		expect(github.labelsOf(mine.id)).toEqual(['nightjar']);
		expect(github.labelsOf(theirs.id)).toEqual([]);
	});

	it('adds the name factory.json gives it', async () => {
		const { github, host, draft } = setUp('built-by-nightjar');
		const mine = await draft('factory/1-a');
		await host.markPull(mine);
		expect(github.labelsOf(mine.id)).toEqual(['built-by-nightjar']);
	});

	it('is no fault when the pull request already has the label, and it stays one label', async () => {
		const { github, host, draft } = setUp();
		const mine = await draft('factory/1-a');
		await host.markPull(mine);
		await host.markPull(mine);
		expect(github.labelsOf(mine.id)).toEqual(['nightjar']);
	});

	it('names the pull request in the fault when GitHub refuses', async () => {
		const { gh } = fakeGh(
			on('POST', 'repos/o/r/issues/9/labels', failed('gh: Forbidden (HTTP 403)'))
		);
		await expect(new GitHubCodeHost('o/r', gh, noGit).markPull(PULL)).rejects.toThrow(
			/label pull request #9 nightjar/
		);
	});
});

describe('GitHubCodeHost.requestReview', () => {
	const BOT = 'nightjar-ann[bot]';
	// a draft the App's bot opened, each call carrying its token
	const appWorld = () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.asApp(BOT);
		const gh: GhRunner = (args, env) => github.gh(args, { ...env, GH_TOKEN: 'ghs_1' });
		const host = new GitHubCodeHost('o/r', gh, noGit);
		const draft = () =>
			host.createDraft({ title: 'A', head: 'factory/1-a', base: 'main', body: 'Built.' });
		return { github, host, draft };
	};

	it("asks the owner to review the App's pull request", async () => {
		const { github, host, draft } = appWorld();
		const pull = await draft();
		await host.requestReview(pull, 'ann');
		expect(github.reviewersOf(pull.id)).toEqual(['ann']);
	});

	it('is no fault to ask for a review already asked, and it stays one request', async () => {
		const { github, host, draft } = appWorld();
		const pull = await draft();
		await host.requestReview(pull, 'ann');
		await host.requestReview(pull, 'ann');
		expect(github.reviewersOf(pull.id)).toEqual(['ann']);
	});

	it("throws when GitHub refuses a request to the pull request's author, naming the pull request", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const own = await host.createDraft({ title: 'A', head: 'factory/1-a', base: 'main', body: '' });
		await expect(host.requestReview(own, 'ann')).rejects.toThrow(
			/request a review of pull request #\d+ from ann.*Review cannot be requested from pull request author/s
		);
		expect(github.reviewersOf(own.id)).toEqual([]);
	});
});

describe('GitHubCodeHost.botPulls behind', () => {
	const opened = async (github: FakeGitHub, host: GitHubCodeHost, head: string) => {
		github.pushed('dependabot/npm_and_yarn/left-pad-1.1.0', head);
		const pull = await host.createDraft({
			title: 'Bump left-pad from 1.0.0 to 1.1.0',
			head: 'dependabot/npm_and_yarn/left-pad-1.1.0',
			base: 'main',
			body: ''
		});
		github.markReady(pull.id);
		return pull;
	};

	it('says a pull request is behind when the compare API counts base commits its head lacks', async () => {
		const github = new FakeGitHub('o/r', 'nightjar-bot');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pull = await opened(github, host, 'a'.repeat(40));
		expect((await host.botPulls(['dependabot/']))[0]?.behind).toBe(false);
		github.fallBehind(pull.id);
		expect((await host.botPulls(['dependabot/']))[0]?.behind).toBe(true);
	});

	it('leaves behind out when GitHub cannot compare the head with the base (404)', async () => {
		const github = new FakeGitHub('o/r', 'nightjar-bot');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		// a head the fake's compare does not know
		await opened(github, host, 'sha-1');
		const [listed] = await host.botPulls(['dependabot/']);
		expect(listed).toBeDefined();
		expect(listed).not.toHaveProperty('behind');
	});
});

describe('GitHubCodeHost.conflicts', () => {
	it("answers from the pull request's mergeable: false is a conflict, null is unknown", async () => {
		const github = new FakeGitHub('o/r', 'nightjar-bot');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		github.pushed('factory/1-a', 'sha-1');
		const pull = await host.createDraft({
			title: 'A',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		expect(await host.conflicts(pull)).toBe('no');
		github.setMergeable(pull.id, false);
		expect(await host.conflicts(pull)).toBe('yes');
		github.setMergeable(pull.id, null);
		expect(await host.conflicts(pull)).toBe('unknown');
		github.setMergeable(pull.id, true);
		expect(await host.conflicts(pull)).toBe('no');
	});

	it('counts a pull request that does not say as unknown', async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/pulls/9', ok({ number: 9, html_url: 'https://github.com/o/r/pull/9' }))
		);
		expect(await new GitHubCodeHost('o/r', gh, noGit).conflicts(PULL)).toBe('unknown');
	});
});

describe('GitHubCodeHost.nightjarDrafts conflicts', () => {
	it('reports each draft’s conflict state from mergeable: yes, no or unknown', async () => {
		const github = new FakeGitHub('o/r', 'nightjar-bot');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pulls = [];
		for (const branch of ['factory/1-a', 'factory/2-b', 'factory/3-c']) {
			github.pushed(branch, `sha-${branch.replaceAll('/', '-')}`);
			pulls.push(await host.createDraft({ title: branch, head: branch, base: 'main', body: 'b' }));
		}
		github.setMergeable(pulls[0]?.id ?? 0, false);
		github.setMergeable(pulls[2]?.id ?? 0, null);
		const listed = await host.nightjarDrafts();
		expect(listed.map((d) => d.conflicts)).toEqual(['yes', 'no', 'unknown']);
	});
});

// o/r signed in as nightjar-bot, whose draft pull requests a spec opens on a pushed branch.
function draftsWorld() {
	const github = new FakeGitHub('o/r', 'nightjar-bot');
	const host = new GitHubCodeHost('o/r', github.gh, noGit);
	const open = (branch: string, commit = `sha-${branch.replaceAll('/', '-')}`) => {
		github.pushed(branch, commit);
		return host.createDraft({
			title: branch,
			head: branch,
			base: 'main',
			body: `Body of ${branch}`
		});
	};
	const one = async (pull: Pull) => {
		const found = (await host.nightjarDrafts()).find((d) => d.pull.id === pull.id);
		if (found === undefined) throw new Error(`pull request ${String(pull.id)} is not listed`);
		return found;
	};
	return { github, host, open, one };
}

describe('GitHubCodeHost.mergedNightjarPulls', () => {
	it("lists the pull requests of Nightjar's own branches merged since a time, newest first, each with its whole body", async () => {
		const { github, host, open } = draftsWorld();
		const older = await open('factory/1-a');
		const newer = await open('factory/2-b');
		const before = await open('factory/3-c');
		const closed = await open('factory/4-d');
		const person = await open('person/5-e');
		const forked = await open('factory/6-f');
		const stillOpen = await open('factory/7-g');
		await host.editBody(newer, 'What was built.\n\n<!-- nightjar-feature: 2 -->');
		github.merge(older.id, '2026-11-02T10:00:00Z');
		github.merge(newer.id, '2026-11-02T11:00:00Z');
		github.merge(before.id, '2026-10-01T10:00:00Z');
		github.close(closed.id);
		github.merge(person.id, '2026-11-02T10:00:00Z');
		github.fork(forked.id);
		github.merge(forked.id, '2026-11-02T10:00:00Z');
		github.calls.length = 0;
		const found = await host.mergedNightjarPulls('2026-11-01T00:00:00Z');
		expect(found).toEqual([
			{
				pull: newer,
				branch: 'factory/2-b',
				body: 'What was built.\n\n<!-- nightjar-feature: 2 -->',
				mergedAt: '2026-11-02T11:00:00Z'
			},
			{
				pull: older,
				branch: 'factory/1-a',
				body: 'Body of factory/1-a',
				mergedAt: '2026-11-02T10:00:00Z'
			}
		]);
		expect(found.map((m) => m.pull.id)).not.toContain(stillOpen.id);
		// one read of the closed list, most recently changed first
		expect(github.calls.map((c) => `${c.method} ${c.path}?${c.query.toString()}`)).toEqual([
			'GET repos/o/r/pulls?state=closed&sort=updated&direction=desc&per_page=100&page=1'
		]);
	});

	it('reads the next page only while the page before it changed no earlier than the time', async () => {
		const row = (n: number, updated: string) => ({
			...PULL_ROW(n),
			head: { ref: 'factory/1-a', sha: `head${String(n)}`, repo: { full_name: 'o/r' } },
			body: '',
			merged_at: updated,
			updated_at: updated
		});
		const full = (updated: string) => Array.from({ length: 100 }, (_, i) => row(i + 1, updated));
		const recent = '2026-11-02T10:00:00Z';
		const pages = (last: string) =>
			fakeGh(
				on('GET', 'repos/o/r/pulls', (call) =>
					ok(call.query.get('page') === '1' ? [...full(recent).slice(1), row(100, last)] : [])
				)
			);
		const stops = pages('2026-10-01T00:00:00Z');
		await new GitHubCodeHost('o/r', stops.gh, noGit).mergedNightjarPulls('2026-11-01T00:00:00Z');
		expect(stops.calls).toHaveLength(1);
		const goesOn = pages(recent);
		const found = await new GitHubCodeHost('o/r', goesOn.gh, noGit).mergedNightjarPulls(
			'2026-11-01T00:00:00Z'
		);
		expect(goesOn.calls.map((c) => c.query.get('page'))).toEqual(['1', '2']);
		expect(found).toHaveLength(100);
	});
});

// each line stamped with its time, as GitHub writes an Actions log
const STAMPED_AT = '2026-11-04T06:53:39.1234567Z';
const stamped = (...lines: string[]) => lines.map((l) => `${STAMPED_AT} ${l}`).join('\n');

describe('GitHubCodeHost lists its drafts', () => {
	it("lists the drafts under each of factory.json's branch prefixes, the default's too", async () => {
		const github = new FakeGitHub('o/r', 'nightjar-bot');
		const host = new GitHubCodeHost('o/r', github.gh, noGit, {
			branchPrefixes: ['nightjar/', 'factory/']
		});
		for (const branch of ['factory/1-a', 'nightjar/2-b', 'person/3-c']) {
			github.pushed(branch, `sha-${branch.replaceAll('/', '-')}`);
			await host.createDraft({ title: branch, head: branch, base: 'main', body: 'b' });
		}
		expect((await host.nightjarDrafts()).map((d) => d.branch)).toEqual([
			'factory/1-a',
			'nightjar/2-b'
		]);
		expect(host.branchPrefixes).toEqual(['nightjar/', 'factory/']);
	});

	it("lists only open drafts on Nightjar's branches, oldest first, with their head commit and body", async () => {
		const { github, host, open } = draftsWorld();
		const first = await open('factory/1-a', 'abc1234');
		await open('person/fix-typo');
		const ready = await open('factory/2-b');
		const closed = await open('factory/3-c');
		const last = await open('factory/4-d');
		github.markReady(ready.id);
		github.close(closed.id);
		const drafts = await host.nightjarDrafts();
		expect(drafts.map((d) => [d.pull, d.branch])).toEqual([
			[first, 'factory/1-a'],
			[last, 'factory/4-d']
		]);
		expect(drafts[0]).toMatchObject({ headCommit: 'abc1234', body: 'Body of factory/1-a' });
	});

	it('gives the head commit of each open pull request', async () => {
		const { host, open } = draftsWorld();
		await open('factory/1-a', 'abc1234');
		expect((await host.openPulls('factory/')).map((p) => p.headCommit)).toEqual(['abc1234']);
	});

	it("never reads a factory-evidence/ branch as a Feature's, in its drafts or in the open pull requests the queue and nightjar ui list", async () => {
		const { host, open } = draftsWorld();
		const feature = await open('factory/1-a');
		await open(evidenceBranchFor('factory/1-a'));
		expect((await host.nightjarDrafts()).map((d) => d.pull)).toEqual([feature]);
		// the Feedback pass and nightjar ui list them by BRANCH_PREFIX
		expect((await host.openPulls(BRANCH_PREFIX)).map((p) => p.pull)).toEqual([feature]);
	});

	it('leaves out a draft whose branch comes from a fork', async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/pulls', () =>
				ok([
					{
						number: 9,
						html_url: 'https://github.com/o/r/pull/9',
						body: '',
						draft: true,
						head: { ref: 'factory/1-a', sha: 'abc', repo: { full_name: 'someone/r' } }
					}
				])
			)
		);
		expect(await new GitHubCodeHost('o/r', gh, noGit).nightjarDrafts()).toEqual([]);
	});

	it('has no Pull checks on a head commit nothing ran on', async () => {
		const { open, one } = draftsWorld();
		const pull = await open('factory/1-a');
		expect((await one(pull)).checks).toEqual({ pending: false, failed: [] });
	});

	it('is pending while a check is queued or in progress, or a commit status is pending', async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a', 'c1');
		for (const status of ['queued', 'in_progress']) {
			github.clearChecks('c1');
			github.checkRun('c1', { name: 'test', status });
			expect((await one(pull)).checks.pending).toBe(true);
		}
		github.clearChecks('c1');
		github.commitStatus('c1', { context: 'ci/circleci', state: 'pending' });
		expect((await one(pull)).checks.pending).toBe(true);
		github.commitStatus('c1', { context: 'ci/circleci', state: 'success' });
		github.checkRun('c1', { name: 'test', status: 'completed', conclusion: 'success' });
		expect((await one(pull)).checks).toEqual({ pending: false, failed: [] });
	});

	it('names a failed Actions job by its workflow and job, its failed step and the end of its log, without the times', async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a', 'c1');
		github.actionsJob('c1', {
			workflow: 'CI',
			name: 'test',
			conclusion: 'failure',
			steps: [
				{ name: 'Set up job', conclusion: 'success' },
				{ name: 'Run npm test', conclusion: 'failure' },
				{ name: 'Post Run actions/checkout@v4', conclusion: 'success' }
			],
			log: stamped(
				...Array.from({ length: 2050 }, (_, i) => `line ${String(i)}`),
				'FAIL src/a.spec.ts > a > works',
				'##[error]Process completed with exit code 1.'
			)
		});
		github.checkRun('c1', { name: 'build', status: 'completed', conclusion: 'success' });
		const { checks } = await one(pull);
		expect(checks.pending).toBe(false);
		expect(checks.failed).toHaveLength(1);
		const [failed] = checks.failed;
		expect(failed).toMatchObject({ check: 'CI / test', job: 'test', step: 'Run npm test' });
		const tail = (failed?.logTail ?? '').split('\n');
		expect(tail).toHaveLength(2000);
		expect(tail.at(-1)).toBe('##[error]Process completed with exit code 1.');
		expect(tail).not.toContain('line 0');
		// the whole log too, unstamped as the tail is, for the Pull-check pass to save
		const whole = (failed?.log ?? '').split('\n');
		expect(whole).toHaveLength(2052);
		expect(whole[0]).toBe('line 0');
		expect(whole.at(-1)).toBe('##[error]Process completed with exit code 1.');
	});

	it('counts each red conclusion as failed, and neither skipped nor neutral', async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a', 'c1');
		for (const conclusion of ['failure', 'timed_out', 'cancelled', 'skipped', 'neutral']) {
			github.checkRun('c1', { name: conclusion, status: 'completed', conclusion, app: 'other' });
		}
		expect((await one(pull)).checks.failed.map((f) => f.check)).toEqual([
			'failure',
			'timed_out',
			'cancelled'
		]);
	});

	it("names a commit status, or another app's check run, by the check alone, with what it says", async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a', 'c1');
		github.commitStatus('c1', {
			context: 'ci/circleci: build',
			state: 'failure',
			description: 'Your tests failed on CircleCI'
		});
		github.commitStatus('c1', { context: 'deploy', state: 'error', description: null });
		github.checkRun('c1', {
			name: 'Snyk',
			status: 'completed',
			conclusion: 'failure',
			app: 'snyk',
			output: { title: '2 issues', summary: 'lodash has a known vulnerability' }
		});
		expect((await one(pull)).checks.failed).toEqual([
			{
				check: 'Snyk',
				job: '',
				step: '',
				logTail: '2 issues\nlodash has a known vulnerability'
			},
			{ check: 'ci/circleci: build', job: '', step: '', logTail: 'Your tests failed on CircleCI' },
			{ check: 'deploy', job: '', step: '', logTail: '' }
		]);
	});

	it('still names a failed Actions job whose log has expired', async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a', 'c1');
		github.actionsJob('c1', {
			workflow: 'CI',
			name: 'lint',
			conclusion: 'failure',
			steps: [{ name: 'Run npm run lint', conclusion: 'failure' }],
			log: null
		});
		expect((await one(pull)).checks.failed).toEqual([
			{ check: 'CI / lint', job: 'lint', step: 'Run npm run lint', logTail: '' }
		]);
	});

	it('reads a failed job once, however often its drafts are listed', async () => {
		const { github, host, open } = draftsWorld();
		await open('factory/1-a', 'c1');
		const id = github.actionsJob('c1', {
			workflow: 'CI',
			name: 'test',
			conclusion: 'failure',
			steps: [],
			log: stamped('red')
		});
		await host.nightjarDrafts();
		await host.nightjarDrafts();
		const logs = `repos/o/r/actions/jobs/${String(id)}/logs`;
		expect(github.calls.filter((c) => c.path === logs)).toHaveLength(1);
	});

	it('follows the head commit to a later push, whose checks are its own', async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a', 'c1');
		github.checkRun('c1', { name: 'test', status: 'completed', conclusion: 'failure', app: 'x' });
		github.pushed('factory/1-a', 'c2');
		expect(await one(pull)).toMatchObject({
			headCommit: 'c2',
			checks: { pending: false, failed: [] }
		});
	});

	it("is not engaged by the signed-in login's own comments and reviews", async () => {
		const { github, host, open, one } = draftsWorld();
		const pull = await open('factory/1-a');
		await host.comment(pull, '**Nightjar review: approve**');
		github.review(pull.id, { login: 'nightjar-bot', body: 'Looks fine.' });
		expect((await one(pull)).personEngaged).toBe(false);
	});

	it('is engaged once another login comments', async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a');
		github.say(pull.id, 'bea', 'Why this change?');
		expect((await one(pull)).personEngaged).toBe(true);
	});

	it('is engaged once another login reviews, an inline comment too', async () => {
		const { github, open, one } = draftsWorld();
		const pull = await open('factory/1-a');
		const other = await open('factory/2-b');
		github.review(pull.id, { login: 'bea', body: 'Not yet.', state: 'CHANGES_REQUESTED' });
		expect((await one(pull)).personEngaged).toBe(true);
		expect((await one(other)).personEngaged).toBe(false);
	});

	// the single-draft read is what answers when GitHub refuses the one query
	describe.each(['the one query for them all', 'its own read'])(
		"a code-scanning bot's review, read by %s",
		(how) => {
			const SCANNER = 'github-advanced-security[bot]';
			const world = () => {
				const github = new FakeGitHub('o/r', 'nightjar-bot');
				const gh: GhRunner = (args, env) =>
					how === 'its own read' && args.some((a) => a.includes('fragment P on PullRequest'))
						? Promise.resolve(failed('gh: Something went wrong (HTTP 502)'))
						: github.gh(args, env);
				const host = new GitHubCodeHost('o/r', gh, noGit);
				github.pushed('factory/1-a', 'c1');
				const open = () =>
					host.createDraft({ title: 'A', head: 'factory/1-a', base: 'main', body: 'Built.' });
				const engaged = async () => (await host.nightjarDrafts())[0]?.personEngaged;
				return { github, open, engaged };
			};

			it('engages no one', async () => {
				const { github, open, engaged } = world();
				const pull = await open();
				github.review(pull.id, { login: SCANNER, body: '' });
				expect(await engaged()).toBe(false);
			});

			it("leaves the draft engaged by a person's review past a hundred of its own", async () => {
				const { github, open, engaged } = world();
				const pull = await open();
				for (let i = 0; i < 100; i += 1) github.review(pull.id, { login: SCANNER, body: '' });
				github.review(pull.id, { login: 'bea', body: 'Look again.' });
				expect(await engaged()).toBe(true);
			});

			it("leaves the draft engaged by a person's comment past a hundred of Nightjar's", async () => {
				const { github, open, engaged } = world();
				const pull = await open();
				for (let i = 0; i < 100; i += 1) github.say(pull.id, 'nightjar-bot', 'Built.');
				expect(await engaged()).toBe(false);
				github.say(pull.id, 'bea', 'Look again.');
				expect(await engaged()).toBe(true);
			});

			it.each(['bea', 'copilot-pull-request-reviewer[bot]'])(
				'leaves the draft engaged by a review of %s beside it',
				async (login) => {
					const { github, open, engaged } = world();
					const pull = await open();
					github.review(pull.id, { login: SCANNER, body: '' });
					github.review(pull.id, { login, body: 'Look again.' });
					expect(await engaged()).toBe(true);
				}
			);
		}
	);

	describe('a failed check run that is not an Actions job', () => {
		const alerted = async (annotations: NewCheckRun['annotations']) => {
			const { github, open, one } = draftsWorld();
			const pull = await open('factory/1-a', 'c1');
			const id = github.checkRun('c1', {
				name: 'CodeQL',
				conclusion: 'failure',
				app: 'github-advanced-security',
				output: { title: '2 new alerts', summary: 'Security Alerts: 2 high' },
				...(annotations === undefined ? {} : { annotations })
			});
			return { github, pull, id, failed: (await one(pull)).checks.failed };
		};

		it('gives each annotation after the title and summary: its path, end line, title and message', async () => {
			const { failed } = await alerted([
				{
					path: 'src/markdown.ts',
					startLine: 38,
					line: 40,
					title: 'Incomplete multi-character sanitization',
					message: 'This string may still contain <script.'
				},
				{ path: 'src/b.ts', line: 7, message: 'The value is never read.' }
			]);
			expect(failed).toEqual([
				{
					check: 'CodeQL',
					job: '',
					step: '',
					logTail: [
						'2 new alerts',
						'Security Alerts: 2 high',
						'src/markdown.ts:40  Incomplete multi-character sanitization',
						'This string may still contain <script.',
						'src/b.ts:7',
						'The value is never read.'
					].join('\n')
				}
			]);
		});

		it.each([
			['the annotations cannot be read', 'unreadable' as const],
			['it has no annotation', undefined]
		])('gives the title and summary alone when %s', async (_, annotations) => {
			const { github, id, failed } = await alerted(annotations);
			expect(failed.map((f) => f.logTail)).toEqual(['2 new alerts\nSecurity Alerts: 2 high']);
			expect(github.calls.map((c) => c.path)).toContain(
				`repos/o/r/check-runs/${String(id)}/annotations`
			);
		});

		it('reads no annotations for an Actions job, whose failure stays its log', async () => {
			const { github, open, one } = draftsWorld();
			const pull = await open('factory/1-a', 'c1');
			github.actionsJob('c1', {
				workflow: 'CI',
				name: 'test',
				conclusion: 'failure',
				steps: [{ name: 'Run npm test', conclusion: 'failure' }],
				log: stamped('red')
			});
			expect((await one(pull)).checks.failed).toEqual([
				{ check: 'CI / test', job: 'test', step: 'Run npm test', logTail: 'red', log: 'red' }
			]);
			expect(github.calls.filter((c) => c.path.endsWith('/annotations'))).toEqual([]);
		});
	});

	describe('under a Nightjar App', () => {
		const BOT = 'nightjar-ann[bot]';
		// a draft the App opened, each call carrying its token, so GitHub authors its writes as the bot; ann may push
		const appWorld = () => {
			const github = new FakeGitHub('o/r', 'ann');
			github.asApp(BOT);
			github.grant('ann', 'write');
			github.grant(BOT, 'write');
			const gh: GhRunner = (args, env) => github.gh(args, { ...env, GH_TOKEN: 'ghs_1' });
			const host = new GitHubCodeHost('o/r', gh, noGit, {
				actingLogin: () => Promise.resolve(BOT)
			});
			const open = async () => {
				github.pushed('factory/1-a', 'c1');
				return host.createDraft({ title: 'A', head: 'factory/1-a', base: 'main', body: 'Built.' });
			};
			const draft = async () => (await host.nightjarDrafts())[0];
			return { github, host, open, draft };
		};

		it("is engaged by the owner's own comment, as by any login but the App's bot (docs/adr/0004)", async () => {
			const { github, host, open, draft } = appWorld();
			const pull = await open();
			await host.comment(pull, '**Nightjar review: approve**');
			expect((await draft())?.personEngaged).toBe(false);
			github.say(pull.id, 'ann', 'Why this change?');
			expect((await draft())?.personEngaged).toBe(true);
		});

		it("is engaged by the owner's own review", async () => {
			const { github, open, draft } = appWorld();
			const pull = await open();
			github.review(pull.id, { login: 'ann', body: 'Looks right.', state: 'APPROVED' });
			expect((await draft())?.personEngaged).toBe(true);
		});

		it("trusts the owner's request for changes, and never the App's bot's", async () => {
			const { github, host, open } = appWorld();
			const pull = await open();
			github.review(pull.id, { login: BOT, body: 'Fix it.', state: 'CHANGES_REQUESTED' });
			github.review(pull.id, { login: 'ann', body: 'Not yet.', state: 'CHANGES_REQUESTED' });
			const [listed] = await host.openPulls('factory/');
			expect(listed?.changesRequested.map((r) => [r.author, r.trusted])).toEqual([
				[BOT, false],
				['ann', true]
			]);
		});
	});

	it('reads the signed-in login once', async () => {
		const { github, host, open } = draftsWorld();
		await open('factory/1-a');
		await open('factory/2-b');
		await host.nightjarDrafts();
		await host.nightjarDrafts();
		expect(github.calls.filter((c) => c.path === 'user')).toHaveLength(1);
	});

	it('fails with the reason when GitHub cannot list the pull requests', async () => {
		const { github, host } = draftsWorld();
		github.signOut();
		await expect(host.nightjarDrafts()).rejects.toThrow(GitHubFailure);
	});
});

// draftsWorld with a clock a spec moves on, and the calls each listing made past its first, the list itself.
function keptWorld() {
	const github = new FakeGitHub('o/r', 'nightjar-bot');
	let now = 0;
	const host = new GitHubCodeHost('o/r', github.gh, noGit, { now: () => now });
	const open = (branch: string, commit: string) => {
		github.pushed(branch, commit);
		return host.createDraft({ title: branch, head: branch, base: 'main', body: 'b' });
	};
	// the paths a call made, less the list of pull requests and the glance at them
	const asked = async <T>(call: () => Promise<T>) => {
		const from = github.calls.length;
		const got = await call();
		const paths = github.calls
			.slice(from)
			.map((c) => c.path)
			.filter((p) => p !== 'repos/o/r/pulls' && p !== 'graphql');
		return { got, paths };
	};
	const later = (ms: number) => {
		now += ms;
	};
	return { github, host, open, asked, later };
}

const PASSED = { name: 'test', status: 'completed', conclusion: 'success', app: 'x' };

// the reads of a commit's check runs, not of one run's annotations
const checkReads = (paths: readonly string[]) => paths.filter((p) => p.endsWith('/check-runs'));

describe('GitHubCodeHost keeps what it read of a pull request that has not changed', () => {
	it('lists unchanged drafts again with no call past the list and the glance', async () => {
		const { github, host, open, asked } = keptWorld();
		await open('factory/1-a', 'c1');
		await open('factory/2-b', 'c2');
		github.checkRun('c1', PASSED);
		github.checkRun('c2', { ...PASSED, conclusion: 'failure' });
		await host.nightjarDrafts({ commits: true });
		const { paths } = await asked(() => host.nightjarDrafts({ commits: true }));
		expect(paths).toEqual([]);
	});

	it('glances at the open pull requests once a listing', async () => {
		const { github, host, open } = keptWorld();
		await open('factory/1-a', 'c1');
		await open('factory/2-b', 'c2');
		const from = github.calls.length;
		await host.nightjarDrafts();
		expect(
			github.calls.slice(from).filter((c) => String(c.fields.query).includes('pullRequests('))
		).toHaveLength(1);
	});

	it('reads a draft again once someone comments on it', async () => {
		const { github, host, open, asked } = keptWorld();
		const pull = await open('factory/1-a', 'c1');
		await host.nightjarDrafts();
		github.say(pull.id, 'bea', 'Why this change?');
		const from = github.calls.length;
		const { got } = await asked(() => host.nightjarDrafts());
		expect(got[0]?.personEngaged).toBe(true);
		expect(
			github.calls
				.slice(from)
				.some((c) => String(c.fields.query).includes(`pullRequest(number: ${String(pull.id)})`))
		).toBe(true);
	});

	it('reads the checks again on the next listing once a pending one finishes', async () => {
		const { github, host, open } = keptWorld();
		await open('factory/1-a', 'c1');
		github.checkRun('c1', { ...PASSED, status: 'in_progress', conclusion: null });
		expect((await host.nightjarDrafts())[0]?.checks.pending).toBe(true);
		github.clearChecks('c1');
		github.checkRun('c1', { ...PASSED, conclusion: 'failure' });
		expect((await host.nightjarDrafts())[0]?.checks).toMatchObject({ pending: false });
		expect((await host.nightjarDrafts())[0]?.checks.failed).toHaveLength(1);
	});

	it('sees a re-run of green checks on the next listing, with no wait', async () => {
		const { github, host, open } = keptWorld();
		await open('factory/1-a', 'c1');
		github.checkRun('c1', PASSED);
		await host.nightjarDrafts();
		github.clearChecks('c1');
		github.checkRun('c1', { ...PASSED, status: 'queued', conclusion: null });
		expect((await host.nightjarDrafts())[0]?.checks.pending).toBe(true);
	});

	it('sees a check that registers after the others went green on the next listing', async () => {
		const { github, host, open } = keptWorld();
		await open('factory/1-a', 'c1');
		github.checkRun('c1', PASSED);
		await host.nightjarDrafts();
		github.checkRun('c1', { ...PASSED, name: 'CodeQL', status: 'in_progress', conclusion: null });
		expect((await host.nightjarDrafts())[0]).toMatchObject({
			checks: { pending: true },
			checkCount: 2
		});
	});

	it('says a conflict from the glance, with no read of the pull request', async () => {
		const { github, host, open, asked } = keptWorld();
		const pull = await open('factory/1-a', 'c1');
		await host.nightjarDrafts();
		github.setMergeable(pull.id, false);
		const { got, paths } = await asked(() => host.nightjarDrafts());
		expect(got[0]?.conflicts).toBe('yes');
		expect(paths).not.toContain(`repos/o/r/pulls/${String(pull.id)}`);
	});

	it('reads the pull request while GitHub has not worked out whether it conflicts', async () => {
		const { github, host, open, asked } = keptWorld();
		const pull = await open('factory/1-a', 'c1');
		github.setMergeable(pull.id, null);
		const { got, paths } = await asked(() => host.nightjarDrafts());
		expect(got[0]?.conflicts).toBe('unknown');
		expect(paths).toContain(`repos/o/r/pulls/${String(pull.id)}`);
	});
});

describe('GitHubCodeHost without the glance', () => {
	it('keeps green checks a while, then reads them again for a re-run', async () => {
		const { github, host, open, later } = keptWorld();
		github.refuseGlance();
		await open('factory/1-a', 'c1');
		github.checkRun('c1', PASSED);
		await host.nightjarDrafts();
		github.clearChecks('c1');
		github.checkRun('c1', { ...PASSED, conclusion: 'failure' });
		expect((await host.nightjarDrafts())[0]?.checks.failed).toEqual([]);
		later(RECHECK_MS);
		expect((await host.nightjarDrafts())[0]?.checks.failed).toHaveLength(1);
	});

	it('reads pending and red checks, and a commit with none yet, on each listing', async () => {
		const { github, host, open, asked } = keptWorld();
		github.refuseGlance();
		await open('factory/1-a', 'c1');
		await host.nightjarDrafts();
		expect(checkReads((await asked(() => host.nightjarDrafts())).paths)).toHaveLength(1);
		github.checkRun('c1', { ...PASSED, status: 'in_progress', conclusion: null });
		await host.nightjarDrafts();
		expect(checkReads((await asked(() => host.nightjarDrafts())).paths)).toHaveLength(1);
		github.clearChecks('c1');
		github.checkRun('c1', { ...PASSED, conclusion: 'failure' });
		await host.nightjarDrafts();
		expect(checkReads((await asked(() => host.nightjarDrafts())).paths)).toHaveLength(1);
	});

	it('reads whether a draft conflicts from the pull request, and keeps a known answer a while', async () => {
		const { github, host, open, asked, later } = keptWorld();
		github.refuseGlance();
		const pull = await open('factory/1-a', 'c1');
		expect((await host.nightjarDrafts())[0]?.conflicts).toBe('no');
		github.setMergeable(pull.id, false);
		const kept = await asked(() => host.nightjarDrafts());
		expect(kept.got[0]?.conflicts).toBe('no');
		expect(kept.paths).toEqual([`repos/o/r/commits/c1/check-runs`, `repos/o/r/commits/c1/status`]);
		later(RECHECK_MS);
		expect((await host.nightjarDrafts())[0]?.conflicts).toBe('yes');
	});
});

describe('GitHubCodeHost follows a pull request that changed', () => {
	it('follows a push to the draft at once', async () => {
		const { github, host, open, asked } = keptWorld();
		await open('factory/1-a', 'c1');
		await host.nightjarDrafts({ commits: true });
		github.pushed('factory/1-a', 'c2', [{ sha: 'c2', message: 'Fix the test' }]);
		const { got } = await asked(() => host.nightjarDrafts({ commits: true }));
		expect(got[0]).toMatchObject({ headCommit: 'c2' });
		expect(got[0]?.commits?.map((c) => c.message)).toEqual(['Fix the test']);
	});

	it('names each commit by its id, read in the one query or on its own', async () => {
		const { github, host, open } = keptWorld();
		const pull = await open('factory/1-a', 'c1');
		github.pushed('factory/1-a', 'c2', [
			{ sha: 'c1', message: 'Build it' },
			{ sha: 'c2', message: 'Fix the test' }
		]);
		const [listed] = await host.openPulls('factory/');
		expect(listed?.commits.map((c) => c.id)).toEqual(['c1', 'c2']);
		expect((await host.pullState(pull)).commits.map((c) => c.id)).toEqual(['c1', 'c2']);
	});

	it('lists open pull requests again with no call past the list until one changes', async () => {
		const { github, host, open, asked } = keptWorld();
		const pull = await open('factory/1-a', 'c1');
		await host.openPulls('factory/');
		expect((await asked(() => host.openPulls('factory/'))).paths).toEqual([]);
		github.review(pull.id, { login: 'bea', body: 'Not yet.', state: 'CHANGES_REQUESTED' });
		const { got } = await asked(() => host.openPulls('factory/'));
		expect(got[0]?.changesRequested.map((r) => r.author)).toEqual(['bea']);
	});
});

describe('GitHubCodeHost.feedback and resolved threads', () => {
	it('leaves out a plain reply in a resolved Review thread and reads it again once reopened', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.grant('bea', 'write');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pull = await host.createDraft({
			title: 'T',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		const start = github.lineComment(pull.id, {
			login: 'ann',
			body: `Q?${FOOTER}`,
			path: 'a',
			line: 1
		});
		const reply = github.replyTo(start, 'bea', 'fixed in abc123');
		github.resolve(start);
		expect(await host.feedback(pull)).toEqual([]);
		github.reopen(reply);
		expect((await host.feedback(pull)).map((f) => f.id)).toEqual([`comment:${String(reply)}`]);
	});
});

// releaseState over the fake GitHub, beyond what the contract suite says: the calls it makes and keeps
describe('GitHubCodeHost.releaseState', () => {
	// a pull request on a repo that has one release branch, cut before the pull request merged
	async function world() {
		const github = new FakeGitHub('o/r', 'nightjar-bot');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		github.cutBranch('release/1.0');
		const pull = await host.createDraft({
			title: 'A change',
			head: 'factory/1-a',
			base: 'main',
			body: ''
		});
		return { github, host, pull };
	}
	const reads = (github: FakeGitHub, part: string) =>
		github.calls.filter((c) => c.path.includes(part)).length;

	it('reads only: no call it makes writes anything', async () => {
		const { github, host, pull } = await world();
		github.merge(pull.id);
		const before = github.calls.length;
		await host.releaseState(pull);
		expect(github.calls.slice(before).every((c) => c.method === 'GET')).toBe(true);
	});

	it('does not ask again while the release branch has not moved since it found the change not yet there', async () => {
		const { github, host, pull } = await world();
		github.merge(pull.id);
		expect(await host.releaseState(pull)).toBe('not yet');
		expect(await host.releaseState(pull)).toBe('not yet');
		expect(reads(github, `/pulls/${String(pull.id)}`)).toBe(1);
		expect(reads(github, '/compare/')).toBe(1);
		// the branch list is read each time, so a branch that moved is seen
		expect(reads(github, '/git/matching-refs/')).toBe(2);
	});

	it('reads again once the release branch moves, and finds the cherry-pick', async () => {
		const { github, host, pull } = await world();
		github.merge(pull.id);
		expect(await host.releaseState(pull)).toBe('not yet');
		github.cherryPick('release/1.0', pull.id, true);
		expect(await host.releaseState(pull)).toBe('in release');
		// the merge commit is kept, so the pull request is read once
		expect(reads(github, `/pulls/${String(pull.id)}`)).toBe(1);
	});
});

describe('GitHubCodeHost.questions', () => {
	const CHOICES: Choice[] = [
		{ letter: 'A', label: 'Accept', consequence: 'Nothing changes.', recommended: true },
		{ letter: 'B', label: 'Write it', consequence: 'The Queue writes it.', recommended: false }
	];
	const ASKING: Review = {
		verdict: 'changes',
		summary: 'One call.',
		issues: [
			{ file: 'src/a.ts', line: 2, problem: 'Accept or write?', fix: 'person', choices: CHOICES }
		]
	};

	it("reads the threads of the signed-in account's last review, past a person's review with the footer and the empty review of a reply", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pull = await host.createDraft({
			title: 'T',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		github.files(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 3 }] }]);
		expect(await host.questions(pull)).toEqual([]);
		await host.postReview(pull, ASKING);
		const [thread] = github.lineThreads(pull.id);
		if (thread === undefined) throw new Error('the review started no thread');
		github.grant('bea', 'write');
		const pick = github.replyTo(thread.id, 'bea', 'b, write it after all');
		github.review(pull.id, { login: 'bea', body: `Copied.${FOOTER}` });
		github.review(pull.id, { login: 'ann', body: '' });

		const [question, ...more] = await host.questions(pull);
		expect(more).toEqual([]);
		expect(question).toMatchObject({
			id: `comment:${String(thread.id)}`,
			problem: 'Accept or write?',
			// where a person replies in a browser: the thread's first comment
			url: `https://github.com/o/r/pull/${String(pull.id)}#discussion_r${String(thread.id)}`,
			choices: CHOICES,
			pick: {
				id: `comment:${String(pick)}`,
				pick: { question: `comment:${String(thread.id)}`, letter: 'B', note: 'write it after all' }
			}
		});
	});

	it("posts a person's answer in the Review thread as written, which reads back as their pick", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		const pull = await host.createDraft({
			title: 'T',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		github.files(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 3 }] }]);
		await host.postReview(pull, ASKING);
		const [thread] = github.lineThreads(pull.id);
		if (thread === undefined) throw new Error('the review started no thread');

		// the person signed in to gh, whose words these are, has write access
		github.grant('ann', 'write');
		await host.answer(pull, `comment:${String(thread.id)}`, 'B, write it after all');
		expect(github.lineThreads(pull.id)[0]?.comments.at(-1)).toEqual({
			login: 'ann',
			body: 'B, write it after all'
		});
		const [question] = await host.questions(pull);
		expect(question?.pick?.pick).toMatchObject({ letter: 'B', note: 'write it after all' });
	});

	describe("for a person's issue with no line on the diff", () => {
		const APART: Review = {
			verdict: 'changes',
			summary: 'Two calls.',
			issues: [
				{ file: 'README.md', problem: 'Keep the flag?', fix: 'person', choices: CHOICES },
				{ file: 'src/a.ts', line: 90, problem: 'Wrap it?', fix: 'person', choices: CHOICES },
				{ file: 'README.md', problem: 'Who owns it?', fix: 'person' }
			]
		};

		async function reviewed() {
			const github = new FakeGitHub('o/r', 'ann');
			const host = new GitHubCodeHost('o/r', github.gh, noGit);
			const pull = await host.createDraft({
				title: 'T',
				head: 'factory/1-a',
				base: 'main',
				body: 'b'
			});
			github.files(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 3 }] }]);
			const { url } = await host.postReview(pull, APART);
			github.grant('bea', 'write');
			return { github, host, pull, url };
		}

		it('posts one pull request comment headed Decision N for each, numbered from 1 in the Review order, naming its review', async () => {
			const { github, pull, url } = await reviewed();
			const [first, second, ...more] = github.said(pull.id);
			expect(more).toEqual([]);
			expect(first).toBe(
				`**Decision 1**: \`README.md\` ([the Review](${url}))\n\nKeep the flag? (a person's to settle)\n\n**A** (recommended): Accept. Nothing changes.\n\n**B**: Write it. The Queue writes it.\n\nReply with 1 and a letter, or in your own words.${FOOTER}`
			);
			expect(second).toMatch(/^\*\*Decision 2\*\*: `src\/a\.ts:90` \(/);
			expect(second).toContain('Reply with 2 and a letter, or in your own words.');
		});

		it('lists each Decision with its number and the comment that asks it, after the threads', async () => {
			const { host, pull } = await reviewed();
			const listed = await host.questions(pull);
			expect(listed.map((q) => [q.problem, q.decision, q.url?.includes('#issuecomment-')])).toEqual(
				[
					['Keep the flag?', 1, true],
					['Wrap it?', 2, true]
				]
			);
		});

		it("posts a person's answer to a Decision on the conversation, as written", async () => {
			const { github, host, pull } = await reviewed();
			const [first] = await host.questions(pull);
			if (first === undefined) throw new Error('no Decision');
			github.grant('ann', 'write');
			await host.answer(pull, first.id, '1B');
			expect(github.said(pull.id).at(-1)).toBe('1B');
			expect((await host.questions(pull))[0]?.pick?.pick).toMatchObject({ letter: 'B' });
		});

		it('points to each Decision in the review text, and to none for an issue with no Choices', async () => {
			const { github, pull } = await reviewed();
			const [review] = github.postedReviews(pull.id);
			expect(review?.body).toContain(
				"`README.md`: Keep the flag? (a person's to settle) See Decision 1."
			);
			expect(review?.body).toContain(
				"`src/a.ts:90`: Wrap it? (a person's to settle) See Decision 2."
			);
			expect(review?.body).toMatch(/`README\.md`: Who owns it\? \(a person's to settle\)\n/);
		});

		it('reads N and a letter in a trusted conversation comment as a pick of that Decision, and nothing else', async () => {
			const { github, host, pull } = await reviewed();
			const [, second] = await host.questions(pull);
			const said = (login: string, body: string) =>
				`comment:${String(github.say(pull.id, login, body).id)}`;
			const early = said('bea', '2 a');
			const picked = said('bea', '2B but keep it');
			const plain = said('bea', 'B');
			const outsider = said('mallory', '1A');
			const feedback = await host.feedback(pull);
			const pickOf = (id: string) => feedback.find((f) => f.id === id)?.pick;
			expect(pickOf(picked)).toEqual({ question: second?.id, letter: 'B', note: 'but keep it' });
			expect(pickOf(early)).toEqual({ question: second?.id, letter: 'A', note: '' });
			expect(pickOf(plain)).toBeUndefined();
			expect(pickOf(outsider)).toBeUndefined();
			const [first, again] = await host.questions(pull);
			expect(first?.pick).toBeUndefined();
			expect(again?.pick?.id).toBe(picked);
		});

		it("answers a pick in the conversation, quoting it, and leaves Nightjar's own Decision comments out of the feedback", async () => {
			const { github, host, pull } = await reviewed();
			const pick = `comment:${String(github.say(pull.id, 'bea', '1A').id)}`;
			expect((await host.feedback(pull)).map((f) => f.id)).toEqual([pick]);
			await host.reply(pull, pick, 'Done in abc1234.');
			const last = github.said(pull.id).at(-1) ?? '';
			expect(last).toContain('> 1A');
			expect(last).toContain('Done in abc1234.');
			expect(last.endsWith(FOOTER)).toBe(true);
		});

		it('keeps reading the Decisions and Review posted as the owner before a Nightjar App, with their picks (docs/adr/0051)', async () => {
			const { github, pull } = await reviewed();
			const BOT = 'nightjar-ann[bot]';
			github.asApp(BOT);
			const gh: GhRunner = (args, env) => github.gh(args, { ...env, GH_TOKEN: 'ghs_1' });
			const actingLogin = () => Promise.resolve(BOT);
			const app = new GitHubCodeHost('o/r', gh, noGit, { actingLogin, owner: 'ann' });
			const picked = `comment:${String(github.say(pull.id, 'bea', '2B').id)}`;
			const [first, second, ...more] = await app.questions(pull);
			expect(more).toEqual([]);
			expect(first?.problem).toBe('Keep the flag?');
			expect(second?.pick?.id).toBe(picked);
			expect((await app.feedback(pull)).find((f) => f.id === picked)?.pick).toEqual({
				question: second?.id,
				letter: 'B',
				note: ''
			});
			// with no owner named, the owner's words are a person's, and no Decision is Nightjar's
			const ownerless = new GitHubCodeHost('o/r', gh, noGit, { actingLogin });
			expect(await ownerless.questions(pull, 'every')).toEqual([]);
			// the App's own later Review links the owner's as the earlier one
			await app.postReview(pull, APART);
			const [owners, apps] = github.postedReviews(pull.id);
			expect(apps?.body).toContain(owners?.url ?? 'no earlier review');
		});
	});
});

describe('GitHubCodeHost.commitChecks', () => {
	const COMMIT = 'abc1234def5678';
	const world = () => {
		const github = new FakeGitHub('o/r', 'nightjar-bot');
		return { github, host: new GitHubCodeHost('o/r', github.gh, noGit) };
	};
	const run = (conclusion: string | null, name = 'test') => ({
		name,
		status: conclusion === null ? 'in_progress' : 'completed',
		conclusion,
		app: 'github-actions'
	});

	it('says none for a commit with no check run and no commit status', async () => {
		const { host } = world();
		expect(await host.commitChecks(COMMIT)).toBe('none');
	});

	it('says passed when every check run and status finished green, skipped or neutral', async () => {
		const { github, host } = world();
		github.checkRun(COMMIT, run('success', 'test'));
		github.checkRun(COMMIT, run('skipped', 'deploy'));
		github.checkRun(COMMIT, run('neutral', 'size'));
		github.commitStatus(COMMIT, { context: 'ci/legacy', state: 'success' });
		expect(await host.commitChecks(COMMIT)).toBe('passed');
	});

	it('says passed for a commit with a commit status and no check run', async () => {
		const { github, host } = world();
		github.commitStatus(COMMIT, { context: 'ci/legacy', state: 'success' });
		expect(await host.commitChecks(COMMIT)).toBe('passed');
	});

	it.each(['failure', 'timed_out', 'cancelled', 'startup_failure', 'action_required'])(
		'says failed when a check run ended in %s',
		async (conclusion) => {
			const { github, host } = world();
			github.checkRun(COMMIT, run('success', 'lint'));
			github.checkRun(COMMIT, run(conclusion, 'test'));
			expect(await host.commitChecks(COMMIT)).toBe('failed');
		}
	);

	it.each(['failure', 'error'])('says failed when a commit status is %s', async (state) => {
		const { github, host } = world();
		github.checkRun(COMMIT, run('success'));
		github.commitStatus(COMMIT, { context: 'ci/legacy', state });
		expect(await host.commitChecks(COMMIT)).toBe('failed');
	});

	it('says pending while a check run has not finished', async () => {
		const { github, host } = world();
		github.checkRun(COMMIT, run('success', 'lint'));
		github.checkRun(COMMIT, run(null, 'test'));
		expect(await host.commitChecks(COMMIT)).toBe('pending');
	});

	it('says pending while a commit status is pending', async () => {
		const { github, host } = world();
		github.commitStatus(COMMIT, { context: 'ci/legacy', state: 'pending' });
		expect(await host.commitChecks(COMMIT)).toBe('pending');
	});

	it('says failed, not pending, when one check is red while another still runs', async () => {
		const { github, host } = world();
		github.checkRun(COMMIT, run('failure', 'test'));
		github.checkRun(COMMIT, run(null, 'lint'));
		expect(await host.commitChecks(COMMIT)).toBe('failed');
	});

	it('reads the commit it is given, with the check runs and statuses of that commit only', async () => {
		const { github, host } = world();
		github.checkRun('other', run('failure'));
		github.checkRun(COMMIT, run('success'));
		expect(await host.commitChecks(COMMIT)).toBe('passed');
	});

	it('reads every page of a commit with more than a hundred check runs', async () => {
		const { github, host } = world();
		for (let i = 0; i < 100; i += 1) github.checkRun(COMMIT, run('success', `job ${String(i)}`));
		github.checkRun(COMMIT, run('failure', 'the hundred and first'));
		expect(await host.commitChecks(COMMIT)).toBe('failed');
	});

	it('asks only through gh api, for the commit and nothing else', async () => {
		const { github, host } = world();
		await host.commitChecks(COMMIT);
		expect(github.calls.map((c) => c.path)).toEqual([
			`repos/o/r/commits/${COMMIT}/check-runs`,
			`repos/o/r/commits/${COMMIT}/status`
		]);
	});

	it('refuses with its own words when GitHub cannot answer, so a caller can say it cannot tell', async () => {
		const host = new GitHubCodeHost(
			'o/r',
			() => Promise.resolve(failed('HTTP 404: No commit found')),
			noGit
		);
		await expect(host.commitChecks(COMMIT)).rejects.toThrow(GitHubFailure);
	});
});

describe('GitHubCodeHost reads its stale pull requests in one GraphQL query', () => {
	const BOT = 'nightjar-ann[bot]';
	// three drafts: #1 with two commits, Bob's request for changes and a red Actions job; #2 with a comment by Bea, a red commit status and a pending check; #3 with a request for changes by a bot, whose login GraphQL gives without [bot], and a red check of another app
	const world = (refuse: boolean) => {
		const github = new FakeGitHub('o/r', 'ann');
		github.grant('bob', 'write');
		const gh: GhRunner = (args, env) =>
			refuse && args.some((a) => a.includes('fragment P on PullRequest'))
				? Promise.resolve(failed('gh: Something went wrong (HTTP 502)'))
				: github.gh(args, env);
		const host = new GitHubCodeHost('o/r', gh, noGit);
		const open = async (n: number, commits: number) => {
			const head = `factory/${String(n)}-x`;
			const shas = Array.from({ length: commits }, (_, i) => `c${String(n)}${String(i)}`);
			github.pushed(
				head,
				shas.at(-1) ?? '',
				shas.map((sha) => ({ sha, message: `Commit ${sha}\n\nNightjar-Ticket: #${String(n)}` }))
			);
			const pull = await host.createDraft({
				title: `F${String(n)}`,
				head,
				base: 'main',
				body: 'b'
			});
			return { pull, sha: shas.at(-1) ?? '' };
		};
		return { github, host, open };
	};
	const read = async (refuse: boolean) => {
		const { github, host, open } = world(refuse);
		const one = await open(1, 2);
		github.review(one.pull.id, { login: 'bob', body: 'Not yet.', state: 'CHANGES_REQUESTED' });
		github.actionsJob(one.sha, {
			name: 'test',
			workflow: 'CI',
			conclusion: 'failure',
			steps: [{ name: 'Run tests', conclusion: 'failure' }],
			log: 'line\nFAIL x'
		});
		const two = await open(2, 1);
		github.say(two.pull.id, 'bea', 'Why this?');
		github.commitStatus(two.sha, { context: 'ci/legacy', state: 'failure', description: 'Broke.' });
		github.checkRun(two.sha, { name: 'slow', status: 'in_progress', app: 'other' });
		const three = await open(3, 1);
		github.review(three.pull.id, { login: BOT, body: 'Mine.', state: 'CHANGES_REQUESTED' });
		github.checkRun(three.sha, {
			name: 'lint',
			conclusion: 'failure',
			app: 'other',
			output: { title: 'Lint', summary: '2 errors' }
		});
		const from = github.calls.length;
		const open_ = await host.openPulls('factory/');
		const drafts = await host.nightjarDrafts({ commits: true });
		return { open_, drafts, calls: github.calls.slice(from) };
	};

	it('says of each what reading it alone says', async () => {
		const batched = await read(false);
		const alone = await read(true);
		expect(batched.open_).toEqual(alone.open_);
		expect(batched.drafts).toEqual(alone.drafts);
		expect(
			batched.drafts.map((d) => [d.personEngaged, d.checks.pending, d.checks.failed.length])
		).toEqual([
			[true, false, 1],
			[true, true, 1],
			[true, false, 1]
		]);
	});

	it("reads them in two queries, and alone only a failed Actions job, another app's annotations and whether each author may write", async () => {
		const { calls } = await read(false);
		const rest = calls.filter((c) => c.path !== 'graphql').map((c) => c.path);
		expect(
			rest.filter((p) => !p.startsWith('repos/o/r/pulls?') && p !== 'repos/o/r/pulls')
		).toEqual([
			'repos/o/r/collaborators/bob/permission',
			'user',
			'repos/o/r/collaborators/nightjar-ann%5Bbot%5D/permission',
			'repos/o/r/actions/jobs/2',
			'repos/o/r/actions/jobs/2/logs',
			'repos/o/r/check-runs/6/annotations'
		]);
		expect(
			calls.filter((c) => String(c.fields.query).includes('fragment P on PullRequest'))
		).toHaveLength(2);
	});

	it("counts only the newest run of a check run again, as REST's filter=latest does", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, noGit);
		github.pushed('factory/1-x', 'c1');
		await host.createDraft({ title: 'F', head: 'factory/1-x', base: 'main', body: 'b' });
		github.checkRun('c1', { name: 'test', conclusion: 'failure', app: 'other' });
		github.checkRun('c1', { name: 'test', conclusion: 'success', app: 'other' });
		const [draft] = await host.nightjarDrafts();
		expect(draft?.checks.failed).toEqual([]);
		expect(draft?.checkCount).toBe(1);
	});
});

describe('GitHubCodeHost shares its list of open pull requests, as nightjar ui asks', () => {
	// as long as the page asks it to share
	const LIST_SHARE_MS = 10_000;
	const okGit: GitRunner = () =>
		Promise.resolve<Run>({ ok: true, out: '', err: '', missing: false });
	const world = () => {
		const github = new FakeGitHub('o/r', 'ann');
		let now = 0;
		const host = new GitHubCodeHost('o/r', github.gh, okGit, {
			now: () => now,
			listShareMs: LIST_SHARE_MS
		});
		const open = (n: number) => {
			github.pushed(`factory/${String(n)}-x`, `c${String(n)}`);
			return host.createDraft({
				title: `F${String(n)}`,
				head: `factory/${String(n)}-x`,
				base: 'main',
				body: 'b'
			});
		};
		const lists = (from: number) =>
			github.calls
				.slice(from)
				.filter(
					(c) =>
						c.method === 'GET' && c.path === 'repos/o/r/pulls' && c.query.get('state') === 'open'
				);
		const later = (ms: number) => {
			now += ms;
		};
		return { github, host, open, lists, later };
	};

	it('lists them once for openPulls, nightjarDrafts and botPulls in one poll', async () => {
		const { github, host, open, lists } = world();
		await open(1);
		const from = github.calls.length;
		await host.openPulls('factory/');
		await host.nightjarDrafts();
		await host.botPulls(['factory/']);
		expect(lists(from)).toHaveLength(1);
	});

	it('lists them again after a write of its own, so a draft it just opened is listed', async () => {
		const { github, host, open, lists } = world();
		await open(1);
		await host.nightjarDrafts();
		const pull = await open(2);
		const from = github.calls.length;
		expect((await host.nightjarDrafts()).map((d) => d.pull.id)).toContain(pull.id);
		expect(lists(from)).toHaveLength(1);
	});

	it('lists them again after a push of its own', async () => {
		const { github, host, open, lists } = world();
		await open(1);
		await host.nightjarDrafts();
		await host.push('/work/1-x', 'factory/1-x');
		const from = github.calls.length;
		await host.nightjarDrafts();
		expect(lists(from)).toHaveLength(1);
	});

	it(`lists them again once ${String(LIST_SHARE_MS / 1000)} seconds have passed`, async () => {
		const { github, host, open, lists, later } = world();
		await open(1);
		await host.nightjarDrafts();
		later(LIST_SHARE_MS);
		const from = github.calls.length;
		await host.nightjarDrafts();
		expect(lists(from)).toHaveLength(1);
	});

	it('lists them again after a list that failed', async () => {
		const { github, host, open, lists } = world();
		await open(1);
		github.signOut();
		await expect(host.nightjarDrafts()).rejects.toThrow(GitHubFailure);
		github.signIn();
		const from = github.calls.length;
		await host.nightjarDrafts();
		expect(lists(from)).toHaveLength(1);
	});

	it('lists them at each call when it is not asked to share, as a run reads them', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const host = new GitHubCodeHost('o/r', github.gh, okGit);
		github.pushed('factory/1-x', 'c1');
		await host.createDraft({ title: 'F', head: 'factory/1-x', base: 'main', body: 'b' });
		const from = github.calls.length;
		await host.openPulls('factory/');
		await host.nightjarDrafts();
		expect(
			github.calls.slice(from).filter((c) => c.method === 'GET' && c.path === 'repos/o/r/pulls')
		).toHaveLength(2);
	});
});
