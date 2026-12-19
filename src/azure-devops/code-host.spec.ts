import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { CodeHost, NightjarDraft, Pull, Review } from '../code-host.js';
import { withFooter } from '../footer.js';
import { run, type Env, type Run } from '../git.js';
import { threadText } from '../review-threads.js';
import { AzureDevOpsApi, AzureDevOpsFailure } from './api.js';
import { YOUR_MOVE } from '../pull-opening.js';
import {
	azureMarkdown,
	AzureReposCodeHost,
	DESCRIPTION_LIMIT,
	REFERENCES_MARK,
	type AzureGitRunner
} from './code-host.js';
import { FakeAzureDevOps } from './fake-azure-devops.js';
import type { AzureDevOpsSignIn } from './sign-in.js';

const ok: Run = { ok: true, out: '', err: '', missing: false };
const refused: Run = {
	ok: false,
	out: '',
	err: 'fatal: Authentication failed for https://dev.azure.com/contoso/Fabrikam/_git/app/\n',
	missing: false
};

// A sign-in whose token changes each time it is refreshed.
function tokens(): AzureDevOpsSignIn & { refreshed: number } {
	const state = {
		refreshed: 0,
		authorization: () => Promise.resolve(`Bearer token-${String(state.refreshed)}`),
		via: () => Promise.resolve('the Azure CLI'),
		refresh: () => {
			state.refreshed += 1;
			return Promise.resolve();
		}
	};
	return state;
}

function world() {
	const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
	ado.repository('app');
	return ado;
}

const noGit: AzureGitRunner = () => Promise.resolve(ok);

