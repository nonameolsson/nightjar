// A label that exists is never touched, so a team's own colours and descriptions stay.
import { firstLine } from '../git.js';
import { SIGNALS, type SignalNames } from '../signals.js';
import { GitHubApi, GitHubFailure, type GhRunner } from './api.js';

const MEANING = {
	go: 'Nightjar: build this Feature',
	ready: 'Nightjar: this Ticket is ready to be built',
	working: 'Nightjar: working on it now',
	needsInfo: 'Nightjar: needs an answer to go on',
	human: 'Nightjar: a person has to take it from here',
	explore: 'Nightjar: investigate this issue and write up its cause'
} as const;

const MARK_MEANING = 'Nightjar: built by Nightjar';

// What was done for each label name, one line each.
// The Nightjar mark's label is made beside them, when a mark name is given.
export async function createSignalLabels(
	gh: GhRunner,
	repo: string,
	names: SignalNames,
	mark?: string
): Promise<string[]> {
	const api = new GitHubApi(repo, gh);
	const said: string[] = [];
	const seen = new Set<string>();
	const wanted: [string, string][] = SIGNALS.map((s) => [names[s], MEANING[s]]);
	if (mark !== undefined) wanted.push([mark, MARK_MEANING]);
	for (const [name, description] of wanted) {
		if (seen.has(name)) continue;
		seen.add(name);
		const made = await api.raw([
			'-X',
			'POST',
			`repos/${repo}/labels`,
			'-f',
			`name=${name}`,
			'-f',
			`description=${description}`
		]);
		if (made.ok) {
			said.push(`created the label ${name}`);
			continue;
		}
		// a refusal is only "exists already" when the label can be read back
		const there = await api.raw([`repos/${repo}/labels/${encodeURIComponent(name)}`]);
		if (!there.ok) {
			throw new GitHubFailure(
				`gh could not create the label ${name}: ${firstLine(made.err) || firstLine(made.out)}`
			);
		}
		said.push(`the label ${name} exists already`);
	}
	return said;
}
