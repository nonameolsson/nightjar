import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { GitHubApi, GitHubFailure } from './api.js';
import { fakeGh, failed, ok, on } from './fake-gh.js';
import {
	keyOf,
	MANY,
	manyQuery,
	PULL,
	PULL_FIELDS,
	PullNodeSchema,
	readIssues,
	TALK_FIELDS,
	TalkSchema
} from './many.js';

const NumberSchema = z.looseObject({ number: z.int() });

describe('manyQuery', () => {
	it('names each repo once and each issue once under it, with owner and name quoted', () => {
		const query = manyQuery(
			[
				{ repo: 'o/r', n: '1' },
				{ repo: 'o/other', n: '2' },
				{ repo: 'O/R', n: '3' },
				{ repo: 'o/r', n: '1' }
			],
			'number'
		);
		expect(query).toBe(
			'query { r0: repository(owner: "o", name: "r") { i1: issue(number: 1) { ...F } i3: issue(number: 3) { ...F } } r1: repository(owner: "o", name: "other") { i2: issue(number: 2) { ...F } } } fragment F on Issue { number }'
		);
	});
});

describe('PULL_FIELDS', () => {
	it.each(['commits', 'reviews', 'comments'])(
		'asks how many %s there are beside the first hundred, so a longer list is read whole',
		(list) => {
			expect(PULL_FIELDS).toContain(`${list}(first: 100) { totalCount nodes`);
		}
	);
});

describe('TALK_FIELDS', () => {
	it.each(['comments', 'blockedBy'])(
		'asks how many %s there are beside the first hundred, so a longer list is read whole',
		(list) => {
			expect(TALK_FIELDS).toContain(`${list}(first: 100) { totalCount nodes`);
		}
	);

	it('refuses an answer that does not say how many there are, so a cut list never passes for all', () => {
		const comments = { nodes: [] };
		const blockedBy = { totalCount: 0, nodes: [] };
		expect(TalkSchema.safeParse({ comments, blockedBy }).success).toBe(false);
		expect(
			TalkSchema.safeParse({ comments: { ...comments, totalCount: 0 }, blockedBy }).success
		).toBe(true);
	});
});

describe('readIssues', () => {
	const api = (gh: ReturnType<typeof fakeGh>['gh']) => new GitHubApi('o/r', gh);

	it('leaves out an issue GitHub answers null for, though gh fails, and reads the rest', async () => {
		const answer = { data: { r0: { i1: { number: 1 }, i2: null } }, errors: [{ message: 'x' }] };
		const { gh } = fakeGh(
			on('POST', 'graphql', {
				ok: false,
				out: JSON.stringify(answer),
				err: 'gh: Could not resolve to an Issue with the number of 2.',
				missing: false
			})
		);
		const found = await readIssues(
			api(gh),
			'read',
			[
				{ repo: 'o/r', n: '1' },
				{ repo: 'o/r', n: '2' }
			],
			'number',
			NumberSchema
		);
		expect([...found.keys()]).toEqual([keyOf({ repo: 'o/r', n: '1' })]);
	});

	it(`asks for ${String(MANY)} issues to a query`, async () => {
		const { gh, calls } = fakeGh(on('POST', 'graphql', ok({ data: { r0: {} } })));
		const issues = Array.from({ length: MANY + 1 }, (_, i) => ({ repo: 'o/r', n: String(i + 1) }));
		await readIssues(api(gh), 'read', issues, 'number', NumberSchema);
		expect(calls).toHaveLength(2);
	});

	it('asks for the id of each commit of a pull request, and reads it', async () => {
		const node = {
			number: 1,
			commits: { totalCount: 1, nodes: [{ commit: { oid: 'c1', message: 'Build it' } }] },
			reviews: { totalCount: 0, nodes: [] },
			comments: { totalCount: 0, nodes: [] },
			head: { nodes: [{ commit: { oid: 'c1', statusCheckRollup: null } }] }
		};
		const { gh, calls } = fakeGh(on('POST', 'graphql', ok({ data: { r0: { p1: node } } })));
		const at = { repo: 'o/r', n: '1' };
		const found = await readIssues(api(gh), 'read', [at], PULL_FIELDS, PullNodeSchema, PULL);
		expect(JSON.stringify(calls)).toContain('nodes { commit { oid message');
		expect(found.get(keyOf(at))?.commits.nodes[0]?.commit.oid).toBe('c1');
	});

	it('asks nothing for no issue', async () => {
		const { gh, calls } = fakeGh();
		expect((await readIssues(api(gh), 'read', [], 'number', NumberSchema)).size).toBe(0);
		expect(calls).toHaveLength(0);
	});

	it('fails, with what gh said, when GitHub gives no data', async () => {
		const { gh } = fakeGh(on('POST', 'graphql', failed('gh: Bad credentials (HTTP 401)')));
		const read = readIssues(
			api(gh),
			'read the issues',
			[{ repo: 'o/r', n: '1' }],
			'number',
			NumberSchema
		);
		await expect(read).rejects.toThrow(GitHubFailure);
		await expect(read).rejects.toThrow(
			'gh could not read the issues: gh: Bad credentials (HTTP 401)'
		);
	});
});
