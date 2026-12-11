// The open pull requests on Nightjar's branches, read under each of a Code host's branch prefixes.
import { describe, expect, it } from 'vitest';
import { nightjarPulls, type FailedCheck, type OpenPull } from './code-host.js';

const open = (id: number, branch: string): OpenPull => ({
	pull: { id, url: `https://code.example/pull/${String(id)}` },
	branch,
	body: '',
	commits: [],
	changesRequested: []
});

// a Code host whose open pull requests are `all`, listed newest first, each prefix asked for kept
function host(all: readonly OpenPull[], branchPrefixes?: readonly string[]) {
	const asked: string[] = [];
	return {
		asked,
		branchPrefixes,
		openPulls: (prefix: string) => {
			asked.push(prefix);
			return Promise.resolve(all.filter((p) => p.branch.startsWith(prefix)).reverse());
		}
	};
}

describe('FailedCheck', () => {
	it('gives the whole log beside the log tail, and a Code host may give only the tail', () => {
		const tail: FailedCheck = { check: 'CI / test', job: 'test', step: 'Run', logTail: 'end' };
		const whole: FailedCheck = { ...tail, log: 'start\nend' };
		expect(tail.log).toBeUndefined();
		expect(whole.log?.endsWith(whole.logTail)).toBe(true);
	});
});

describe('nightjarPulls', () => {
	const all = [open(1, 'factory/1-a'), open(2, 'nightjar/2-b'), open(3, 'person/3-c')];

	it('asks under factory/ alone, keeping the Code host’s order, when it names no prefixes', async () => {
		const h = host(all);
		expect((await nightjarPulls(h)).map((p) => p.pull.id)).toEqual([1]);
		expect(h.asked).toEqual(['factory/']);
	});

	it('asks under each prefix it names, oldest first', async () => {
		const h = host([...all, open(4, 'factory/4-d')], ['nightjar/', 'factory/']);
		expect((await nightjarPulls(h)).map((p) => p.pull.id)).toEqual([1, 2, 4]);
		expect(h.asked).toEqual(['nightjar/', 'factory/']);
	});
});
