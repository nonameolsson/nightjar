import { describe, expect, it } from 'vitest';
import { fromAny } from '@total-typescript/shoehorn';
import { FOOTER } from '../fakes/footer.js';
import { moveGos, ticketGosOf } from '../go-move.js';
import { notBuildingOf } from '../not-building.js';
import { DEFAULT_SIGNAL_NAMES, type SignalNames } from '../signals.js';
import { STATUS_MARKER, type MirroredStanding } from '../tracker.js';
import { GitHubFailure, type GhRunner } from './api.js';
import { failed, fakeGh, ok, on } from './fake-gh.js';
import { FakeGitHub } from './fake-github.js';
import { sourceMarker } from '../template.js';
import { GitHubTracker } from './tracker.js';

const rawIssue = (number: number, over: Record<string, unknown> = {}) => ({
	number,
	title: `Issue ${String(number)}`,
	body: 'the body',
	state: 'open',
	labels: [{ name: 'ready-for-agent' }],
	assignees: [{ login: 'ann' }],
	user: { login: 'ann' },
	...over
});

const rawComment = (login: string, body: string, association = 'NONE') => ({
	body,
	user: { login },
	created_at: '2026-10-30T09:00:00Z',
	author_association: association
});

const tracker = (
	gh: ReturnType<typeof fakeGh>['gh'],
	names: SignalNames = DEFAULT_SIGNAL_NAMES,
	trusted?: readonly string[]
) => new GitHubTracker('o/r', gh, names, trusted);

const MINE: SignalNames = {
	go: 'ship-it',
	ready: 'queued',
	working: 'bot-busy',
	needsInfo: 'bot-asks',
	human: 'over-to-you',
	explore: 'dig-in'
};