describe('AzureReposCodeHost', () => {
	let base: string | null = null;
	afterEach(async () => {
		if (base !== null) await rm(base, { recursive: true, force: true });
		base = null;
	});

	it('pushes to the repo factory.json names, its sign-in a header for Azure DevOps alone', async () => {
		const ran: { args: readonly string[]; cwd: string; extra: Env }[] = [];
		const git: AzureGitRunner = (args, cwd, extra) => {
			ran.push({ args, cwd, extra });
			return Promise.resolve(ok);
		};
		const api = new AzureDevOpsApi('contoso', tokens(), world().request);
		await new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam Fiber', repo: 'Fiber App', referencesAs: 'work items' },
			git
		).push('/work/1-a', 'factory/1-a');
		expect(ran).toHaveLength(1);
		expect(ran[0]?.args).toEqual([
			'push',
			'-q',
			'https://dev.azure.com/contoso/Fabrikam%20Fiber/_git/Fiber%20App',
			'HEAD:refs/heads/factory/1-a'
		]);
		expect(ran[0]?.cwd).toBe('/work/1-a');
		expect(ran[0]?.extra).toEqual({
			GIT_TERMINAL_PROMPT: '0',
			GIT_CONFIG_COUNT: '2',
			GIT_CONFIG_KEY_0: 'http.https://dev.azure.com/.extraHeader',
			GIT_CONFIG_VALUE_0: 'Authorization: Bearer token-0',
			GIT_CONFIG_KEY_1: 'credential.helper',
			GIT_CONFIG_VALUE_1: ''
		});
	});

	it('leaves the token in no git config and no remote, with real git', async () => {
		base = await mkdtemp(join(tmpdir(), 'nightjar-azure-repos-'));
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
		await git(['init', '-q', '-b', 'main', folder], base);
		await git(['commit', '-q', '--allow-empty', '-m', 'one'], folder);
		const api = new AzureDevOpsApi('contoso', tokens(), world().request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			(args, cwd, extra) => run('git', args, cwd, { ...env, ...extra }),
			origin
		);
		await host.push(folder, 'factory/1-a');
		expect(await git(['rev-parse', 'refs/heads/factory/1-a'], origin)).toBe(
			await git(['rev-parse', 'HEAD'], folder)
		);
		for (const file of [join(folder, '.git', 'config'), join(origin, 'config'), config]) {
			expect(await readFile(file, 'utf8')).not.toMatch(/token-|Authorization/);
		}
		expect(await git(['remote'], folder)).toBe('');
	});

	it('signs in afresh and pushes once more when a push is refused, then names why', async () => {
		const signIn = tokens();
		const headers: (string | undefined)[] = [];
		const git: AzureGitRunner = (_args, _cwd, extra) => {
			headers.push(extra.GIT_CONFIG_VALUE_0);
			return Promise.resolve(headers.length === 1 ? refused : ok);
		};
		const api = new AzureDevOpsApi('contoso', signIn, world().request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			git
		);
		await host.push('/w', 'factory/1-a');
		expect(headers).toEqual(['Authorization: Bearer token-0', 'Authorization: Bearer token-1']);

		const never = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			() => Promise.resolve(refused)
		);
		const fault = await never.push('/w', 'factory/1-a').catch((e: unknown) => e);
		if (!(fault instanceof AzureDevOpsFailure)) throw fault;
		expect(fault.message).toBe(
			'git could not push factory/1-a to Azure Repos: fatal: Authentication failed for https://dev.azure.com/contoso/Fabrikam/_git/app/'
		);
	});

	it('reads the name Azure Repos spells a repo with, whatever case it was asked by, and none for a repo the project lacks', async () => {
		const ado = world();
		ado.repository('Other-App');
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const named = (repo: string) =>
			new AzureReposCodeHost(api, { project: 'Fabrikam', repo, referencesAs: 'text' }, noGit);
		expect(await named('other-app').spelledName()).toBe('Other-App');
		expect(await named('OTHER-APP').spelledName()).toBe('Other-App');
		expect(await named('missing-app').spelledName()).toBeNull();
	});

	it('cuts a body to what Azure Repos keeps, and never cuts the references', async () => {
		const ado = world();
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			noGit
		);
		const long = `Nightjar built it.\n\n${'x'.repeat(5000)}`;
		const pull = await host.createDraft({
			title: 'A',
			head: 'factory/1-a',
			base: 'main',
			body: long
		});
		expect(ado.pullRequestAt(pull.id).description.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
		expect(ado.pullRequestAt(pull.id).description).toMatch(/^Nightjar built it\./);
		await host.placeReferences(pull, [
			{ id: '7', text: '[issue 7](https://github.com/o/r/issues/7)' }
		]);
		await host.editBody(pull, long);
		const body = ado.pullRequestAt(pull.id).description;
		expect(body.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
		expect(body).toContain('Cut short');
		expect(body.endsWith(`${REFERENCES_MARK}\n- [issue 7](https://github.com/o/r/issues/7)`)).toBe(
			true
		);
	});

	it("rewrites GitHub's alert and folds before it cuts the body, so Your move still comes first", async () => {
		const ado = world();
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			noGit
		);
		const opening = `Nightjar's build ended at \`abc1234\`: the Review left you a choice.\n\n${YOUR_MOVE}\n>\n> - Pick A or B for \`src/a.ts\`.\n>\n> Then hand it back.`;
		const history = `<details>\n<summary>Review history (3 Reviews, 2 rounds)</summary>\n\n${'- **Round 1**: fixed, $0.50. Added a spec.\n'.repeat(100)}\n</details>`;
		const cost = `<!-- nightjar-cost -->\n<details>\n<summary>Cost: $3.95</summary>\n\n- Review: $1.85\n\n</details>`;
		const body = `${opening}\n\n## Review\n\n### Review 3: Changes asked\n\n${history}\n\n${cost}`;
		expect(body.length).toBeGreaterThan(DESCRIPTION_LIMIT);
		const pull = await host.createDraft({ title: 'A', head: 'factory/1-a', base: 'main', body });
		await host.placeReferences(pull, [{ id: '7', text: '#7' }]);
		const posted = [ado.pullRequestAt(pull.id).description];
		await host.editBody(pull, body);
		posted.push(ado.pullRequestAt(pull.id).description);
		for (const text of posted) {
			expect(text).not.toMatch(/<details|<summary|<\/details>|\[!IMPORTANT\]/);
			expect(text.length).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
			expect(
				text.startsWith(
					"Nightjar's build ended at `abc1234`: the Review left you a choice.\n\n> **Your move**\n>\n> - Pick A or B"
				)
			).toBe(true);
			expect(text).toContain(
				'### Review 3: Changes asked\n\n**Review history (3 Reviews, 2 rounds)**\n\n- **Round 1**'
			);
			expect(text).toContain('Cut short');
		}
	});

	it('rewrites a fold as its summary in bold followed by its content, and keeps the hidden line', () => {
		expect(
			azureMarkdown(
				`Top.\n\n<!-- nightjar-cost -->\n<details>\n<summary>Cost: $3.95</summary>\n\n- Review: $1.85\n\n</details>\n\n<!-- nightjar-feature: 1 -->`
			)
		).toBe(
			'Top.\n\n<!-- nightjar-cost -->\n**Cost: $3.95**\n\n- Review: $1.85\n\n<!-- nightjar-feature: 1 -->'
		);
		const once = azureMarkdown(`${YOUR_MOVE}\n>\n> - One.`);
		expect(once).toBe('> **Your move**\n>\n> - One.');
		expect(azureMarkdown(once)).toBe(once);
	});

	it('keeps one references block when the body it is given holds blocks already, and keeps the marks', async () => {
		const ado = world();
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			noGit
		);
		const pull = await host.createDraft({
			title: 'A',
			head: 'factory/1-a',
			base: 'main',
			body: 'First'
		});
		await host.placeReferences(pull, [{ id: '7', text: '#7' }]);
		const block = `${REFERENCES_MARK}\n- #7`;
		await host.editBody(
			pull,
			`Built.\n\n${block}\n\n<!-- nightjar-published -->\n\n${block}\n\n<!-- nightjar-conflicts: handed to a person -->`
		);
		const body = ado.pullRequestAt(pull.id).description;
		expect(body.split(REFERENCES_MARK)).toHaveLength(2);
		expect(body).toContain('<!-- nightjar-published -->');
		expect(body).toContain('<!-- nightjar-conflicts: handed to a person -->');
		expect(body.endsWith(block)).toBe(true);
	});

	it('links work items without naming them in the body, and gives the pull request page', async () => {
		const ado = world();
		const ticket = ado.workItem({ type: 'Product Backlog Item', title: 'A' });
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'work items' },
			noGit
		);
		const pull = await host.createDraft({
			title: 'A',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		expect(pull.url).toBe(
			`https://dev.azure.com/contoso/Fabrikam/_git/app/pullrequest/${String(pull.id)}`
		);
		await host.placeReferences(pull, [{ id: String(ticket), text: `#${String(ticket)}` }]);
		expect(ado.linkedWorkItems(pull.id)).toEqual([ticket]);
		expect(ado.pullRequestAt(pull.id).description).toBe('b');
	});

	it('reads the repo, and names it when Azure DevOps has none', async () => {
		const ado = world();
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const settings = { project: 'Fabrikam', referencesAs: 'text' as const };
		await new AzureReposCodeHost(api, { ...settings, repo: 'app' }, noGit).check();
		await expect(
			new AzureReposCodeHost(api, { ...settings, repo: 'gone' }, noGit).check()
		).rejects.toThrow(/could not read the repo gone: HTTP 404/);
	});
});

