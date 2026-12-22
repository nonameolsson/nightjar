// What the Tracker and the Code host say of a Feature, read through the interfaces alone over the fake Tracker and Code host; the Case file they end up in is src/diagnose-command.spec.ts.
import { describe, expect, it } from 'vitest';
import { NIGHTJAR_COMMENTS, readRemote, type Remote } from './case-file-remote.js';
import type { CodeHost } from './code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { FakeTracker } from './fakes/tracker.js';
import { FOOTER } from './fakes/footer.js';
import { STATUS_MARKER, type Tracker } from './tracker.js';

const feature = () =>
	new FakeTracker('ann')
		.add({ id: '1', title: 'One thing', children: ['2', '3'], assignees: ['ann'], signals: ['go'] })
		.add({ id: '2', title: 'First', signals: ['ready'] })
		.add({ id: '3', title: 'Second', signals: ['ready'], blockedBy: ['2'] });

const reads = { feature: '1', branch: 'factory/1-one-thing', builtHere: null } as const;

const hosts = (tracker: Tracker, codeHost: CodeHost): Remote => ({
	kind: 'hosts',
	tracker,
	codeHost
});

describe('readRemote', () => {
	it('makes no call offline, and says each side was left unread', async () => {
		const got = await readRemote({ kind: 'offline' }, reads);

		expect(got).toEqual({ tracker: { kind: 'offline' }, codeHost: { kind: 'offline' } });
	});

	it('gives the reason both sides could not be read when there are no Adapters', async () => {
		const got = await readRemote({ kind: 'failed', reason: 'no factory.json' }, reads);

		expect(got.tracker).toEqual({ kind: 'failed', reason: 'no factory.json' });
		expect(got.codeHost).toEqual({ kind: 'failed', reason: 'no factory.json' });
	});

	it('reads each part apart, so a part that fails does not take the others with it', async () => {
		const tracker = feature();
		const broken: Tracker = {
			me: () => tracker.me(),
			assignedFeatures: (p) => tracker.assignedFeatures(p),
			feature: (id) => tracker.feature(id),
			standing: (id) => tracker.standing(id),
			tickets: (id) => tracker.tickets(id),
			comments: () => Promise.reject(new Error('the comments are down')),
			addSignal: (id, s) => tracker.addSignal(id, s),
			removeSignal: (id, s) => tracker.removeSignal(id, s),
			comment: (id, body) => tracker.comment(id, body),
			reference: (id) => tracker.reference(id)
		};

		const got = await readRemote(hosts(broken, new FakeCodeHost()), reads);

		if (got.tracker.kind !== 'read') throw new Error('the Tracker was not read');
		expect(got.tracker.value.comments).toEqual({ kind: 'failed', reason: 'the comments are down' });
		expect(got.tracker.value.standing.kind).toBe('read');
		expect(got.tracker.value.tickets.kind).toBe('read');
	});

	it('tells the Status note and Nightjar’s latest comments from people’s, by the marks Nightjar writes', async () => {
		const tracker = feature();
		tracker.say('1', {
			author: 'ann',
			body: `${STATUS_MARKER}\n**Building**: on it${FOOTER}`,
			trusted: true
		});
		for (let i = 1; i <= NIGHTJAR_COMMENTS + 2; i += 1) {
			tracker.say('1', { author: 'ann', body: `hand-back ${String(i)}${FOOTER}`, trusted: true });
		}
		tracker.say('1', { author: 'bob', body: 'why?', trusted: false });
		// a person quoting the footer mid-comment is no comment of Nightjar's
		tracker.say('1', { author: 'bob', body: `see _Built by Nightjar._ above`, trusted: false });

		const got = await readRemote(hosts(tracker, new FakeCodeHost()), reads);

		if (got.tracker.kind !== 'read') throw new Error('the Tracker was not read');
		const comments = got.tracker.value.comments;
		if (comments.kind !== 'read') throw new Error('the comments were not read');
		expect(comments.value.note?.body).toContain('**Building**: on it');
		expect(comments.value.nightjar.map((c) => c.body.split('\n')[0])).toEqual([
			'hand-back 7',
			'hand-back 6',
			'hand-back 5',
			'hand-back 4',
			'hand-back 3'
		]);
		expect(comments.value.nightjarTotal).toBe(NIGHTJAR_COMMENTS + 2);
		expect(comments.value.people).toBe(2);
		// a FakeTracker keeps a Status note, so the Case file says there is one to read
		expect(comments.value.writesNote).toBe(true);
	});

	it('works out the branch from the Feature’s title when no Build named one, and finds its pull request', async () => {
		const host = new FakeCodeHost();
		const pull = await host.createDraft({
			title: 'One thing',
			head: 'factory/1-one-thing',
			base: 'main',
			body: ''
		});

		const got = await readRemote(hosts(feature(), host), { ...reads, branch: null });

		if (got.codeHost.kind !== 'read' || got.codeHost.value.pull.kind !== 'read') {
			throw new Error('the Code host was not read');
		}
		expect(got.codeHost.value.branch).toBe('factory/1-one-thing');
		expect(got.codeHost.value.pull.value?.pull).toEqual(pull);
	});

	it('flags each Ticket by whether a commit of the branch built it, and says unknown when nothing could say', async () => {
		const bare: CodeHost = {
			push: () => Promise.resolve(),
			openPull: () => Promise.resolve(null),
			createDraft: () => Promise.reject(new Error('not asked')),
			editBody: () => Promise.resolve(),
			placeReferences: () => Promise.resolve(),
			comment: () => Promise.resolve()
		};
		const commits = async (builtHere: readonly string[] | null) => {
			const got = await readRemote(hosts(feature(), bare), { ...reads, builtHere });
			if (got.tracker.kind !== 'read' || got.tracker.value.tickets.kind !== 'read') {
				throw new Error('the Tickets were not read');
			}
			return got.tracker.value.tickets.value.map((t) => [t.ticket.id, t.commit]);
		};

		expect(await commits(['2'])).toEqual([
			['2', 'yes'],
			['3', 'no']
		]);
		// no pull request to read commits from, and git here could not say
		expect(await commits(null)).toEqual([
			['2', 'unknown'],
			['3', 'unknown']
		]);
	});
});