describe('GitHubTracker', () => {
	it('names the signed-in person', async () => {
		const { gh } = fakeGh(on('GET', 'user', ok({ login: 'ann' })));
		expect(await tracker(gh).me()).toBe('ann');
	});

	it("gives the signed-in login and GitHub's numeric user id, as a string, as its account", async () => {
		const { gh } = fakeGh(on('GET', 'user', ok({ login: 'ann', id: 583231 })));
		expect(await tracker(gh).account()).toEqual({ name: 'ann', id: '583231' });
	});

	it("gives the account of the fake GitHub's signed-in user, whose name is the one `me` gives", async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const t = tracker(github.gh);
		expect(await t.account()).toEqual({ name: 'ann', id: String(github.personId) });
		expect((await t.account()).name).toBe(await t.me());
	});

	it('reads the account as a fault when GitHub answers no id, so the run records none', async () => {
		const { gh } = fakeGh(on('GET', 'user', ok({ login: 'ann' })));
		await expect(tracker(gh).account()).rejects.toThrow(GitHubFailure);
	});

	it('lists the open Features assigned to a person with the Go, oldest first, and no pull request', async () => {
		const { gh, calls } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues',
				ok([
					rawIssue(1, { sub_issues_summary: { total: 2 } }),
					rawIssue(2, { sub_issues_summary: { total: 0 } }),
					rawIssue(3, { sub_issues_summary: { total: 1 }, pull_request: {} }),
					// a Ticket of a Feature, and an issue whose sub-issues GitHub does not count
					rawIssue(4, {
						sub_issues_summary: { total: 0 },
						parent_issue_url: 'https://api.github.com/repos/o/r/issues/1'
					}),
					rawIssue(5)
				])
			)
		);
		const features = await tracker(gh).assignedFeatures('ann');
		expect(features).toEqual([
			{ id: '1', title: 'Issue 1', body: 'the body' },
			{ id: '2', title: 'Issue 2', body: 'the body', lone: true }
		]);
		expect(Object.fromEntries(calls[0]?.query ?? [])).toMatchObject({
			assignee: 'ann',
			labels: DEFAULT_SIGNAL_NAMES.go,
			state: 'open',
			sort: 'created',
			direction: 'asc'
		});
	});

	it("lists a person's Shelf from their open issues, newest update first, with no pull request, Ticket or Signal", async () => {
		const updated = (n: number) => `2026-11-0${String(n)}T00:00:00Z`;
		const { gh, calls } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues',
				ok([
					rawIssue(1, { labels: [], sub_issues_summary: { total: 2 }, updated_at: updated(9) }),
					rawIssue(2, {
						labels: [{ name: 'bug' }],
						sub_issues_summary: { total: 0 },
						updated_at: updated(8)
					}),
					rawIssue(3, { labels: [], pull_request: {}, updated_at: updated(7) }),
					rawIssue(4, {
						labels: [],
						sub_issues_summary: { total: 0 },
						parent_issue_url: 'https://api.github.com/repos/o/r/issues/1',
						updated_at: updated(6)
					}),
					rawIssue(5, { labels: [{ name: 'over-to-you' }], updated_at: updated(5) }),
					rawIssue(6, { labels: [], updated_at: updated(4) })
				])
			)
		);
		expect(await tracker(gh, MINE).shelf('ann', 50)).toEqual({
			features: [
				{ id: '1', title: 'Issue 1', body: 'the body', hasTickets: true, updated: updated(9) },
				{
					id: '2',
					title: 'Issue 2',
					body: 'the body',
					lone: true,
					hasTickets: false,
					updated: updated(8)
				},
				// GitHub gave no sub-issue count, so it is no lone issue
				{ id: '6', title: 'Issue 6', body: 'the body', hasTickets: false, updated: updated(4) }
			],
			total: 3
		});
		expect(Object.fromEntries(calls[0]?.query ?? [])).toMatchObject({
			assignee: 'ann',
			state: 'open',
			sort: 'updated',
			direction: 'desc'
		});
		expect(calls[0]?.query.has('labels')).toBe(false);
	});

	it('reads every page of the Shelf to count it, and lists the 50 updated last', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const issue = { body: null, state: 'open' as const, labels: [], assignees: ['ann'] };
		for (let n = 1; n <= 130; n += 1) github.issue({ ...issue, title: `Issue ${String(n)}` });
		github.say(7, 'bob', 'Any news?');
		const shelf = await tracker(github.gh).shelf('ann', 50);
		expect(shelf.total).toBe(130);
		expect(shelf.features.map((f) => f.id)).toEqual([
			'7',
			...Array.from({ length: 49 }, (_, i) => String(130 - i))
		]);
		expect(github.calls.filter((c) => c.path === 'repos/o/r/issues')).toHaveLength(2);
	});

	it('names the Feature that owns an issue: its sub-issue parent, itself when it has sub-issues, none for neither', async () => {
		const { gh } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues/4',
				ok(
					rawIssue(4, {
						sub_issues_summary: { total: 0 },
						parent_issue_url: 'https://api.github.com/repos/o/r/issues/1'
					})
				)
			),
			on('GET', 'repos/o/r/issues/1', ok(rawIssue(1, { sub_issues_summary: { total: 2 } }))),
			on('GET', 'repos/o/r/issues/7', ok(rawIssue(7, { sub_issues_summary: { total: 0 } })))
		);
		const feature = { id: '1', title: 'Issue 1', body: 'the body' };
		expect(await tracker(gh).featureOf('4')).toEqual(feature);
		expect(await tracker(gh).featureOf('1')).toEqual(feature);
		expect(await tracker(gh).featureOf('7')).toBeNull();
	});

	it('reads a lone issue as its own one Ticket, ready with no ready Signal, with its blockers', async () => {
		const { gh, calls } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues/9',
				ok(rawIssue(9, { labels: [{ name: 'factory-go' }], sub_issues_summary: { total: 0 } }))
			),
			on('GET', 'repos/o/r/issues/9/dependencies/blocked_by', ok([rawIssue(4)]))
		);
		expect(await tracker(gh).tickets('9')).toEqual([
			{
				id: '9',
				title: 'Issue 9',
				body: 'the body',
				open: true,
				signals: ['go', 'ready'],
				blockedBy: [{ id: '4', open: true }]
			}
		]);
		expect(calls.some((c) => c.path.endsWith('/sub_issues'))).toBe(false);
	});

	it('says no lone issue when GitHub gives no sub-issue count', async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/issues/9', ok(rawIssue(9))),
			on('GET', 'repos/o/r/issues/9/sub_issues', ok([]))
		);
		expect(await tracker(gh).tickets('9')).toEqual([]);
		expect((await tracker(gh).feature('9')).lone).toBeUndefined();
	});

	it('assigns an issue to a person, and fails when GitHub drops the assignee without a word', async () => {
		const { gh, calls } = fakeGh(
			on('POST', 'repos/o/r/issues/7/assignees', (call) =>
				ok(
					rawIssue(7, {
						assignees: call.fields['assignees[]']?.includes('bob') ? [{ login: 'bob' }] : []
					})
				)
			)
		);
		await tracker(gh).assign('7', 'bob');
		expect(calls[0]?.fields).toEqual({ 'assignees[]': ['bob'] });
		await expect(tracker(gh).assign('7', 'eve')).rejects.toThrow(
			'GitHub did not assign #7 to eve, who cannot be assigned issues on o/r.'
		);
	});

	it('trusts by write access, or by the trusted list when factory.json sets one', async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/collaborators/bob/permission', ok({ permission: 'write' })),
			on('GET', 'repos/o/r/collaborators/eve/permission', ok({ permission: 'read' }))
		);
		expect(await tracker(gh).trusts('bob')).toBe(true);
		expect(await tracker(gh).trusts('eve')).toBe(false);
		expect(await tracker(gh, DEFAULT_SIGNAL_NAMES, ['Eve']).trusts('eve')).toBe(true);
		expect(await tracker(gh, DEFAULT_SIGNAL_NAMES, ['Eve']).trusts('bob')).toBe(false);
	});

	it('finds the newest and the open Features of a Source once it has made more than GitHub search reaches', async () => {
		// 1,200 Features of Source sentry: #1 is open and the oldest, #1200 the newest; a search reaches only 1,000 results
		const all = Array.from({ length: 1200 }, (_, i) => i + 1).map((n) => ({
			...rawIssue(n, {
				body: sourceMarker('sentry', `key-${String(n)}`),
				state: n === 1 || n === 1200 ? 'open' : 'closed',
				created_at: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString()
			})
		}));
		const { gh } = fakeGh(
			on('GET', 'search/issues', (call) => {
				const open = (call.query.get('q') ?? '').includes('is:open');
				const pool = open ? all.filter((i) => i.state === 'open') : [...all];
				if (call.query.get('order') === 'desc') pool.reverse();
				const reach = pool.slice(0, 1000);
				const from = (Number(call.query.get('page')) - 1) * 100;
				return ok({ items: reach.slice(from, from + 100) });
			})
		);
		const found = await tracker(gh).featuresFrom('sentry');
		expect(found.map((f) => f.id)).toContain('1200');
		expect(found.find((f) => f.id === '1')?.open).toBe(true);
		expect(found.map((f) => f.at)).toEqual([...found.map((f) => f.at)].sort());
	});

	it('counts the Tickets of a Feature it has listed from the sub-issue summary, with no further call', async () => {
		const { gh, calls } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues',
				ok([
					rawIssue(1, { sub_issues_summary: { total: 5, completed: 2 } }),
					rawIssue(2, { sub_issues_summary: { total: 1 } })
				])
			)
		);
		const t = tracker(gh);
		await t.assignedFeatures('ann');
		const before = calls.length;
		const got = await t.ticketCounts(['1']);
		expect(got.get('1')).toEqual({ total: 5, closed: 2 });
		expect(calls).toHaveLength(before);
	});

	it('gives no count for a Feature whose summary lacks the closed count, or that cannot be read', async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/issues/1', ok(rawIssue(1, { sub_issues_summary: { total: 1 } }))),
			on('GET', 'repos/o/r/issues/2', failed('HTTP 404'))
		);
		const got = await tracker(gh).ticketCounts(['1', '2', 'x']);
		expect([...got]).toEqual([
			['1', null],
			['2', null],
			['x', null]
		]);
	});

	it('reads a Feature', async () => {
		const { gh } = fakeGh(on('GET', 'repos/o/r/issues/1', ok(rawIssue(1, { body: null }))));
		expect(await tracker(gh).feature('1')).toEqual({ id: '1', title: 'Issue 1', body: '' });
	});

	it('reads the Tickets in the Feature order, with their Signals and blockers', async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/issues/1', ok(rawIssue(1, { sub_issues_summary: { total: 2 } }))),
			on(
				'GET',
				'repos/o/r/issues/1/sub_issues',
				ok([
					rawIssue(3, { labels: [{ name: 'needs-info' }, { name: 'bug' }] }),
					rawIssue(2, { state: 'closed' })
				])
			),
			on(
				'GET',
				'repos/o/r/issues/3/dependencies/blocked_by',
				ok([rawIssue(2, { state: 'closed' }), rawIssue(4)])
			),
			on('GET', 'repos/o/r/issues/2/dependencies/blocked_by', ok([]))
		);
		expect(await tracker(gh).tickets('1')).toEqual([
			{
				id: '3',
				title: 'Issue 3',
				body: 'the body',
				open: true,
				signals: ['needsInfo'],
				blockedBy: [
					{ id: '2', open: false },
					{ id: '4', open: true }
				]
			},
			{
				id: '2',
				title: 'Issue 2',
				body: 'the body',
				open: false,
				signals: ['ready'],
				blockedBy: []
			}
		]);
	});

	it('trusts the comments of people with write, maintain or admin, asking once per person', async () => {
		const { gh, calls } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues/5/comments',
				ok([
					rawComment('ann', 'first'),
					rawComment('bob', 'second'),
					rawComment('eve', 'third'),
					rawComment('ann', 'fourth')
				])
			),
			on('GET', 'repos/o/r/collaborators/ann/permission', ok({ permission: 'write' })),
			on('GET', 'repos/o/r/collaborators/bob/permission', ok({ permission: 'read' }))
		);
		const comments = await tracker(gh).comments('5');
		expect(comments.map((c) => [c.author, c.body, c.trusted])).toEqual([
			['ann', 'first', true],
			['bob', 'second', false],
			['eve', 'third', false],
			['ann', 'fourth', true]
		]);
		expect(comments[0]?.at).toBe('2026-10-30T09:00:00Z');
		expect(calls.filter((c) => c.path.endsWith('/permission'))).toHaveLength(3);
	});

	// A proxy that refuses the permission call would otherwise drop the person's own answers.
	it("falls back on the comment's author association when the permission call is refused", async () => {
		const refused = failed('gh: not permitted through this proxy. (HTTP 403)');
		const { gh } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues/5/comments',
				ok([rawComment('ann', 'mine', 'OWNER'), rawComment('bob', 'theirs', 'NONE')])
			),
			on('GET', 'repos/o/r/collaborators/ann/permission', refused),
			on('GET', 'repos/o/r/collaborators/bob/permission', refused)
		);
		const comments = await tracker(gh).comments('5');
		expect(comments.map((c) => c.trusted)).toEqual([true, false]);
	});

	it('fails on a refused permission call when the comment carries no association', async () => {
		const { gh } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues/5/comments',
				ok([{ ...rawComment('ann', 'x'), author_association: undefined }])
			),
			on(
				'GET',
				'repos/o/r/collaborators/ann/permission',
				failed('gh: not permitted through this proxy. (HTTP 403)')
			)
		);
		await expect(tracker(gh).comments('5')).rejects.toThrow(
			/gh could not read the permission of ann: .*HTTP 403/
		);
	});

	it('adds and removes a Signal by its name, and takes off one the issue lacks without a fault', async () => {
		const { gh, calls } = fakeGh(on('POST', 'repos/o/r/issues/7/labels', ok([])));
		const t = tracker(gh);
		await t.addSignal('7', 'working');
		await expect(t.removeSignal('7', 'needsInfo')).resolves.toBeUndefined();
		expect(calls.map((c) => [c.method, c.path, c.fields])).toEqual([
			['POST', 'repos/o/r/issues/7/labels', { 'labels[]': ['agent-working'] }],
			['DELETE', 'repos/o/r/issues/7/labels/needs-info', {}]
		]);
	});

	it('comments with the body as one raw field', async () => {
		const { gh, calls } = fakeGh(on('POST', 'repos/o/r/issues/7/comments', ok({})));
		await tracker(gh).comment('7', '@here $(rm -rf) body');
		expect(calls[0]?.fields).toEqual({ body: '@here $(rm -rf) body' });
		expect(calls[0]?.args).toContain('-f');
	});

	it('references a Ticket by #N', () => {
		expect(tracker(fakeGh().gh).reference('12')).toEqual({ id: '12', text: '#12' });
	});

	it("names the call and gh's reason when a call fails", async () => {
		const { gh } = fakeGh(
			on('GET', 'repos/o/r/issues/1', failed('HTTP 401: Bad credentials\nmore'))
		);
		await expect(tracker(gh).feature('1')).rejects.toThrow(
			new GitHubFailure('gh could not read issue #1: HTTP 401: Bad credentials')
		);
	});

	describe('Signal names from config', () => {
		it('lists the Features that carry the Go under its configured name', async () => {
			const { gh, calls } = fakeGh(on('GET', 'repos/o/r/issues', ok([])));
			await tracker(gh, MINE).assignedFeatures('ann');
			expect(calls[0]?.query.get('labels')).toBe('ship-it');
		});

		it('reads each Signal from the label of its configured name', async () => {
			const labels = ['ship-it', 'queued', 'bot-busy', 'bot-asks', 'over-to-you'];
			const { gh } = fakeGh(
				on('GET', 'repos/o/r/issues/1', ok(rawIssue(1, { sub_issues_summary: { total: 2 } }))),
				on(
					'GET',
					'repos/o/r/issues/1/sub_issues',
					ok([
						rawIssue(2, { labels: labels.map((name) => ({ name })) }),
						rawIssue(3, { labels: [{ name: 'ready-for-agent' }, { name: 'agent-working' }] })
					])
				),
				on('GET', 'repos/o/r/issues/2/dependencies/blocked_by', ok([])),
				on('GET', 'repos/o/r/issues/3/dependencies/blocked_by', ok([]))
			);
			const found = await tracker(gh, MINE).tickets('1');
			expect(found.map((t) => t.signals)).toEqual([
				['go', 'ready', 'working', 'needsInfo', 'human'],
				[]
			]);
		});

		it('reads a Signal from a label that differs from its configured name only in case', async () => {
			const { gh } = fakeGh(
				on('GET', 'repos/o/r/issues/1', ok(rawIssue(1, { sub_issues_summary: { total: 1 } }))),
				on(
					'GET',
					'repos/o/r/issues/1/sub_issues',
					ok([rawIssue(2, { labels: [{ name: 'Ship-It' }, { name: 'QUEUED' }] })])
				),
				on('GET', 'repos/o/r/issues/2/dependencies/blocked_by', ok([]))
			);
			const found = await tracker(gh, MINE).tickets('1');
			expect(found.map((t) => t.signals)).toEqual([['go', 'ready']]);
		});

		it('adds and removes a Signal under its configured name', async () => {
			const { gh, calls } = fakeGh(on('POST', 'repos/o/r/issues/7/labels', ok([])));
			const t = tracker(gh, MINE);
			await t.addSignal('7', 'needsInfo');
			await t.removeSignal('7', 'go');
			expect(calls.map((c) => [c.method, c.path, c.fields])).toEqual([
				['POST', 'repos/o/r/issues/7/labels', { 'labels[]': ['bot-asks'] }],
				['DELETE', 'repos/o/r/issues/7/labels/ship-it', {}]
			]);
		});

		it('with the Go named as ready, one label is both, as before the Go had a mark of its own', async () => {
			const one = { ...DEFAULT_SIGNAL_NAMES, go: 'ready-for-agent' };
			const { gh, calls } = fakeGh(
				on('GET', 'repos/o/r/issues', ok([rawIssue(1, { sub_issues_summary: { total: 1 } })]))
			);
			const features = await tracker(gh, one).assignedFeatures('ann');
			expect(features.map((f) => f.id)).toEqual(['1']);
			expect(calls[0]?.query.get('labels')).toBe('ready-for-agent');
		});

		it('never reads needs-triage or wontfix, and never sets them', async () => {
			const { gh, calls } = fakeGh(
				on('GET', 'repos/o/r/issues/1', ok(rawIssue(1, { sub_issues_summary: { total: 2 } }))),
				on(
					'GET',
					'repos/o/r/issues/1/sub_issues',
					ok([rawIssue(2, { labels: [{ name: 'needs-triage' }, { name: 'wontfix' }] })])
				),
				on('GET', 'repos/o/r/issues/2/dependencies/blocked_by', ok([])),
				on('GET', 'repos/o/r/issues', ok([])),
				on('POST', 'repos/o/r/issues/2/labels', ok([]))
			);
			const t = tracker(gh);
			const [ticket] = await t.tickets('1');
			expect(ticket?.signals).toEqual([]);
			await t.assignedFeatures('ann');
			for (const signal of ['go', 'ready', 'working', 'needsInfo', 'human'] as const) {
				await t.addSignal('2', signal);
				await t.removeSignal('2', signal);
			}
			expect(JSON.stringify(calls)).not.toMatch(/needs-triage|wontfix/);
		});
	});

	describe('a trusted list', () => {
		const comments = ok([
			rawComment('Ann', 'a'),
			rawComment('bob', 'b', 'OWNER'),
			rawComment('eve', 'c', 'MEMBER')
		]);

		it('replaces write access: only the logins it names are trusted, whatever their permission', async () => {
			const { gh, calls } = fakeGh(
				on('GET', 'repos/o/r/issues/5/comments', comments),
				on('GET', 'repos/o/r/collaborators/bob/permission', ok({ permission: 'admin' }))
			);
			const got = await tracker(gh, DEFAULT_SIGNAL_NAMES, ['eve', 'ann']).comments('5');
			// GitHub logins are case-insensitive
			expect(got.map((c) => [c.author, c.trusted])).toEqual([
				['Ann', true],
				['bob', false],
				['eve', true]
			]);
			expect(calls.filter((c) => c.path.endsWith('/permission'))).toEqual([]);
		});

		it('trusts nobody when it is empty', async () => {
			const { gh } = fakeGh(on('GET', 'repos/o/r/issues/5/comments', comments));
			const got = await tracker(gh, DEFAULT_SIGNAL_NAMES, []).comments('5');
			expect(got.map((c) => c.trusted)).toEqual([false, false, false]);
		});
	});

	describe('addMark', () => {
		const setUp = (mark?: string) => {
			const github = new FakeGitHub('o/r', 'ann');
			const open = (title: string, labels: string[] = []) =>
				github.issue({ title, body: null, state: 'open', labels, assignees: ['ann'] });
			return {
				github,
				open,
				tracker: new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES, undefined, mark)
			};
		};

		it('adds the nightjar label to the issue and to no other', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			const other = open('Another');
			await t.addMark(String(made));
			expect(github.labelsOf(made)).toEqual(['nightjar']);
			expect(github.labelsOf(other)).toEqual([]);
		});

		it('adds the name factory.json gives it, beside the labels the issue has', async () => {
			const { github, open, tracker: t } = setUp('built-by-nightjar');
			const made = open('A Feature', ['factory-go']);
			await t.addMark(String(made));
			expect(github.labelsOf(made)).toEqual(['factory-go', 'built-by-nightjar']);
		});

		it('is no fault when the issue already has the label, and it stays one label', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature', ['nightjar']);
			await t.addMark(String(made));
			await t.addMark(String(made));
			expect(github.labelsOf(made)).toEqual(['nightjar']);
		});

		it('names the issue in the fault when GitHub refuses, and refuses an id that is no number', async () => {
			const { gh } = fakeGh(
				on('POST', 'repos/o/r/issues/9/labels', failed('gh: Forbidden (HTTP 403)'))
			);
			await expect(tracker(gh).addMark('9')).rejects.toThrow(/label #9 nightjar/);
			await expect(tracker(gh).addMark('PROJ-9')).rejects.toThrow(GitHubFailure);
		});
	});

	describe('mirrorStanding', () => {
		const setUp = () => {
			const github = new FakeGitHub('o/r', 'ann');
			const open = (title: string) =>
				github.issue({ title, body: null, state: 'open', labels: [], assignees: ['ann'] });
			return { github, open, tracker: tracker(github.gh) };
		};

		it('writes Todo for queue, In progress for building and waiting, and In review for pull', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			const seen: (string | undefined)[] = [];
			for (const standing of ['queue', 'building', 'waiting', 'pull'] as const) {
				await t.mirrorStanding(String(made), standing);
				seen.push(github.statusOf(made));
			}
			expect(seen).toEqual(['Todo', 'In progress', 'In progress', 'In review']);
		});

		it("writes the status's name to the issue it names and to no other", async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			const other = open('Another');
			await t.mirrorStanding(String(made), 'building');
			const patches = github.calls.filter((c) => c.method === 'PATCH');
			expect(patches.map((c) => [c.path, c.fields])).toEqual([
				[`repos/o/r/issues/${String(made)}`, { status: 'In progress' }]
			]);
			expect(github.statusOf(other)).toBe('Backlog');
			expect(github.closedAs(made)).toBeUndefined();
		});

		it('reads the statuses once per Tracker, not once per write', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			await t.mirrorStanding(String(made), 'queue');
			await t.mirrorStanding(String(made), 'building');
			await t.mirrorStanding(String(made), 'pull');
			const reads = github.calls.filter((c) => c.path === 'repos/o/r/planning-statuses');
			expect(reads).toHaveLength(1);
		});

		it('matches the names without regard to case, among a repo’s own statuses', async () => {
			const { github, open, tracker: t } = setUp();
			github.setIssueStatuses(['Icebox', 'todo', 'IN PROGRESS', 'In Review', 'Shipped']);
			const made = open('A Feature');
			await t.mirrorStanding(String(made), 'pull');
			expect(github.statusOf(made)).toBe('In Review');
		});

		it('fails with a message naming the problem when the repo has no issue statuses, and asks again after', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			github.setIssueStatuses(null);
			await expect(t.mirrorStanding(String(made), 'queue')).rejects.toThrow(
				/o\/r has no issue statuses \(GitHub answered 404 to planning-statuses\)/
			);
			await expect(t.mirrorStanding(String(made), 'queue')).rejects.toThrow(GitHubFailure);
			// the repo turns them on: the failed read was not kept
			github.setIssueStatuses(['Todo', 'In progress', 'In review']);
			await t.mirrorStanding(String(made), 'queue');
			expect(github.statusOf(made)).toBe('Todo');
		});

		it('fails naming each of the three the repo lacks, and writes nothing', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			github.setIssueStatuses(['Backlog', 'Todo', 'Done']);
			await expect(t.mirrorStanding(String(made), 'building')).rejects.toThrow(
				/lack In progress and In review \(it has Backlog, Todo, Done\)/
			);
			expect(github.calls.filter((c) => c.method === 'PATCH')).toEqual([]);
		});

		it('never closes an issue, whatever it is given', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			for (const standing of ['done', 'Done', 'not_planned', 'duplicate', 'toString', 'merged']) {
				// a caller may pass what the type forbids
				await expect(
					t.mirrorStanding(String(made), fromAny<MirroredStanding, string>(standing))
				).rejects.toThrow(GitHubFailure);
			}
			expect(github.calls.filter((c) => c.method === 'PATCH')).toEqual([]);
			expect(github.closedAs(made)).toBeUndefined();
			// every status it does write is one of the three, in the status category that leaves an issue open
			for (const standing of ['queue', 'building', 'waiting', 'pull'] as const) {
				await t.mirrorStanding(String(made), standing);
				expect(['Todo', 'In progress', 'In review']).toContain(github.statusOf(made));
				expect(github.closedAs(made)).toBeUndefined();
			}
		});

		it('leaves a closed issue alone: a status of another category would reopen it', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('A Feature');
			github.close(made);
			await t.mirrorStanding(String(made), 'pull');
			expect(github.calls.filter((c) => c.method === 'PATCH')).toEqual([]);
			expect(github.closedAs(made)).toBe('completed');
		});

		it('fails when GitHub answers a status other than the one asked for', async () => {
			const { gh } = fakeGh(
				on(
					'GET',
					'repos/o/r/planning-statuses',
					ok([
						{ id: 1, name: 'Todo' },
						{ id: 2, name: 'In progress' },
						{ id: 3, name: 'In review' }
					])
				),
				on('GET', 'repos/o/r/issues/4', ok(rawIssue(4))),
				on('PATCH', 'repos/o/r/issues/4', ok(rawIssue(4, { status: { id: 9, name: 'Backlog' } })))
			);
			await expect(tracker(gh).mirrorStanding('4', 'queue')).rejects.toThrow(
				/left #4 in Backlog after it was asked to set Todo/
			);
		});

		it('names the issue when GitHub refuses the write, and refuses an id that is no number', async () => {
			const { gh } = fakeGh(
				on(
					'GET',
					'repos/o/r/planning-statuses',
					ok([
						{ id: 1, name: 'Todo' },
						{ id: 2, name: 'In progress' },
						{ id: 3, name: 'In review' }
					])
				),
				on('GET', 'repos/o/r/issues/9', ok(rawIssue(9))),
				on('PATCH', 'repos/o/r/issues/9', failed('gh: Forbidden (HTTP 403)'))
			);
			await expect(tracker(gh).mirrorStanding('9', 'queue')).rejects.toThrow(
				/set the status of #9 to Todo/
			);
			await expect(tracker(gh).mirrorStanding('PROJ-9', 'queue')).rejects.toThrow(GitHubFailure);
		});
	});

	describe('closeFeature', () => {
		const setUp = () => {
			const github = new FakeGitHub('o/r', 'ann');
			const open = (title: string) =>
				github.issue({ title, body: null, state: 'open', labels: [], assignees: ['ann'] });
			return { github, open, tracker: tracker(github.gh) };
		};

		it('closes the issue as completed, not as not planned', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('Base is red');
			const other = open('Another');
			await t.closeFeature(String(made));
			expect(github.closedAs(made)).toBe('completed');
			expect(github.closedAs(other)).toBeUndefined();
			const patch = github.calls.find((c) => c.method === 'PATCH');
			expect(patch?.path).toBe(`repos/o/r/issues/${String(made)}`);
			expect(patch?.fields).toEqual({ state: 'closed', state_reason: 'completed' });
		});

		it('leaves an issue a person closed as it is, as not planned too, and makes no second close', async () => {
			const { github, open, tracker: t } = setUp();
			const ruledOut = open('Ruled out');
			github.close(ruledOut, 'not_planned');
			await t.closeFeature(String(ruledOut));
			expect(github.closedAs(ruledOut)).toBe('not_planned');
			expect(github.calls.filter((c) => c.method === 'PATCH')).toEqual([]);
		});

		it('is no fault to close it twice', async () => {
			const { github, open, tracker: t } = setUp();
			const made = open('Base is red');
			await t.closeFeature(String(made));
			await t.closeFeature(String(made));
			expect(github.closedAs(made)).toBe('completed');
		});

		it('names the issue in the fault when GitHub refuses, and refuses an id that is no number', async () => {
			const { gh } = fakeGh(
				on('GET', 'repos/o/r/issues/9', ok(rawIssue(9))),
				on('PATCH', 'repos/o/r/issues/9', failed('gh: Forbidden (HTTP 403)'))
			);
			await expect(tracker(gh).closeFeature('9')).rejects.toThrow(/close #9/);
			await expect(tracker(gh).closeFeature('PROJ-9')).rejects.toThrow(GitHubFailure);
		});

		it('is a fault when GitHub answers a close that left the issue open', async () => {
			const { gh } = fakeGh(
				on('GET', 'repos/o/r/issues/9', ok(rawIssue(9))),
				on('PATCH', 'repos/o/r/issues/9', ok(rawIssue(9)))
			);
			await expect(tracker(gh).closeFeature('9')).rejects.toThrow(/still open/);
		});
	});

	describe('closeItem', () => {
		const setUp = () => {
			const github = new FakeGitHub('o/r', 'ann');
			const issue = (title: string) =>
				github.issue({ title, body: null, state: 'open', labels: [], assignees: [] });
			return { github, issue, tracker: tracker(github.gh) };
		};

		it('closes an issue nobody is assigned to as completed or as not planned, in one write each', async () => {
			const { github, issue, tracker: t } = setUp();
			const done = issue('Dark mode');
			const doubled = issue('Dark mode again');
			await t.closeItem(String(done), 'done');
			await t.closeItem(String(doubled), 'not planned');
			expect(github.closedAs(done)).toBe('completed');
			expect(github.closedAs(doubled)).toBe('not_planned');
			expect(github.calls.filter((c) => c.method !== 'GET').map((c) => c.fields)).toEqual([
				{ state: 'closed', state_reason: 'completed' },
				{ state: 'closed', state_reason: 'not_planned' }
			]);
		});

		it('leaves an issue that is closed already as it was closed', async () => {
			const { github, issue, tracker: t } = setUp();
			const done = issue('Dark mode');
			github.close(done, 'completed');
			await t.closeItem(String(done), 'not planned');
			expect(github.closedAs(done)).toBe('completed');
			expect(github.calls.filter((c) => c.method === 'PATCH')).toEqual([]);
		});

		it('names the issue and how it would have closed it when GitHub refuses', async () => {
			const { gh } = fakeGh(
				on('GET', 'repos/o/r/issues/9', ok(rawIssue(9))),
				on('PATCH', 'repos/o/r/issues/9', failed('gh: Forbidden (HTTP 403)'))
			);
			await expect(tracker(gh).closeItem('9', 'not planned')).rejects.toThrow(
				/close #9 as not planned/
			);
		});
	});

	describe('rewriteFeature', () => {
		it('rewrites the title and body of the issue, and leaves its state, labels, assignees and every other issue as they are', async () => {
			const github = new FakeGitHub('o/r', 'ann');
			const made = github.issue({
				title: 'Base is red',
				body: 'old',
				state: 'open',
				labels: ['factory-go'],
				assignees: ['ann']
			});
			const other = github.issue({
				title: 'Another',
				body: 'same',
				state: 'open',
				labels: [],
				assignees: []
			});
			const t = tracker(github.gh);
			await t.rewriteFeature(String(made), { title: 'Base is green', body: 'new **body**' });
			expect(await t.feature(String(made))).toMatchObject({
				title: 'Base is green',
				body: 'new **body**'
			});
			expect((await t.standing(String(made))).signals).toEqual(['go']);
			expect(github.closedAs(made)).toBeUndefined();
			expect(await t.feature(String(other))).toMatchObject({ title: 'Another', body: 'same' });
			const patch = github.calls.find((c) => c.method === 'PATCH');
			expect(patch?.fields).toEqual({ title: 'Base is green', body: 'new **body**' });
		});

		it('names the issue in the fault when GitHub refuses, and refuses an id that is no number', async () => {
			const { gh } = fakeGh(on('PATCH', 'repos/o/r/issues/9', failed('gh: Forbidden (HTTP 403)')));
			await expect(tracker(gh).rewriteFeature('9', { title: 't', body: 'b' })).rejects.toThrow(
				/rewrite #9/
			);
			await expect(tracker(gh).rewriteFeature('PROJ-9', { title: 't', body: 'b' })).rejects.toThrow(
				GitHubFailure
			);
		});
	});
});

