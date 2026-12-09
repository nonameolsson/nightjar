// ~/.nightjar/repos.json: each repo the person's runs build in (docs/adr/0022), by its name and the root that holds its factory.json and .factory/, so a client such as the Fleet can read each one's run state through readRun. It loads no Adapter.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

// A repo a run built in: its name as its Code host spells it (`organization/project/repo`, `owner/name`), and its root.
export interface RecordedRepo {
	readonly name: string;
	readonly root: string;
}

export const recordPath = (home: string) => join(home, '.nightjar', 'repos.json');

// Where a run fetches a repo it builds in that is not the one it was started in: one folder per part of its name.
export const cloneFolder = (home: string, name: string) =>
	join(home, '.nightjar', 'repos', ...name.split('/'));

const isRepo = (value: unknown): value is RecordedRepo =>
	typeof value === 'object' &&
	value !== null &&
	'name' in value &&
	typeof value.name === 'string' &&
	'root' in value &&
	typeof value.root === 'string';

// The repos recorded under `home`, in the order they were first built in; none when there is no record, or it cannot be read.
export function recordedRepos(home: string): RecordedRepo[] {
	let value: unknown;
	try {
		value = JSON.parse(readFileSync(recordPath(home), 'utf8'));
	} catch {
		return [];
	}
	const repos =
		typeof value === 'object' && value !== null && 'repos' in value ? value.repos : undefined;
	return Array.isArray(repos) ? repos.filter(isRepo).map(({ name, root }) => ({ name, root })) : [];
}

// Adds the repo to the record under `home`, once per root; one already there takes the name given now.
export function recordRepo(home: string, repo: RecordedRepo): void {
	const all = recordedRepos(home);
	const at = all.findIndex((r) => r.root === repo.root);
	if (at >= 0 && all[at]?.name === repo.name) return;
	const next = at >= 0 ? all.map((r, i) => (i === at ? repo : r)) : [...all, repo];
	const path = recordPath(home);
	mkdirSync(dirname(path), { recursive: true });
	const temp = `${path}.${String(process.pid)}.tmp`;
	writeFileSync(temp, `${JSON.stringify({ repos: next }, null, '\t')}\n`);
	renameSync(temp, path);
}