describe('AzureReposCodeHost.markPull', () => {
	const setUp = (mark?: string) => {
		const ado = world();
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const host = new AzureReposCodeHost(
			api,
			{
				project: 'Fabrikam',
				repo: 'app',
				referencesAs: 'text',
				...(mark === undefined ? {} : { mark })
			},
			noGit
		);
		const draft = (head: string) =>
			host.createDraft({ title: 'A Feature', head, base: 'main', body: 'The body' });
		return { ado, host, draft };
	};

	it('puts the nightjar label on the pull request and on no other', async () => {
		const { ado, host, draft } = setUp();
		const mine = await draft('factory/1-a');
		const theirs = await draft('feature/by-a-person');
		await host.markPull(mine);
		expect(ado.labelsOf(mine.id)).toEqual(['nightjar']);
		expect(ado.labelsOf(theirs.id)).toEqual([]);
	});

	it('puts the name factory.json gives', async () => {
		const { ado, host, draft } = setUp('built-by-nightjar');
		const mine = await draft('factory/1-a');
		await host.markPull(mine);
		expect(ado.labelsOf(mine.id)).toEqual(['built-by-nightjar']);
	});

	it('is no fault when the pull request already has the label, whatever its case', async () => {
		const { ado, host, draft } = setUp();
		const mine = await draft('factory/1-a');
		await host.markPull(mine);
		await host.markPull(mine);
		expect(ado.labelsOf(mine.id)).toEqual(['nightjar']);
		const other = await draft('factory/2-b');
		await new AzureDevOpsApi('contoso', ado.signIn(), ado.request).call('label it by hand', {
			method: 'POST',
			url:
				'https://dev.azure.com/contoso/Fabrikam/_apis/git/repositories/app/pullRequests/' +
				`${String(other.id)}/labels?api-version=7.1`,
			body: { name: 'Nightjar' }
		});
		await host.markPull(other);
		expect(ado.labelsOf(other.id)).toEqual(['Nightjar']);
	});

	it('names the pull request in the fault when Azure DevOps refuses', async () => {
		const { ado, host, draft } = setUp();
		const mine = await draft('factory/1-a');
		ado.failNext(/\/labels\?/, 403);
		await expect(host.markPull(mine)).rejects.toThrow(/read the labels of pull request/);
	});
});

// A Code host over the fake, where opening a draft pushes its branch first.
function drafting() {
	const ado = world();
	const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
	const host = new AzureReposCodeHost(
		api,
		{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
		noGit
	);
	let pushes = 0;
	const push = (branch: string) => {
		pushes += 1;
		const sha = String(pushes).padStart(40, 'a');
		ado.pushed(branch, sha);
		return sha;
	};
	const open = async (branch: string, body = `Body of ${branch}`) => {
		push(branch);
		return host.createDraft({ title: branch, head: branch, base: 'main', body });
	};
	const one = async (pull: Pull): Promise<NightjarDraft> => {
		const found = (await host.nightjarDrafts()).find((d) => d.pull.id === pull.id);
		if (found === undefined) throw new Error(`pull request ${String(pull.id)} is not listed`);
		return found;
	};
	return { ado, host, open, push, one };
}

describe('AzureReposCodeHost.feedback and resolved threads', () => {
	it('leaves out the comments of a resolved Review thread and reads them again once reopened', async () => {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		const line = ado.sayOnPull(pull.id, ado.person, 'Rename it.', {
			on: { path: 'src/a.ts', line: 3 }
		});
		ado.resolveThread(pull.id, line.thread, 'closed');
		expect(await host.feedback(pull)).toEqual([]);
		ado.reopenThread(pull.id, line.thread);
		expect((await host.feedback(pull)).map((f) => f.body)).toEqual(['Rename it.']);
	});
});

const stamped = (line: string) => `2026-11-04T06:53:39.1234567Z ${line}`;

describe('AzureReposCodeHost.conflicts', () => {
	it('answers from mergeStatus: conflicts is yes, succeeded is no, anything else is unknown', async () => {
		const ado = world();
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			noGit
		);
		const pull = await host.createDraft({
			title: 'A',
			head: 'factory/1-a',
			base: 'main',
			body: 'b'
		});
		expect(await host.conflicts(pull)).toBe('no');
		ado.setMergeStatus(pull.id, 'conflicts');
		expect(await host.conflicts(pull)).toBe('yes');
		for (const status of ['queued', 'notSet', 'rejectedByPolicy', 'failure']) {
			ado.setMergeStatus(pull.id, status);
			expect(await host.conflicts(pull)).toBe('unknown');
		}
		ado.setMergeStatus(pull.id, 'succeeded');
		expect(await host.conflicts(pull)).toBe('no');
	});
});