describe('GitHubTracker under a Nightjar App', () => {
	const BOT = 'nightjar-ann[bot]';
	const NOTE = `${STATUS_MARKER}\n**Building**: Ticket 1 of 1: Share the escape${FOOTER}`;
	// o/r with issue #1, where each call carries the App's token, so GitHub authors its writes as the bot
	const world = (trusted?: readonly string[]) => {
		const github = new FakeGitHub('o/r', 'ann');
		github.asApp(BOT);
		github.issue({ title: 'One escape', body: '', state: 'open', labels: [], assignees: ['ann'] });
		const gh: GhRunner = (args, env) => github.gh(args, { ...env, GH_TOKEN: 'ghs_1' });
		const acting = () => Promise.resolve(BOT);
		const t = new GitHubTracker(
			'o/r',
			gh,
			DEFAULT_SIGNAL_NAMES,
			trusted,
			'nightjar',
			acting,
			'ann'
		);
		return { github, t };
	};

	it("acts as the App's bot, for the owner config.json names", async () => {
		const { t } = world();
		expect(await t.me()).toBe(BOT);
		expect(t.owner).toBe('ann');
	});

	it("posts the App's own Status note beside the owner's from before the App, never editing the owner's, and edits its own after", async () => {
		const { github, t } = world();
		github.say(1, 'ann', NOTE);
		await t.statusNote('1', `${STATUS_MARKER}\n**Merged**: first${FOOTER}`);
		await t.statusNote('1', `${STATUS_MARKER}\n**Merged**: second${FOOTER}`);
		const comments = await t.comments('1');
		expect(comments.map((c) => [c.author, c.body])).toEqual([
			['ann', NOTE],
			[BOT, `${STATUS_MARKER}\n**Merged**: second${FOOTER}`]
		]);
	});

	it("never trusts the App's bot as a person, whatever its access or the trusted list", async () => {
		for (const trusted of [undefined, ['ann', BOT]]) {
			const { github, t } = world(trusted);
			github.grant('ann', 'write');
			github.grant(BOT, 'write');
			github.say(1, BOT, 'Words of its own.');
			github.say(1, 'ann', 'Mine.');
			expect((await t.comments('1')).map((c) => [c.author, c.trusted])).toEqual([
				[BOT, false],
				['ann', true]
			]);
			expect(await t.trusts(BOT)).toBe(false);
		}
	});
});

