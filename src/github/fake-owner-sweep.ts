// One Sweep of an owner on the fake GitHub, for the specs of the Fleet's grid and `npm run ui:dev -- github-sweep`: a Feature in each of six repos of the owner, each in the state a row of the grid can show.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { featureMarker } from '../build.js';
import { fileLogbook } from '../logbook.js';
import type { RecordedRepo } from '../repo-record.js';
import { repoLine } from '../repo-line.js';
import { GitHubCodeHost } from './code-host.js';
import { setChecks } from './fake-drafts.js';
import { failed } from './fake-gh.js';
import { FakeGitHub } from './fake-github.js';

const noGit = () => Promise.resolve(failed('no git here'));

// The branch every Feature of the Sweep builds on, and the commit it was pushed at.
const BRANCH = 'factory/1-rename-the-header';
const PUSHED = 'c0ffee'.repeat(6) + 'beef';

// A Feature of the Sweep, which lives in `fake` and names `repo` in its `**Repo:**` line; gives its number.
const feature = (fake: FakeGitHub, repo: string, title: string) =>
	fake.issue({
		title,
		body: `${repoLine(repo)}\n\nRename it.`,
		state: 'open',
		labels: [],
		assignees: []
	});

export interface OwnerSweep {
	// the Sweep, an issue of the Home repo
	readonly sweep: number;
	// the repos with a Logbook of their own, each at the folder `rootOf` named
	readonly repos: readonly RecordedRepo[];
}

// Makes the Sweep, `Rename the header`, over `github`'s Home repo (`owner/app`) and five repos beside it:
//   app   a Feature with no draft yet
//   api   a draft whose Pull check is red
//   web   merged, its change in release by the merge commit: the newest release/ branch was cut after it
//   lib   merged, its change in release by a `git cherry-pick -x` line
//   svc   merged, not yet in release: release/1.0 was cut before it, and nothing was picked
//   shop  merged, and the repo has no release/ branch
// `rootOf` names the folder of a repo, where its Logbook of the pull request its Feature opened is written, stamped `at`.
export async function ownerSweep(
	github: FakeGitHub,
	rootOf: (repo: string) => string,
	at: Date
): Promise<OwnerSweep> {
	const owner = github.repo.split('/')[0] ?? '';
	const full = (name: string) => `${owner}/${name}`;
	const beside = {
		api: github.other(full('api')),
		web: github.other(full('web')),
		lib: github.other(full('lib')),
		svc: github.other(full('svc')),
		shop: github.other(full('shop'))
	};
	const sweep = github.issue({
		title: 'Rename the header',
		body: '**Repos:** app, api, web, lib, svc, shop\n\nRename it.',
		state: 'open',
		labels: [],
		assignees: []
	});
	github.addSubIssue(sweep, feature(github, github.repo, 'Rename the header: app'));
	for (const [name, fake] of Object.entries(beside)) {
		github.addSubIssue(sweep, feature(fake, full(name), `Rename the header: ${name}`), fake);
	}

	const repos: RecordedRepo[] = [];
	// the draft the Feature of `name` opened, its branch pushed
	const drafted = (name: keyof typeof beside) => {
		const fake = beside[name];
		fake.pushed(BRANCH, PUSHED);
		return new GitHubCodeHost(full(name), fake.gh, noGit).createDraft({
			title: `Rename the header: ${name}`,
			head: BRANCH,
			base: 'main',
			body: `Nightjar built ${full(name)}#1.\n\n${featureMarker(`${full(name)}#1`)}`
		});
	};
	// the Feature's Logbook, as the run that built it left it: the pull request it opened
	const logged = (name: keyof typeof beside, url: string) => {
		const root = rootOf(full(name));
		mkdirSync(join(root, '.factory'), { recursive: true });
		fileLogbook(root).write({
			at: at.toISOString(),
			feature: `${full(name)}#1`,
			kind: 'pullOpened',
			url,
			created: true
		});
		repos.push({ name: full(name), root });
	};

	const red = await drafted('api');
	setChecks(beside.api, red, {
		pending: false,
		failed: [{ check: 'CI / test', job: 'test', step: 'run', logTail: 'expected 200, got 500' }]
	});
	logged('api', red.url);

	const web = await drafted('web');
	beside.web.merge(web.id);
	beside.web.cutBranch('release/1.0');
	logged('web', web.url);

	beside.lib.cutBranch('release/1.0');
	const lib = await drafted('lib');
	beside.lib.merge(lib.id);
	beside.lib.cherryPick('release/1.0', lib.id, true);
	logged('lib', lib.url);

	beside.svc.cutBranch('release/1.0');
	const svc = await drafted('svc');
	beside.svc.merge(svc.id);
	logged('svc', svc.url);

	const shop = await drafted('shop');
	beside.shop.merge(shop.id);
	logged('shop', shop.url);

	return { sweep, repos };
}
