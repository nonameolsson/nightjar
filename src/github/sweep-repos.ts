// What `nightjar sweep` checks on GitHub of each repo a Sweep lists before it makes anything (docs/adr/0026): the repo is one of the owner's, it has a committed factory.json, and it has the Signal labels.
import { z } from 'zod';
import { inProject } from '../repo-line.js';
import type { SignalNames } from '../signals.js';
import { GitHubApi, type GhRunner } from './api.js';
import { committedFile, labelsLacking } from './owner-labels.js';

const RepoSchema = z.looseObject({ archived: z.boolean().optional() });

// One line for each listed repo that cannot have its Feature yet, naming the repo and why; empty when every one can. `home` is the Home repo, `owner/name`, and `configFile` the file a repo opts in by committing.
export async function sweepRepoFaults(
	gh: GhRunner,
	home: string,
	names: SignalNames,
	configFile: string,
	repos: readonly string[]
): Promise<string[]> {
	const owner = home.split('/')[0] ?? home;
	const faults: string[] = [];
	for (const listed of repos) {
		const full = inProject(listed, home);
		if (full === null) {
			faults.push(`${listed}: not a repo of ${owner}, the owner this run builds in`);
			continue;
		}
		const found = await new GitHubApi(full, gh).find(
			`read the repo ${full}`,
			[`repos/${full}`],
			RepoSchema
		);
		if (found === null) {
			faults.push(`${full}: no such repo of ${owner} that gh's login can see`);
			continue;
		}
		if (found.archived === true) {
			faults.push(`${full}: archived, so no issue can be opened in it`);
			continue;
		}
		if ((await committedFile(gh, full, configFile)) === null) {
			faults.push(
				`${full}: no ${configFile} committed on its default branch, so no run builds there; commit one`
			);
			continue;
		}
		const missing = await labelsLacking(gh, full, names);
		if (missing.length > 0) {
			faults.push(
				`${full}: lacks the Signal ${missing.length === 1 ? 'label' : 'labels'} ${missing.join(', ')}; run \`nightjar init\` in it`
			);
		}
	}
	return faults;
}