describe('GitHubTracker explorations', () => {
	const explore = (number: number, over: Record<string, unknown> = {}) =>
		rawIssue(number, {
			labels: [{ name: DEFAULT_SIGNAL_NAMES.explore }],
			created_at: `2026-10-30T0${String(number)}:00:00Z`,
			...over
		});

	it('asks for the open issues assigned to the person that carry the explore Signal, oldest first', async () => {
		const { gh, calls } = fakeGh(on('GET', 'repos/o/r/issues', ok([explore(1)])));
		await tracker(gh).explorations('ann');
		expect(Object.fromEntries(calls[0]?.query ?? [])).toMatchObject({
			assignee: 'ann',
			labels: DEFAULT_SIGNAL_NAMES.explore,
			state: 'open',
			sort: 'created',
			direction: 'asc'
		});
	});

	it('asks for the label factory.json names for the Signal', async () => {
		const { gh, calls } = fakeGh(on('GET', 'repos/o/r/issues', ok([])));
		await tracker(gh, MINE).explorations('ann');
		expect(Object.fromEntries(calls[0]?.query ?? [])).toMatchObject({ labels: 'dig-in' });
	});

	it('gives each its id, title and creation time, leaving out a pull request and an issue that carries the working Signal', async () => {
		const { gh } = fakeGh(
			on(
				'GET',
				'repos/o/r/issues',
				ok([
					explore(1),
					explore(2, { pull_request: {} }),
					explore(3, {
						labels: [{ name: DEFAULT_SIGNAL_NAMES.explore }, { name: DEFAULT_SIGNAL_NAMES.working }]
					}),
					// a Feature is explored as any issue is, and a lone issue or a Ticket
					explore(4, { sub_issues_summary: { total: 2 } }),
					explore(5, { parent_issue_url: 'https://api.github.com/repos/o/r/issues/4' })
				])
			)
		);
		expect(await tracker(gh).explorations('ann')).toEqual([
			{ id: '1', title: 'Issue 1', createdAt: '2026-10-30T01:00:00Z' },
			{ id: '4', title: 'Issue 4', createdAt: '2026-10-30T04:00:00Z' },
			{ id: '5', title: 'Issue 5', createdAt: '2026-10-30T05:00:00Z' }
		]);
	});

	it('puts the oldest first whatever order GitHub answered in', async () => {
		const { gh } = fakeGh(on('GET', 'repos/o/r/issues', ok([explore(3), explore(1), explore(2)])));
		expect((await tracker(gh).explorations('ann')).map((e) => e.id)).toEqual(['1', '2', '3']);
	});

	it('fails when GitHub does not answer', async () => {
		const { gh } = fakeGh(on('GET', 'repos/o/r/issues', failed('HTTP 502')));
		await expect(tracker(gh).explorations('ann')).rejects.toThrow(GitHubFailure);
	});
});