describe('AzureReposCodeHost.botPulls behind', () => {
	const opened = async () => {
		const ado = world();
		const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
		const host = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
			noGit
		);
		const pull = await host.createDraft({
			title: 'Bump left-pad from 1.0.0 to 1.1.0',
			head: 'dependabot/npm_and_yarn/left-pad-1.1.0',
			base: 'main',
			body: ''
		});
		ado.markReady(pull.id);
		return { ado, host, pull };
	};

	it('says a pull request is behind when diffs/commits counts base commits its head lacks', async () => {
		const { ado, host, pull } = await opened();
		ado.pushed('dependabot/npm_and_yarn/left-pad-1.1.0', '1'.repeat(40));
		expect((await host.botPulls(['dependabot/']))[0]?.behind).toBe(false);
		ado.fallBehind(pull.id);
		expect((await host.botPulls(['dependabot/']))[0]?.behind).toBe(true);
	});

	it('leaves behind out while the pull request has no head commit to compare', async () => {
		const { host } = await opened();
		const [listed] = await host.botPulls(['dependabot/']);
		expect(listed).toBeDefined();
		expect(listed).not.toHaveProperty('behind');
	});
});

describe('AzureReposCodeHost.nightjarDrafts conflicts', () => {
	it('reports each draft’s conflict state from mergeStatus: yes, no or unknown', async () => {
		const { ado, open, one } = drafting();
		const a = await open('factory/1-a');
		const b = await open('factory/2-b');
		const c = await open('factory/3-c');
		ado.setMergeStatus(a.id, 'conflicts');
		ado.setMergeStatus(c.id, 'queued');
		expect((await one(a)).conflicts).toBe('yes');
		expect((await one(b)).conflicts).toBe('no');
		expect((await one(c)).conflicts).toBe('unknown');
	});
});

describe('AzureReposCodeHost.mergedNightjarPulls', () => {
	it("lists the completed pull requests of Nightjar's own branches closed since a time, newest first, each with its whole description", async () => {
		const { ado, host, open } = drafting();
		const marker = '<!-- nightjar-feature: 2 -->';
		const older = await open('factory/1-a');
		const newer = await open('factory/2-b', `${'Nightjar built it. '.repeat(30)}\n\n${marker}`);
		const before = await open('factory/3-c');
		const abandoned = await open('factory/4-d');
		const person = await open('person/5-e');
		const forked = await open('factory/6-f');
		await open('factory/7-g');
		ado.complete(before.id, undefined, '2026-10-01T10:00:00.000Z');
		ado.complete(older.id, undefined, '2026-11-02T10:00:00.000Z');
		ado.complete(newer.id, undefined, '2026-11-02T11:00:00.000Z');
		ado.abandon(abandoned.id);
		ado.complete(person.id, undefined, '2026-11-02T10:00:00.000Z');
		ado.fork(forked.id);
		ado.complete(forked.id, undefined, '2026-11-02T10:00:00.000Z');
		const found = await host.mergedNightjarPulls('2026-11-01T00:00:00.000Z');
		expect(found.map((m) => [m.pull, m.branch, m.mergedAt])).toEqual([
			[newer, 'factory/2-b', '2026-11-02T11:00:00.000Z'],
			[older, 'factory/1-a', '2026-11-02T10:00:00.000Z']
		]);
		// the list cuts a description short, so the marker at its end is read from the pull request itself
		expect(found[0]?.body).toContain(marker);
	});

	it('asks Azure Repos for the completed ones closed since the time, a page at a time', async () => {
		const { ado, host, open } = drafting();
		for (let n = 1; n <= 102; n += 1) {
			const pull = await open(`factory/${String(n)}-x`);
			ado.complete(pull.id, undefined, '2026-11-02T10:00:00.000Z');
		}
		const found = await host.mergedNightjarPulls('2026-11-01T00:00:00.000Z');
		expect(found).toHaveLength(102);
		const lists = ado.asked
			.map((c) => new URL(c.url))
			.filter((u) => u.pathname.endsWith('/pullrequests') && u.searchParams.has('$skip'))
			.map((u) => u.searchParams);
		expect(lists.map((q) => q.get('$skip'))).toEqual(['0', '100']);
		expect(lists[0]?.get('searchCriteria.status')).toBe('completed');
		expect(lists[0]?.get('searchCriteria.queryTimeRangeType')).toBe('closed');
		expect(lists[0]?.get('searchCriteria.minTime')).toBe('2026-11-01T00:00:00.000Z');
	});
});

