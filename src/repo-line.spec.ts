import { Worker } from 'node:worker_threads';
import { afterEach, describe, expect, it } from 'vitest';
import {
	awayRepo,
	inProject,
	isTicketUnder,
	manyRepos,
	namesRepo,
	oneRepo,
	otherRepo,
	repoLine,
	repoOf,
	reposOf,
	skipWhy,
	withoutReposLine,
	type RepoReach
} from './repo-line.js';

// a long run of spaces and tabs, as a pasted line may end in
const RUN = ' \t'.repeat(50_000);

// A pattern in which two parts can take the same spaces tries every split of such a run, quadratic in its length: the pattern before took 24 seconds over it. Each read runs in a worker, so a pattern that is not linear outlasts the runner's time for the spec and fails it, with no clock read here; the worker is ended after each spec.
const LINEAR_MS = 5_000;
const workers: Worker[] = [];
afterEach(async () => {
	await Promise.all(workers.splice(0).map((w) => w.terminate()));
});
function inWorker(read: 'repoOf' | 'reposOf', line: string): Promise<unknown> {
	const worker = new Worker(
		`import { workerData, parentPort } from 'node:worker_threads';
		const m = await import(workerData.url);
		parentPort.postMessage(m[workerData.read](workerData.line));`,
		{ eval: true, workerData: { url: new URL('./repo-line.ts', import.meta.url).href, read, line } }
	);
	workers.push(worker);
	return new Promise((resolve, reject) => {
		worker.once('message', resolve);
		worker.once('error', reject);
	});
}

describe('the **Repo:** line', () => {
	it('reads back the repo it writes', () => {
		expect(repoOf(`A Feature.\n\n${repoLine('contoso/Fabrikam/app')}\n`)).toEqual({
			repo: 'contoso/Fabrikam/app'
		});
	});

	it('takes the line in any case, with or without the bold or backticks', () => {
		for (const line of ['**Repo:** o/app', 'repo: o/app', '**REPO:**   o/app  ', 'Repo: `o/app`']) {
			expect(repoOf(line), line).toEqual({ repo: 'o/app' });
		}
	});

	it('is null when the body has no such line, and never reads the Sweep’s **Repos:** line', () => {
		expect(repoOf('A Feature for no repo.\n\nA report on the repo: none.')).toBeNull();
		expect(repoOf('**Repos:** o/a, o/b')).toBeNull();
	});

	it(
		'reads a line with a long run of spaces or tabs in linear time',
		{ timeout: LINEAR_MS },
		async () => {
			const lines: [string, unknown][] = [
				[
					`**Repo:** o/app${RUN}x`,
					{ fault: `its \`**Repo:**\` line names \`o/app${RUN}x\`, which is no repo name` }
				],
				[`**Repo:** o/app${RUN}\n\nMore.`, { repo: 'o/app' }],
				[`**Repo:**${RUN}o/app`, { repo: 'o/app' }],
				[`**Repo:**${RUN}`, { fault: 'its `**Repo:**` line names no repo' }]
			];
			for (const [line, read] of lines) {
				expect(await inWorker('repoOf', line), JSON.stringify(line.slice(0, 20))).toEqual(read);
			}
		}
	);

	it('is a fault when the line names no repo or something that is no repo name', () => {
		expect(repoOf('**Repo:**')).toEqual({ fault: 'its `**Repo:**` line names no repo' });
		for (const bad of ['a b', 'a/b/c/d', 'a//b', '/a', 'a/']) {
			expect(repoOf(`**Repo:** ${bad}`), bad).toHaveProperty('fault');
		}
	});
});

describe('whether a child is a Ticket of its parent', () => {
	it('is one with no children, and under a Sweep one with no **Repo:** line', () => {
		const child = (children: number, body = '') => ({ children, body });
		expect(isTicketUnder(child(0), 'A Feature.')).toBe(true);
		expect(isTicketUnder(child(2), 'A Feature.')).toBe(false);
		// outside a Sweep the line makes no Feature of a Ticket
		expect(isTicketUnder(child(0, repoLine('o/a')), 'A Feature.')).toBe(true);
		expect(isTicketUnder(child(0, repoLine('o/a')), '**Repos:** o/a')).toBe(false);
		expect(isTicketUnder(child(0), '**Repos:** o/a')).toBe(true);
	});
});