describe('GitHubTracker referenced', () => {
	// issue 1 is the subject, with the body given; issues 2 to 7 follow, with the bodies `bodyOf` gives
	function world(subject: string, bodyOf: (n: number) => string = (n) => `Body ${String(n)}`) {
		const github = new FakeGitHub('o/r', 'ann');
		github.grant('ann', 'write');
		github.issue({ title: 'Subject', body: subject, state: 'open', labels: [], assignees: [] });
		for (let n = 2; n <= 7; n += 1) {
			github.issue({
				title: `Issue ${String(n)}`,
				body: bodyOf(n),
				state: 'open',
				labels: [],
				assignees: []
			});
		}
		const t = new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES);
		// the issues gh was asked to read, by number
		const read = () =>
			github.calls
				.map((c) => /^repos\/o\/r\/issues\/(\d+)$/.exec(c.path)?.[1])
				.filter((n): n is string => n !== undefined);
		return { github, tracker: t, read };
	}

	it('reads each issue the body names, as #N, owner/repo#N or a link of this repo, and no other repo', async () => {
		const { tracker: t } = world(
			'See #2, o/r#3, https://github.com/o/r/issues/4 and other/repo#5 or https://github.com/other/repo/issues/6.'
		);
		expect((await t.referenced('1', 5)).map((r) => r.id)).toEqual(['2', '3', '4']);
	});

	it('gives each its title, body and every comment, trusted or not', async () => {
		const { github, tracker: t } = world('See #2.');
		github.say(2, 'ann', 'First.');
		github.say(2, 'stranger', 'Second.');
		const [got] = await t.referenced('1', 5);
		expect([got?.id, got?.title, got?.body]).toEqual(['2', 'Issue 2', 'Body 2']);
		expect(got?.comments.map((c) => [c.author, c.body, c.trusted])).toEqual([
			['ann', 'First.', true],
			['stranger', 'Second.', false]
		]);
	});

	it('takes the body first and then the comments oldest first, and leaves out the subject itself', async () => {
		const { github, tracker: t } = world('Mentions #1, then #4.');
		github.say(1, 'bob', 'Also #3 and #4 again.');
		github.say(1, 'bob', 'And #2.');
		expect((await t.referenced('1', 5)).map((r) => r.id)).toEqual(['4', '3', '2']);
	});

	it('reads at most as many as asked for, and no more', async () => {
		const { tracker: t, read } = world('See #2 #3 #4 #5 #6 #7.');
		expect((await t.referenced('1', 5)).map((r) => r.id)).toEqual(['2', '3', '4', '5', '6']);
		// the subject, then the five
		expect(read()).toEqual(['1', '2', '3', '4', '5', '6']);
	});

	it('follows no reference of what it reads, in a body or a comment', async () => {
		const { github, tracker: t, read } = world('See #2.', (n) => (n === 2 ? 'Caused by #3.' : ''));
		github.say(2, 'ann', 'Also #4.');
		expect((await t.referenced('1', 5)).map((r) => r.id)).toEqual(['2']);
		expect(read()).toEqual(['1', '2']);
	});

	it('skips a reference GitHub does not answer for, and reads the next in its place', async () => {
		const { tracker: t } = world('See #99, #2 and #3.');
		expect((await t.referenced('1', 2)).map((r) => r.id)).toEqual(['2', '3']);
	});

	it('gives nothing for an issue that refers to nothing', async () => {
		const { tracker: t } = world('Nothing to see.');
		expect(await t.referenced('1', 5)).toEqual([]);
	});

	it('tries only a few unreadable references for each one asked for', async () => {
		const missing = Array.from({ length: 30 }, (_, i) => `#${String(100 + i)}`).join(' ');
		const { tracker: t, read } = world(`${missing} #2`);
		expect(await t.referenced('1', 2)).toEqual([]);
		// the subject, then 2 * 4 tries
		expect(read()).toHaveLength(1 + 8);
	});

	it('fails when the subject itself cannot be read', async () => {
		const { tracker: t } = world('See #2.');
		await expect(t.referenced('77', 5)).rejects.toThrow(GitHubFailure);
		await expect(t.referenced('PROJ-1', 5)).rejects.toThrow(GitHubFailure);
	});
});

