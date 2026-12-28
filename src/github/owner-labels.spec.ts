// What init and doctor read of an owner's repos for the Signal labels, over a fake GitHub.
import { describe, expect, it } from 'vitest';
import { DEFAULT_SIGNAL_NAMES } from '../signals.js';
import { FakeGitHub } from './fake-github.js';
import { auditSignalLabels, committedFile, reposOfOwner } from './owner-labels.js';

const NAMES = Object.values(DEFAULT_SIGNAL_NAMES);

describe('committedFile', () => {
	it('reads the text committed as a path, and gives null where there is none', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.commitFile('factory.json', '{"a":1}');
		expect(await committedFile(github.gh, 'o/r', 'factory.json')).toBe('{"a":1}');
		expect(await committedFile(github.gh, 'o/r', 'missing.json')).toBeNull();
	});
});

describe('reposOfOwner', () => {
	it('lists the repos of a user, leaving out an archived one', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.other('o/old').archive();
		github.other('o/new');
		expect(await reposOfOwner(github.gh, 'o', 'ann')).toEqual(['o/r', 'o/new']);
	});

	// a listing of the owner's public repos alone would leave out the private one
	it("lists an organization's private repos too", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.ownedByOrganization();
		github.other('o/secret').makePrivate();
		expect(await reposOfOwner(github.gh, 'o', 'ann')).toEqual(['o/r', 'o/secret']);
	});

	it("lists the signed-in person's own private repos too", async () => {
		const github = new FakeGitHub('ann/r', 'ann');
		github.other('ann/secret').makePrivate();
		expect(await reposOfOwner(github.gh, 'ann', 'ann')).toEqual(['ann/r', 'ann/secret']);
	});

	it("lists another user's public repos alone, as GitHub shows no more", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.other('o/secret').makePrivate();
		expect(await reposOfOwner(github.gh, 'o', 'ann')).toEqual(['o/r']);
	});

	it('lists the repos a Nightjar App is installed on, private ones too', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.other('o/secret').makePrivate();
		github.other('o/old').archive();
		github.other('p/x');
		const asApp: typeof github.gh = (args) => github.gh(args, { GH_TOKEN: 'ghs_1' });
		expect(await reposOfOwner(asApp, 'o', null)).toEqual(['o/r', 'o/secret']);
	});
});

describe('auditSignalLabels', () => {
	it('names the labels each repo with a factory.json lacks, and reads only', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.commitFile('factory.json', '{}');
		for (const name of NAMES) github.addRepoLabel(name);
		const other = github.other('o/other');
		other.commitFile('factory.json', '{}');
		other.addRepoLabel('FACTORY-GO');
		github.other('o/bare');
		const audit = await auditSignalLabels(
			github.gh,
			'o',
			'ann',
			DEFAULT_SIGNAL_NAMES,
			'factory.json'
		);
		expect(audit.checked).toEqual(['o/r', 'o/other']);
		expect(audit.gaps).toEqual([{ repo: 'o/other', missing: NAMES.slice(1) }]);
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});
});
