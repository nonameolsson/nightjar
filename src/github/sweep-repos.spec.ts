// What `nightjar sweep` checks of each repo a Sweep lists on GitHub, over a fake GitHub.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SIGNAL_NAMES } from '../signals.js';
import { FakeGitHub } from './fake-github.js';
import { sweepRepoFaults } from './sweep-repos.js';

const NAMES = Object.values(DEFAULT_SIGNAL_NAMES);

// o/r beside o/ready, which has opted in: a committed factory.json and every Signal label, one of them in another case
function owner() {
	const github = new FakeGitHub('o/r', 'ann');
	const ready = github.other('o/ready');
	ready.commitFile('factory.json', '{}');
	for (const name of NAMES) ready.addRepoLabel(name === 'factory-go' ? 'Factory-Go' : name);
	return github;
}

const faults = (github: FakeGitHub, repos: readonly string[]) =>
	sweepRepoFaults(github.gh, 'o/r', DEFAULT_SIGNAL_NAMES, 'factory.json', repos);

describe('sweepRepoFaults', () => {
	it('finds none for a repo of the owner with a committed factory.json and every Signal label, named alone or in full, and reads only', async () => {
		const github = owner();
		expect(await faults(github, ['ready', 'o/ready'])).toEqual([]);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});

	it('names each repo that cannot have its Feature, in the order listed, and why', async () => {
		const github = owner();
		github.other('o/old').archive();
		github.other('o/bare');
		const few = github.other('o/few');
		few.commitFile('factory.json', '{}');
		few.addRepoLabel('factory-go');
		expect(await faults(github, ['p/app', 'ghost', 'old', 'bare', 'few', 'ready'])).toEqual([
			'p/app: not a repo of o, the owner this run builds in',
			"o/ghost: no such repo of o that gh's login can see",
			'o/old: archived, so no issue can be opened in it',
			'o/bare: no factory.json committed on its default branch, so no run builds there; commit one',
			`o/few: lacks the Signal labels ${NAMES.slice(1).join(', ')}; run \`nightjar init\` in it`
		]);
	});
});