// tracker.reach "owner" (docs/adr/0026): the issues of every repo of o, its own repo's by number and another's as owner/name#N.
describe('GitHubTracker across the repos of its owner', () => {
	const owned = () => {
		const github = new FakeGitHub('o/r', 'ann');
		const t = new GitHubTracker(
			'o/r',
			github.gh,
			DEFAULT_SIGNAL_NAMES,
			undefined,
			undefined,
			undefined,
			undefined,
			'owner'
		);
		return { github, other: github.other('o/other'), elsewhere: github.other('p/x'), t };
	};
	const go = (title: string) => ({
		title,
		body: 'b',
		state: 'open' as const,
		labels: ['factory-go'],
		assignees: ['ann']
	});

	it("lists the person's Features of every repo of the owner in one call, and none of another owner's", async () => {
		const { github, other, elsewhere, t } = owned();
		github.issue(go('Home one'));
		other.issue(go('Other one'));
		elsewhere.issue(go('Not ours'));
		const before = github.calls.length;
		const listed = await t.assignedFeatures('ann');
		expect(listed.map((f) => [f.id, f.title])).toEqual([
			['1', 'Home one'],
			['o/other#1', 'Other one']
		]);
		expect(github.calls.slice(before).map((c) => c.path)).toEqual(['issues']);
		expect(t.livesIn('o/other#1')).toBe('o/other');
		expect(t.livesIn('1')).toBe('o/r');
	});

	it('reads, signals and comments on an issue of another repo in that repo, naming its Tickets there', async () => {
		const { other, t } = owned();
		const id = other.issue(go('Other one'));
		const ticket = other.issue({ ...go('Its Ticket'), labels: ['ready-for-agent'] });
		other.addSubIssue(id, ticket);
		expect((await t.feature('o/other#1')).title).toBe('Other one');
		expect((await t.tickets('o/other#1')).map((x) => x.id)).toEqual(['o/other#2']);
		expect(await t.standing('o/other#2')).toMatchObject({ parent: 'o/other#1' });
		await t.addSignal('o/other#1', 'working');
		await t.comment('o/other#1', 'On it.');
		expect(other.labelsOf(id)).toContain('agent-working');
		expect(other.said(id)).toEqual(['On it.']);
		expect(t.reference('o/other#2').text).toBe('o/other#2');
		expect(t.reference('2').text).toBe('#2');
	});

	// a Ticket of o/r with the Go for each parent: an issue of o/r, of o/other and of p/x, each its repo's second issue or later, so its number alone names another issue of o/r
	const parented = (of: ReturnType<typeof owned>) => {
		const { github, other, elsewhere } = of;
		const parents = [github, other, elsewhere].map((repo) => {
			repo.issue({ ...go('Unrelated'), labels: [] });
			return { repo, id: repo.issue({ ...go('Parent'), labels: [] }) };
		});
		for (const { repo, id } of parents) {
			const ticket = github.issue({ ...go('A Ticket'), labels: ['factory-go'] });
			repo.addSubIssue(id, ticket, github);
		}
	};

	it('names the Feature of a Ticket with the Go in another repo of the owner, and none in a repo of another owner', async () => {
		const world = owned();
		parented(world);
		expect((await world.t.carryingGo()).map((c) => [c.kind, c.feature])).toEqual([
			['ticket', '2'],
			['ticket', 'o/other#2'],
			['ticket', undefined]
		]);
	});

	it("lists the items with the Go of every repo of the owner, whoever they are assigned to, and none of another owner's", async () => {
		const { github, other, elsewhere, t } = owned();
		github.grant('ann', 'write');
		github.issue({ ...go('Home one'), assignees: ['bob'] });
		other.issue({ ...go('Nobody’s'), assignees: [] });
		elsewhere.issue({ ...go('Not ours'), assignees: [] });
		const feature = other.issue({ ...go('The Feature'), labels: [] });
		const ticket = other.issue({ ...go('Its Ticket'), labels: [], assignees: [] });
		other.addSubIssue(feature, ticket);
		other.labeled(ticket, 'factory-go', 'ann');
		const { items, moves } = await notBuildingOf({ tracker: t, person: 'ann' }, []);
		expect(items.map((i) => [i.id, i.why])).toEqual([
			['1', 'carries the Go but is assigned to @bob; a run of theirs builds it'],
			['o/other#1', 'carries the Go but is assigned to nobody; assign it to yourself']
		]);
		expect(moves).toMatchObject([
			{ ticket: { id: 'o/other#3' }, feature: { id: 'o/other#2' }, by: 'ann', already: false }
		]);
	});

	it('moves a Go on a Ticket of another repo to its Feature there, given by a person who may write to the Home repo', async () => {
		const { github, other, t } = owned();
		github.grant('ann', 'write');
		const feature = other.issue({ ...go('The Feature'), labels: [] });
		const ticket = other.issue({ ...go('Its Ticket'), labels: ['ready-for-agent'] });
		other.addSubIssue(feature, ticket);
		other.labeled(ticket, 'factory-go', 'ann');
		const deps = { tracker: t, say: () => undefined, now: () => new Date(2026, 9, 30, 9) };
		const gos = await ticketGosOf(t, await t.carryingGo());
		await moveGos(deps, gos, new Set(), new Set(), new Set());
		expect(other.labelsOf(feature)).toEqual(['factory-go']);
		expect(other.labelsOf(ticket)).toEqual(['ready-for-agent']);
		expect((await t.assignedFeatures('ann')).map((f) => f.id)).toEqual(['o/other#1']);
	});

	it('names no Feature in another repo with reach "repo", where its number alone is an unrelated issue', async () => {
		const world = owned();
		parented(world);
		const t = new GitHubTracker('o/r', world.github.gh, DEFAULT_SIGNAL_NAMES);
		expect((await t.carryingGo()).map((c) => [c.kind, c.feature])).toEqual([
			['ticket', '2'],
			['ticket', undefined],
			['ticket', undefined]
		]);
	});

	it('trusts a comment by write access to the repo the issue lives in', async () => {
		const { github, other, t } = owned();
		const id = other.issue(go('Other one'));
		other.grant('bob', 'write');
		github.grant('carol', 'write');
		other.say(id, 'bob', 'from bob');
		other.say(id, 'carol', 'from carol');
		expect((await t.comments('o/other#1')).map((c) => [c.author, c.trusted])).toEqual([
			['bob', true],
			['carol', false]
		]);
	});

	it('names the Feature it opened when GitHub refuses to put it under the Sweep, so a run again does not open a second unseen', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const other = github.other('o/other');
		const refusing: GhRunner = (args) =>
			args.some((a) => a.endsWith('/sub_issues'))
				? Promise.resolve(failed('gh: Server Error (HTTP 502)'))
				: github.gh(args);
		const t = new GitHubTracker(
			'o/r',
			refusing,
			DEFAULT_SIGNAL_NAMES,
			undefined,
			undefined,
			undefined,
			undefined,
			'owner'
		);
		const sweep = github.issue({ ...go('The Sweep'), body: '**Repos:** other', labels: [] });
		await expect(
			t.createFeatureUnder(String(sweep), {
				title: 'Use the logger: other',
				body: '**Repo:** other\n\nb'
			})
		).rejects.toThrow(/opened o\/other#1 but could not make it a sub-issue of #1 \(.*HTTP 502.*\)/);
		expect(other.seen(1).title).toBe('Use the logger: other');
	});

	it("refuses an id of another owner's repo", async () => {
		const { t } = owned();
		await expect(t.feature('p/x#1')).rejects.toThrow(
			/an issue of p, and this run reads the repos of o alone/
		);
	});

	it('reads a qualified id as no issue number with reach "repo"', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const t = new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES);
		await expect(t.feature('o/other#1')).rejects.toThrow(/is no GitHub issue number/);
	});
});