describe('AzureReposCodeHost.nightjarDrafts', () => {
	it("lists the open drafts on Nightjar's branches oldest first, each with its whole description and head", async () => {
		const { ado, host, open } = drafting();
		const marker = '<!-- nightjar-feature: 1 -->';
		const first = await open('factory/1-a', `${'Nightjar built it. '.repeat(30)}\n\n${marker}`);
		await open('person/fix-typo');
		const second = await open('factory/2-b');
		const ready = await open('factory/3-c');
		const abandoned = await open('factory/4-d');
		const completed = await open('factory/5-e');
		ado.markReady(ready.id);
		ado.abandon(abandoned.id);
		ado.complete(completed.id);
		const drafts = await host.nightjarDrafts();
		expect(drafts.map((d) => [d.pull, d.branch])).toEqual([
			[first, 'factory/1-a'],
			[second, 'factory/2-b']
		]);
		expect(drafts[0]?.body).toContain(marker);
		expect(drafts[0]?.headCommit).toBe(ado.headOf(first.id));
		expect(drafts[0]?.checks).toEqual({ pending: false, failed: [] });
		expect(drafts[0]?.personEngaged).toBe(false);
	});

	it('reads the pull requests a page at a time', async () => {
		const { host, open } = drafting();
		for (let n = 1; n <= 102; n += 1) await open(`factory/${String(n)}-x`);
		const drafts = await host.nightjarDrafts();
		expect(drafts).toHaveLength(102);
		expect(drafts.at(-1)?.branch).toBe('factory/102-x');
	});

	it('is pending while a build policy or a status runs on the head push', async () => {
		const { ado, open, push, one } = drafting();
		const pull = await open('factory/1-a');
		ado.policy(pull.id, { type: 'build', status: 'running', buildId: 1 });
		expect((await one(pull)).checks).toEqual({ pending: true, failed: [] });

		ado.clearChecks(pull.id);
		ado.policy(pull.id, { type: 'build', status: 'queued' });
		expect((await one(pull)).checks.pending).toBe(true);

		ado.clearChecks(pull.id);
		ado.status(pull.id, { name: 'deploy-preview', state: 'pending' });
		expect((await one(pull)).checks.pending).toBe(true);

		// a status on the push before the head says nothing of the head
		ado.status(pull.id, { name: 'lint', state: 'failed' });
		push('factory/1-a');
		expect((await one(pull)).checks).toEqual({ pending: false, failed: [] });

		ado.status(pull.id, { name: 'deploy-preview', state: 'pending', iteration: null });
		expect((await one(pull)).checks.pending).toBe(true);

		// nor does a build of an earlier push
		ado.clearChecks(pull.id);
		ado.policy(pull.id, { type: 'build', status: 'rejected', isExpired: true });
		expect((await one(pull)).checks).toEqual({ pending: true, failed: [] });
	});

	it("names a failed build's check, job, step and log tail, and a status's check alone", async () => {
		const { ado, open, one } = drafting();
		const pull = await open('factory/1-a');
		const log = Array.from({ length: 2050 }, (_, i) => stamped(`line ${String(i + 1)}`)).join('\n');
		const buildId = ado.build([
			{ name: 'Lint', result: 'succeeded', steps: [{ name: 'Lint', result: 'succeeded' }] },
			{
				name: 'Test',
				result: 'failed',
				steps: [
					{ name: 'Checkout', result: 'succeeded', log: stamped('Syncing repository') },
					{ name: 'npm test', result: 'failed', log },
					{ name: 'Publish', result: 'canceled' }
				]
			}
		]);
		ado.policy(pull.id, { type: 'build', status: 'rejected', displayName: 'CI', buildId });
		ado.status(pull.id, { name: 'lint', state: 'failed', description: 'stale' });
		ado.status(pull.id, { name: 'lint', state: 'succeeded' });
		ado.status(pull.id, {
			genre: 'sonar',
			name: 'quality-gate',
			state: 'error',
			description: 'Coverage is 40%'
		});
		// a policy about reviewers is no Pull check
		ado.policy(pull.id, { type: 'reviewers', status: 'rejected' });
		const tail = Array.from({ length: 2000 }, (_, i) => `line ${String(i + 51)}`).join('\n');
		// the whole log too, without its times, for the Pull-check pass to save; a status has no log
		const whole = Array.from({ length: 2050 }, (_, i) => `line ${String(i + 1)}`).join('\n');
		expect((await one(pull)).checks).toEqual({
			pending: false,
			failed: [
				{ check: 'CI', job: 'Test', step: 'npm test', logTail: tail, log: whole },
				{ check: 'sonar/quality-gate', job: '', step: '', logTail: 'Coverage is 40%' }
			]
		});
	});

	it('names a build by its pipeline, and keeps what the build or policy says when the log cannot be read', async () => {
		const { ado, open, one } = drafting();
		const pull = await open('factory/1-a');
		const buildId = ado.build([
			{
				name: 'Job',
				result: 'failed',
				steps: [{ name: 'Bash', result: 'failed', errors: ['Bash exited with code 1.'] }]
			}
		]);
		ado.policy(pull.id, { type: 'build', status: 'rejected', definition: 'app-ci', buildId });
		ado.policy(pull.id, {
			type: 'build',
			status: 'broken',
			definition: 'nightly',
			buildId: 404,
			preview: { jobName: 'Build', taskName: 'Restore', errors: ['No feed found.'] }
		});
		expect((await one(pull)).checks.failed).toEqual([
			{ check: 'app-ci', job: 'Job', step: 'Bash', logTail: 'Bash exited with code 1.' },
			{ check: 'nightly', job: 'Build', step: 'Restore', logTail: 'No feed found.' }
		]);
	});

	it('reads a failed build once', async () => {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		const buildId = ado.build([
			{ name: 'Test', result: 'failed', steps: [{ name: 'Test', result: 'failed', log: 'x' }] }
		]);
		ado.policy(pull.id, { type: 'build', status: 'rejected', buildId });
		await host.nightjarDrafts();
		await host.nightjarDrafts();
		expect(ado.asked.filter((a) => /\/_apis\/build\/builds\//.test(a.url))).toHaveLength(2);
	});

	it('counts a comment or vote by another identity as a person engaging, not its own nor what Azure Repos writes', async () => {
		const { ado, host, open, one } = drafting();
		const pull = await open('factory/1-a');
		await host.comment(pull, '**Nightjar review: approve**\n\nReads well.');
		ado.vote(pull.id, 'ann@contoso.com', 10);
		// a reviewer a policy added, who has not voted
		ado.vote(pull.id, 'bea@contoso.com', 0);
		ado.sayOnPull(pull.id, 'bea@contoso.com', 'Bea joined as a reviewer', { system: true });
		expect((await one(pull)).personEngaged).toBe(false);

		ado.vote(pull.id, 'bea@contoso.com', -5);
		expect((await one(pull)).personEngaged).toBe(true);

		const other = await open('factory/2-b');
		ado.sayOnPull(other.id, 'cal@contoso.com', 'Why this change?');
		expect((await one(other)).personEngaged).toBe(true);
		expect(ado.asked.filter((a) => a.url.includes('connectionData'))).toHaveLength(1);
	});

	it('stops when Azure DevOps cannot list the pull requests', async () => {
		const { ado, host, open } = drafting();
		await open('factory/1-a');
		ado.failNext(/pullrequests\?/, 503);
		await expect(host.nightjarDrafts()).rejects.toThrow(AzureDevOpsFailure);
	});
});

describe('AzureReposCodeHost.postReview', () => {
	const asked = (ado: FakeAzureDevOps, part: RegExp) =>
		ado.asked.filter((a) => part.test(new URL(a.url).pathname));

	it('reads every page of the changed files, and the diff of only the files an issue names', async () => {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		const files = Array.from({ length: 105 }, (_, i) => ({
			path: `src/f${String(i + 1)}.ts`,
			hunks: [{ from: 1, to: 5 }]
		}));
		ado.diff(pull.id, files);
		await host.postReview(pull, {
			verdict: 'changes',
			summary: 'One bug.',
			issues: [{ file: 'src/f105.ts', line: 2, problem: 'Off by one.', fix: 'agent' }]
		});
		const threads = ado.pullThreads(pull.id).filter((t) => t.on !== null);
		expect(threads.map((t) => [t.on, t.status])).toEqual([
			[{ path: 'src/f105.ts', line: 2 }, 'active']
		]);
		expect(asked(ado, /\/changes$/)).toHaveLength(2);
		const diffs = asked(ado, /\/FileDiffs$/);
		const anyCommit: unknown = expect.any(String);
		expect(diffs.map((a) => a.body)).toEqual([
			{
				baseVersionCommit: anyCommit,
				targetVersionCommit: ado.headOf(pull.id),
				fileDiffParams: [{ path: '/src/f105.ts', originalPath: '/src/f105.ts' }]
			}
		]);
	});

	it('reads no diff for a Review with no issue on a line', async () => {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		ado.diff(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 5 }] }]);
		await host.postReview(pull, {
			verdict: 'changes',
			summary: 'Reads well.',
			issues: [{ file: 'src/a.ts', problem: 'The whole file could be shorter.', fix: 'agent' }]
		});
		expect(asked(ado, /\/(changes|FileDiffs)$/)).toEqual([]);
		expect(ado.conversation(pull.id)).toEqual([
			expect.stringContaining('`src/a.ts`: The whole file could be shorter.')
		]);
	});

	it('closes only an open Review thread: not one already resolved, nor a comment of its own in the conversation', async () => {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		ado.diff(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 9 }] }]);
		const on = { path: 'src/a.ts', line: 3 };
		ado.sayOnPull(pull.id, ado.person, withFooter('Fixed already.', 'pull-request'), {
			on,
			status: 'fixed'
		});
		ado.sayOnPull(pull.id, ado.person, withFooter('Still open.', 'pull-request'), {
			on,
			status: 'pending'
		});
		await host.comment(pull, withFooter('A note of its own.', 'pull-request'));
		await host.postReview(pull, { verdict: 'approve', summary: 'Reads well.', issues: [] });
		expect(ado.pullThreads(pull.id).map((t) => t.status)).toEqual([
			'fixed',
			'closed',
			'unknown',
			'unknown'
		]);
	});
});