describe('the **Repos:** line of a Sweep', () => {
	it('lists the repos, separated by commas or spaces, each once, in the order written', () => {
		const body = 'The spec.\n\n**Repos:** o/a, `o/b`  O/A\tc,\nnot-a-repo-line';
		expect(reposOf(body)).toEqual({ repos: ['o/a', 'o/b', 'c'] });
	});

	it('takes the line in any case, with or without the bold', () => {
		for (const line of ['**Repos:** a, b', 'repos: a, b', '**REPOS:**  a,b  ']) {
			expect(reposOf(line), line).toEqual({ repos: ['a', 'b'] });
		}
	});

	it('is null when the body has no such line, and never reads the **Repo:** line', () => {
		expect(reposOf('A Feature.\n\n**Repo:** o/a')).toBeNull();
		expect(reposOf('A report on the repos: none, as prose.')).toBeNull();
	});

	it('is a fault when the line names no repo, or one that is no repo name', () => {
		expect(reposOf('**Repos:**')).toEqual({ fault: 'its `**Repos:**` line names no repo' });
		expect(reposOf('**Repos:** a, a/b/c/d')).toEqual({
			fault: 'its `**Repos:**` line names `a/b/c/d`, which is no repo name'
		});
	});

	it(
		'reads a line with a long run of spaces or tabs in linear time',
		{ timeout: LINEAR_MS },
		async () => {
			const lines = [
				`**Repos:** a${RUN}b`,
				`**Repos:** a, b${RUN}\n\nMore.`,
				`**Repos:**${RUN}a, b`
			];
			for (const line of lines) {
				expect(await inWorker('reposOf', line), JSON.stringify(line.slice(0, 20))).toEqual({
					repos: ['a', 'b']
				});
			}
		}
	);

	it('is left out of the spec a Feature carries', () => {
		expect(withoutReposLine('The spec.\n\n**Repos:** a, b\n\nMore.')).toBe('The spec.\n\nMore.');
		expect(withoutReposLine('**Repos:** a\nThe spec.')).toBe('The spec.');
		expect(withoutReposLine('No line.')).toBe('No line.');
	});
});

describe('which repo a name is', () => {
	it('is the whole name or its last parts, whatever the case', () => {
		expect(namesRepo('contoso/Fabrikam/app', 'contoso/fabrikam/App')).toBe(true);
		expect(namesRepo('fabrikam/app', 'contoso/fabrikam/app')).toBe(true);
		expect(namesRepo('app', 'contoso/fabrikam/app')).toBe(true);
		expect(namesRepo('o/app', 'o/app')).toBe(true);
	});

	it('is not another repo, nor a name that ends part-way through a part', () => {
		expect(namesRepo('other', 'contoso/fabrikam/app')).toBe(false);
		expect(namesRepo('pp', 'contoso/fabrikam/app')).toBe(false);
		expect(namesRepo('o/other', 'o/app')).toBe(false);
		expect(namesRepo('x/contoso/fabrikam/app', 'contoso/fabrikam/app')).toBe(false);
	});
});

describe('which repo of the project a name is', () => {
	const own = 'contoso/Fabrikam/app';

	it('is the repo of that name beside the Home repo, named whole or by its last parts', () => {
		expect(inProject('other', own)).toBe('contoso/Fabrikam/other');
		expect(inProject('fabrikam/other', own)).toBe('contoso/Fabrikam/other');
		expect(inProject('CONTOSO/Fabrikam/other', own)).toBe('contoso/Fabrikam/other');
	});

	it('is none for a repo of another project or organization', () => {
		expect(inProject('Tailspin/other', own)).toBeNull();
		expect(inProject('adatum/Fabrikam/other', own)).toBeNull();
		expect(inProject('x/contoso/Fabrikam/other', own)).toBeNull();
	});
});

describe('when a run in one repo skips a Feature', () => {
	const reach = oneRepo('o/app');

	it('does not for a body with no line, a line naming the run’s repo, or a line naming no repo', () => {
		expect(skipWhy('No line.', reach)).toBeNull();
		expect(skipWhy('**Repo:** o/app', reach)).toBeNull();
		// the build hands this one back with the fault
		expect(skipWhy('**Repo:**', reach)).toBeNull();
	});

	it('does for a line naming another repo, with a reason that names both', () => {
		expect(skipWhy('**Repo:** o/other', reach)).toBe(
			'its `**Repo:**` line names `o/other`, and this run builds in `o/app`'
		);
	});

	it('never skips when the run does not know its repo’s name', () => {
		expect(skipWhy('**Repo:** o/other', null)).toBeNull();
	});

	it('never builds in more than one repo', () => {
		expect(manyRepos(reach, ['**Repo:** o/other'])).toBe(false);
	});
});