describe('GitHubTracker standing', () => {
	it('says a closed issue is closed, and says nothing of an open one', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const id = String(
			github.issue({ title: 'One', body: '', state: 'open', labels: [], assignees: [] })
		);
		const t = tracker(github.gh);
		expect((await t.standing(id)).closed).toBeUndefined();
		github.close(Number(id));
		expect((await t.standing(id)).closed).toBe(true);
	});
});

describe('GitHubTracker readMany', () => {
	const issue = (title: string, labels: string[] = [], assignees: string[] = []) => ({
		title,
		body: `${title}'s body`,
		state: 'open' as const,
		labels,
		assignees
	});
	// #1 a Feature of Tickets #2, blocked by lone issue #4, and #3, closed; #4 needs info and waits on #5, closed; comments on #1 by Ann and Bob, a writer
	const world = () => {
		const github = new FakeGitHub('o/r', 'ann');
		const feature = github.issue(issue('Saved filters', ['factory-go'], ['ann']));
		const model = github.issue(issue('Model', ['ready-for-agent']));
		const view = github.issue(issue('View'));
		const lone = github.issue(issue('Audit log', ['needs-info'], ['ann', 'bob']));
		const done = github.issue(issue('Old'));
		github.addSubIssue(feature, model);
		github.addSubIssue(feature, view);
		github.close(view);
		github.block(model, lone);
		github.block(lone, done);
		github.close(done);
		github.grant('bob', 'write');
		github.say(feature, 'ann', 'Mine.');
		github.say(feature, 'bob', 'Theirs.');
		return { github, t: new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES) };
	};

	// what reading the issue alone gives, its Tickets in outline
	const alone = async (t: GitHubTracker, id: string) => ({
		feature: await t.feature(id),
		standing: await t.standing(id),
		comments: await t.comments(id),
		tickets: (await t.tickets(id)).map(({ id: ticket, title, open, blockedBy }) => ({
			id: ticket,
			title,
			open,
			blockedBy
		})),
		featureOf: (await t.featureOf(id))?.id ?? null
	});

	const graphql = (github: FakeGitHub) => github.calls.filter((c) => c.path === 'graphql');

	it('gives each issue what reading it alone gives, in one query and one for the blockers', async () => {
		const { github, t } = world();
		const ids = ['1', '2', '3', '4', '5'];
		const many = await t.readMany(ids, { comments: true, tickets: true, featureOf: true });
		expect(graphql(github)).toHaveLength(2);
		for (const id of ids) expect(many.get(id)).toEqual(await alone(t, id));
	});

	it('reads only what it is asked for beside the Feature and its Standing, in one query', async () => {
		const { github, t } = world();
		const many = await t.readMany(['1', '4'], {});
		expect(graphql(github)).toHaveLength(1);
		expect(many.get('4')).toEqual({
			feature: await t.feature('4'),
			standing: await t.standing('4')
		});
	});

	it('gives the state of an issue as `openItems` lists it, with its open Tickets, in the same query', async () => {
		const { github, t } = world();
		const planned = github.issue({ ...issue('Planned', ['bug']), milestone: 'Stability' });
		const listed = await t.openItems();
		const from = graphql(github).length;
		const many = await t.readMany(['1', '4', String(planned)], { state: true });
		expect(graphql(github)).toHaveLength(from + 1);
		for (const id of ['1', '4', String(planned)]) {
			const item = listed.find((i) => i.id === id);
			expect(many.get(id)?.state).toEqual({
				updatedAt: item?.updatedAt,
				labels: item?.labels,
				milestone: item?.milestone,
				tickets: listed
					.filter((i) => i.parent === id)
					.map((i) => ({ id: i.id, updatedAt: i.updatedAt }))
			});
		}
		expect(many.get('1')?.state?.tickets.map((k) => k.id)).toEqual(['2']);
		// asked with the Tickets, both parts come whole
		const both = await t.readMany(['1'], { state: true, tickets: true });
		expect(both.get('1')?.state).toEqual(many.get('1')?.state);
		expect(both.get('1')?.tickets).toHaveLength(2);
	});

	it('leaves out an issue GitHub has none of, a pull request and an id of no issue, and reads the rest', async () => {
		const { github, t } = world();
		await github.gh(['api', '-X', 'POST', 'repos/o/r/pulls', '-f', 'title=P', '-f', 'head=x']);
		const pull = String(Math.max(...github.numbers()));
		const many = await t.readMany(['1', '99', pull, 'o/x#1'], {});
		expect([...many.keys()]).toEqual(['1']);
	});

	it('reads 50 issues to a query', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const ids = Array.from({ length: 51 }, (_, i) => String(github.issue(issue(`F${String(i)}`))));
		const t = new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES);
		expect((await t.readMany(ids, {})).size).toBe(51);
		expect(graphql(github)).toHaveLength(2);
	});

	it('fails when GitHub answers none', async () => {
		const { github, t } = world();
		github.signOut();
		await expect(t.readMany(['1'], {})).rejects.toThrow(GitHubFailure);
	});

	it("names a Nightjar App's bot as REST and `me` do, though GraphQL leaves out its [bot]", async () => {
		const BOT = 'nightjar-ann[bot]';
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(issue('One'));
		github.say(n, BOT, 'From the App.');
		const t = new GitHubTracker('o/r', github.gh, DEFAULT_SIGNAL_NAMES);
		const many = await t.readMany([String(n)], { comments: true });
		expect(many.get(String(n))?.comments?.map((c) => c.author)).toEqual([BOT]);
	});

	it('names a Ticket of another repo of the owner as `tickets` does, with reach "owner"', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const other = github.other('o/other');
		const feature = github.issue(issue('Home'));
		const away = other.issue(issue('Away'));
		github.addSubIssue(feature, away, other);
		const t = new GitHubTracker(
			'o/r',
			github.gh,
			DEFAULT_SIGNAL_NAMES,
			undefined,
			undefined,
			undefined,
			undefined,
			'owner'
		);
		const many = await t.readMany([String(feature)], { tickets: true });
		expect(many.get(String(feature))?.tickets).toEqual([
			{ id: 'o/other#1', title: 'Away', open: true, blockedBy: [] }
		]);
	});
});