describe('AzureReposCodeHost.questions', () => {
	const choices = [
		{ letter: 'A', label: 'Accept', consequence: 'Nothing changes.', recommended: true },
		{ letter: 'B', label: 'Write it', consequence: 'The Queue writes it.', recommended: false }
	];
	const issue = {
		file: 'src/a.ts',
		line: 3,
		problem: 'Accept or write?',
		fix: 'person',
		choices
	} as const;

	it("lists the Review threads the signed-in identity started after its last review's own thread, and never one a person started with the same words", async () => {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		ado.diff(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 9 }] }]);
		expect(await host.questions(pull)).toEqual([]);
		await host.postReview(pull, { verdict: 'changes', summary: 'One call.', issues: [issue] });
		ado.join('bea@contoso.com', { contributor: true });
		ado.sayOnPull(pull.id, 'bea@contoso.com', threadText(issue), {
			on: { path: 'src/a.ts', line: 5 },
			status: 'active'
		});
		const [, asked] = ado.pullThreads(pull.id);
		if (asked === undefined) throw new Error('the review started no thread');
		const reply = ado.replyOnPull(pull.id, asked.id, 'bea@contoso.com', 'a.');

		const listed = await host.questions(pull);
		const id = `comment:${String(asked.id)}.1`;
		expect(listed.map((q) => [q.id, q.problem, q.choices])).toEqual([
			[id, 'Accept or write?', choices]
		]);
		// the pull request's page opens the thread its discussion id names
		expect(listed[0]?.url).toBe(`${pull.url}?discussionId=${String(asked.id)}`);
		// a person's answer from the page goes in the same thread, as written
		await host.answer(pull, id, 'B, after all');
		expect(ado.pullThreads(pull.id)[1]?.comments.at(-1)?.content).toBe('B, after all');
		expect(listed[0]?.pick).toMatchObject({
			id: `comment:${String(asked.id)}.${String(reply)}`,
			trusted: true,
			pick: { question: id, letter: 'A', note: '' }
		});
	});

	describe('for an issue with no line on the diff', () => {
		const { line: _line, ...noLine } = { ...issue, file: 'README.md' };
		const review: Review = { verdict: 'changes', summary: 'One call.', issues: [noLine] };

		it('opens a thread with no file worded as a Review thread, which the review text points to, and lists it as a question', async () => {
			const { ado, host, open } = drafting();
			const pull = await open('factory/1-a');
			ado.diff(pull.id, [{ path: 'src/a.ts', hunks: [{ from: 1, to: 9 }] }]);
			await host.postReview(pull, review);
			const [top, thread, ...more] = ado.pullThreads(pull.id);
			expect(more).toEqual([]);
			expect(top?.comments[0]?.content).toContain(
				"`README.md`: Accept or write? (a person's to settle) Answer it in its own thread."
			);
			expect(thread?.on).toBeNull();
			expect(thread?.comments).toEqual([{ author: ado.person, content: threadText(noLine) }]);
			const [asked] = await host.questions(pull);
			expect(asked).toMatchObject({
				id: `comment:${String(thread?.id)}.1`,
				problem: 'Accept or write?',
				choices
			});
		});

		it('reads a trusted reply that starts with a letter as a pick, and answers it in the thread without quoting', async () => {
			const { ado, host, open } = drafting();
			const pull = await open('factory/1-a');
			await host.postReview(pull, review);
			const thread = ado.pullThreads(pull.id)[1];
			if (thread === undefined) throw new Error('the review started no thread');
			ado.join('bea@contoso.com', { contributor: true });
			const comment = ado.replyOnPull(pull.id, thread.id, 'bea@contoso.com', 'B: write it later');
			const id = `comment:${String(thread.id)}.${String(comment)}`;
			const [pick] = await host.feedback(pull);
			expect(pick).toMatchObject({
				id,
				pick: { question: `comment:${String(thread.id)}.1`, letter: 'B', note: 'write it later' }
			});
			await host.reply(pull, id, 'Wrote it in abc1234.');
			expect(ado.repliesIn(pull.id, thread.id)).toEqual([
				'B: write it later',
				withFooter('Wrote it in abc1234.', 'pull-request')
			]);
		});

		it("closes an earlier thread with no file that no person replied in, but never a review's own thread", async () => {
			const { ado, host, open } = drafting();
			const pull = await open('factory/1-a');
			await host.postReview(pull, review);
			await host.postReview(pull, { verdict: 'approve', summary: 'Reads well.', issues: [] });
			expect(ado.pullThreads(pull.id).map((t) => t.status)).toEqual([
				'unknown',
				'closed',
				'unknown'
			]);
		});
	});
});