describe('when a run that reaches its project’s repos skips a Feature', () => {
	const reach: RepoReach = { own: 'contoso/Fabrikam/app', others: true };

	it('keeps a Feature that names another repo of the project, and knows which', () => {
		expect(skipWhy('**Repo:** other', reach)).toBeNull();
		expect(otherRepo('**Repo:** Fabrikam/other', reach)).toBe('contoso/Fabrikam/other');
		expect(otherRepo('**Repo:** app', reach)).toBeNull();
	});

	it('skips one that names a repo of another project, saying which project it builds in', () => {
		expect(skipWhy('**Repo:** Tailspin/other', reach)).toBe(
			'its `**Repo:**` line names `Tailspin/other`, which is not a repo of `contoso/Fabrikam`, the project this run builds in'
		);
	});

	it('builds in more than one repo only while a Feature it holds names another repo of the project', () => {
		expect(manyRepos(reach, [])).toBe(false);
		expect(manyRepos(reach, ['No line.', '**Repo:** app'])).toBe(false);
		expect(manyRepos(reach, ['**Repo:** Tailspin/other'])).toBe(false);
		expect(manyRepos(reach, ['No line.', '**Repo:** other'])).toBe(true);
		expect(manyRepos(reach, ['**Repo:** Fabrikam/other'])).toBe(true);
	});

	it('skips a Feature with no line only where it builds in more than one repo', () => {
		expect(skipWhy('No line.', reach, false)).toBeNull();
		expect(skipWhy('No line.', reach, true)).toBe(
			'it has no `**Repo:**` line, and this run builds in more than one repo, so it does not guess which'
		);
	});
});

describe('the repo other than the Home repo a Feature builds in', () => {
	const owner: RepoReach = { own: 'o/r', others: true, owner: true };
	const project: RepoReach = { own: 'contoso/Fabrikam/app', others: true };

	it('is the one its line names, wherever the Feature lives', () => {
		expect(awayRepo('**Repo:** other', null, owner)).toBe('o/other');
		expect(awayRepo('**Repo:** other', 'o/lives-here', owner)).toBe('o/other');
		expect(awayRepo('**Repo:** other', null, project)).toBe('contoso/Fabrikam/other');
	});

	it('is the one it lives in when it has no line and the run reaches the owner’s repos', () => {
		expect(awayRepo('No line.', 'o/lives-here', owner)).toBe('o/lives-here');
		expect(awayRepo('No line.', 'o/lives-here', project)).toBeNull();
	});

	it('is none for a Feature that builds in the Home repo', () => {
		expect(awayRepo('No line.', null, owner)).toBeNull();
		expect(awayRepo('No line.', 'O/R', owner)).toBeNull();
		expect(awayRepo('**Repo:** o/r', 'o/lives-here', owner)).toBeNull();
	});

	it('is none for a repo the run does not reach, and for a line that names no repo', () => {
		expect(awayRepo('**Repo:** o/other', null, oneRepo('o/r'))).toBeNull();
		expect(awayRepo('No line.', 'p/elsewhere', owner)).toBeNull();
		expect(awayRepo('**Repo:**', 'o/lives-here', owner)).toBeNull();
	});
});

// GitHub with tracker.reach "owner" (docs/adr/0026)
describe('when a run that reaches its owner’s repos skips a Feature', () => {
	const reach: RepoReach = { own: 'o/r', others: true, owner: true };

	it('keeps a Feature with no line however many repos it builds in, as it builds where it lives', () => {
		expect(skipWhy('No line.', reach, true)).toBeNull();
	});

	it('keeps one that names another repo of the owner, and knows which', () => {
		expect(skipWhy('**Repo:** other', reach, true)).toBeNull();
		expect(otherRepo('**Repo:** other', reach)).toBe('o/other');
	});

	it('skips one that names a repo of another owner, naming both', () => {
		expect(skipWhy('**Repo:** p/elsewhere', reach, true)).toBe(
			'its `**Repo:**` line names `p/elsewhere`, which is not a repo of `o`, the owner this run builds in'
		);
	});
});