describe('GitHubTracker openItems', () => {
	const issue = (title: string) => ({
		title,
		body: null,
		state: 'open' as const,
		labels: [],
		assignees: []
	});

	it('reads every comment of an issue with more than a hundred, the last as the first', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(issue('Long talk'));
		for (let i = 1; i <= 130; i += 1) github.say(n, 'eve', `comment ${String(i)}`);
		const [read] = await tracker(github.gh).openItems();
		expect(read?.comments).toHaveLength(130);
		expect(read?.comments.at(-1)?.body).toBe('comment 130');
	});

	it('leaves out a pull request, and lists more issues than a page holds', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		for (let i = 1; i <= 120; i += 1) github.issue(issue(`Issue ${String(i)}`));
		await github.gh(['api', '-X', 'POST', 'repos/o/r/pulls', '-f', 'title=P', '-f', 'head=x']);
		const items = await tracker(github.gh).openItems();
		expect(items).toHaveLength(120);
		expect(items.at(-1)?.title).toBe('Issue 120');
	});

	it('trusts no issue of an account since deleted', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		github.issue({ ...issue('Old'), author: null });
		expect(await tracker(github.gh).openItems()).toMatchObject([{ author: '', trusted: false }]);
	});

	it('fails rather than say an issue has no comments when GitHub does not give them', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(issue('One'));
		github.say(n, 'eve', 'Two ideas here are not built.');
		const refusing: GhRunner = (args) =>
			args.includes('graphql') || args.some((a) => a.includes('/comments'))
				? Promise.resolve(failed('gh: Server Error (HTTP 502)'))
				: github.gh(args);
		await expect(tracker(refusing).openItems()).rejects.toThrow(GitHubFailure);
	});

	it('reads the issues of every repo of the owner with reach "owner", and names a parent in full where a number alone names another issue', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const other = github.other('o/other');
		github.issue(issue('Unrelated'));
		const parent = other.issue(issue('Parent'));
		const child = github.issue(issue('Child'));
		other.addSubIssue(parent, child, github);
		const reaching = (reach: 'repo' | 'owner') =>
			new GitHubTracker(
				'o/r',
				github.gh,
				DEFAULT_SIGNAL_NAMES,
				undefined,
				undefined,
				undefined,
				undefined,
				reach
			);
		const links = async (reach: 'repo' | 'owner') =>
			(await reaching(reach).openItems()).map((i) => [i.id, i.parent]);
		expect(await links('repo')).toEqual([
			['1', null],
			['2', 'o/other#1']
		]);
		expect(await links('owner')).toEqual(
			expect.arrayContaining([
				['1', null],
				['2', 'o/other#1'],
				['o/other#1', null]
			])
		);
	});
});

describe('GitHubTracker goGivenBy', () => {
	const open = (labels: string[] = []) => ({
		title: 'A Ticket',
		body: null,
		state: 'open' as const,
		labels,
		assignees: []
	});

	it('names the login that last put the Go label on the issue, from the issue’s events', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(open());
		github.labeled(n, 'ready-for-agent', 'bea');
		github.labeled(n, 'factory-go', 'cat');
		const t = tracker(github.gh);
		expect(await t.goGivenBy(String(n))).toBe('cat');
		// a person puts it on again after it came off: the latest counts
		await t.removeSignal(String(n), 'go');
		github.labeled(n, 'factory-go', 'dan');
		expect(await t.goGivenBy(String(n))).toBe('dan');
	});

	it('names the signed-in login for a Go the run itself put on', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(open());
		const t = tracker(github.gh);
		await t.addSignal(String(n), 'go');
		expect(await t.goGivenBy(String(n))).toBe('ann');
	});

	it('answers null for a Go no event names, such as a label the issue was opened with', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(open(['factory-go']));
		expect(await tracker(github.gh).goGivenBy(String(n))).toBeNull();
	});

	it('reads the Go by the name factory.json gives it, in any case', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(open());
		github.labeled(n, 'Ship-It', 'cat');
		expect(await tracker(github.gh, MINE).goGivenBy(String(n))).toBe('cat');
	});

	it('makes no write', async () => {
		const github = new FakeGitHub('o/r', 'ann');
		const n = github.issue(open());
		github.labeled(n, 'factory-go', 'cat');
		await tracker(github.gh).goGivenBy(String(n));
		expect(github.calls.filter((c) => c.method !== 'GET')).toEqual([]);
	});
});