describe('AzureReposCodeHost.releaseState', () => {
	const MERGE = 'c0ffee'.padEnd(40, '0');
	const OTHER = 'f00d'.padEnd(40, '0');
	// a pull request merged as the commit MERGE on main
	async function merged() {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		ado.complete(pull.id, MERGE);
		return { ado, host, pull };
	}

	it('says there is no release branch while the repo has none', async () => {
		const { ado, host, pull } = await merged();
		ado.pushed('feature/other', 'abc'.padEnd(40, '0'));
		expect(await host.releaseState(pull)).toBe('no release branch');
	});

	it('is in release when the merge commit is on the newest release branch, and not yet while only an older one holds it', async () => {
		const { ado, host, pull } = await merged();
		ado.pushed('release/2026.9', 'a9'.padEnd(40, '0'), [{ sha: MERGE, message: 'The change' }]);
		ado.pushed('release/2026.10', 'a10'.padEnd(40, '0'), [{ sha: OTHER, message: 'Another' }]);
		// 10 is newer than 9, whatever a plain sort says
		expect(await host.releaseState(pull)).toBe('not yet');
		// a commit pushed to the branch moves its head
		ado.pushed('release/2026.10', 'b10'.padEnd(40, '0'), [
			{ sha: OTHER, message: 'Another' },
			{ sha: MERGE, message: 'The change' }
		]);
		expect(await host.releaseState(pull)).toBe('in release');
	});

	describe('asked again', () => {
		const calls = (ado: FakeAzureDevOps, part: RegExp) =>
			ado.asked.filter((a) => part.test(new URL(a.url).pathname)).length;
		const body = 'A line of the change.\n'.repeat(40);

		it('reads no commit list, comparison or whole message while the release branch has not moved', async () => {
			const { ado, host, pull } = await merged();
			ado.pushed('release/2026.10', 'a10'.padEnd(40, '0'), [
				{ sha: OTHER, message: `Another\n\n${body}` }
			]);
			expect(await host.releaseState(pull)).toBe('not yet');
			const before = ado.asked.length;
			expect(await host.releaseState(pull)).toBe('not yet');
			expect(ado.asked.slice(before).map((a) => new URL(a.url).pathname.split('/').at(-1))).toEqual(
				['refs']
			);
		});

		it('reads again when the release branch moves, and when a newer one appears', async () => {
			const { ado, host, pull } = await merged();
			ado.pushed('release/2026.10', 'a10'.padEnd(40, '0'), [{ sha: OTHER, message: 'Another' }]);
			expect(await host.releaseState(pull)).toBe('not yet');
			ado.pushed('release/2026.10', 'b10'.padEnd(40, '0'), [
				{ sha: OTHER, message: 'Another' },
				{ sha: 'beef'.padEnd(40, '0'), message: 'More' }
			]);
			const compared = calls(ado, /\/diffs\/commits$/);
			expect(await host.releaseState(pull)).toBe('not yet');
			expect(calls(ado, /\/diffs\/commits$/)).toBe(compared + 1);
			ado.pushed('release/2026.11', 'a11'.padEnd(40, '0'), [{ sha: MERGE, message: 'The change' }]);
			expect(await host.releaseState(pull)).toBe('in release');
		});

		it('reads a commit whole once, though the branch moved and its list is read again', async () => {
			const { ado, host, pull } = await merged();
			ado.pushed('release/2026.10', 'a10'.padEnd(40, '0'), [
				{ sha: OTHER, message: `Another\n\n${body}` }
			]);
			expect(await host.releaseState(pull)).toBe('not yet');
			ado.pushed('release/2026.10', 'b10'.padEnd(40, '0'), [
				{ sha: OTHER, message: `Another\n\n${body}` },
				{ sha: 'beef'.padEnd(40, '0'), message: 'More' }
			]);
			expect(await host.releaseState(pull)).toBe('not yet');
			expect(calls(ado, new RegExp(`/commits/${OTHER}$`))).toBe(1);
		});
	});

	it('is in release when a commit on the newest release branch says it was cherry-picked from the merge commit', async () => {
		const { ado, host, pull } = await merged();
		ado.pushed('release/2026.10', 'a10'.padEnd(40, '0'), [
			{ sha: OTHER, message: `The change\n\n(cherry picked from commit ${MERGE})` }
		]);
		expect(await host.releaseState(pull)).toBe('in release');
	});

	it('reads the whole message of a cherry-pick whose message Azure Repos cuts short', async () => {
		const { ado, host, pull } = await merged();
		// a long body puts the `-x` line, last in the message, past what the commits list keeps
		const body = 'A line of the change.\n'.repeat(40);
		ado.pushed('release/2026.10', 'a10'.padEnd(40, '0'), [
			{ sha: OTHER, message: `The change\n\n${body}\n(cherry picked from commit ${MERGE})` }
		]);
		expect(await host.releaseState(pull)).toBe('in release');
	});

	it('is not yet for a pull request that has no merge commit', async () => {
		const { ado, host, open } = drafting();
		const pull = await open('factory/1-a');
		ado.pushed('release/2026.10', 'a10'.padEnd(40, '0'), [{ sha: OTHER, message: 'Another' }]);
		expect(await host.releaseState(pull)).toBe('not yet');
	});
});

describe('AzureReposCodeHost.pushProtection', () => {
	it('says unknown, as Nightjar reads no Advanced Security setting', async () => {
		const api = new AzureDevOpsApi('contoso', tokens(), world().request);
		const host: CodeHost = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'work items' },
			noGit
		);
		expect(await host.pushProtection?.()).toBe('unknown');
	});
});

describe('AzureReposCodeHost.commitChecks', () => {
	it('is left out, so a caller reads a commit as one it cannot tell the checks of', () => {
		const api = new AzureDevOpsApi('contoso', tokens(), world().request);
		const host: CodeHost = new AzureReposCodeHost(
			api,
			{ project: 'Fabrikam', repo: 'app', referencesAs: 'work items' },
			noGit
		);
		expect(typeof host.commitChecks).toBe('undefined');
	});
});
