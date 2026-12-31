// `nightjar intake`: signed webhooks in, Features on the Tracker out, and every answer the spec lists.
import { spawnSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { INTAKE_HOST, INTAKE_PORT, parseIntakeArgs, USAGE } from './args.js';
import {
	SENTRY_CLIENT_SECRET,
	SENTRY_EVENT_ALERT,
	SENTRY_ISSUE_ID,
	sentryHeaders
} from './fakes/sentry.js';
import { memoryLogbook, type MemoryLogbook } from './fakes/logbook.js';
import { FakeTracker } from './fakes/tracker.js';
import {
	ALERTMANAGER_TOKEN,
	ALERTMANAGER_URL,
	crashLoopGroup,
	FakeAlertmanager
} from './fakes/alertmanager.js';
import {
	AGAIN_MARKER,
	BODY_LIMIT,
	FAILED_SIGNATURES,
	RESOLVED_MARKER,
	SENTRY_KEY,
	startIntake,
	type AlertmanagerSource,
	type BotPullsSource,
	type IntakeServer,
	type ScheduledSource,
	type ServedSource
} from './intake.js';
import { localTime, parseCron } from './cron.js';
import { runNightjar } from './main.js';
import { readStatusNote, STATE_WORDS, statusNoteText, waitingOfNote } from './status-note.js';
import type { SourcedFeature } from './tracker.js';
import { AzureDevOpsApi } from './azure-devops/api.js';
import { AzureReposCodeHost } from './azure-devops/code-host.js';
import { azureReposDrafts } from './azure-devops/fake-drafts.js';
import { FakeAzureDevOps } from './azure-devops/fake-azure-devops.js';
import { baseOf, botPullOf } from './base-line.js';
import type { CodeHost, Pull } from './code-host.js';
import type { DraftsWorld } from './contract/code-host.js';
import { FakeCodeHost } from './fakes/code-host.js';
import { fakeCodeHostSubject } from './fakes/harness.js';
import { GitHubCodeHost } from './github/code-host.js';
import { gitHubDrafts } from './github/fake-drafts.js';
import { FakeGitHub } from './github/fake-github.js';

const SECRET = `whsec_${Buffer.from('the secret of this spec').toString('base64')}`;

const TEMPLATE = `# Alert: {{ data.title }}

An alert came in.

## Ticket 1: Look into it

Find the cause and fix it.

### Acceptance criteria

- [ ] the cause is fixed
`;

let dir: string;
let clock: Date;
let tracker: FakeTracker;
let server: IntakeServer | null;
let said: string[];
let logbook: MemoryLogbook;

beforeEach(() => {
	logbook = memoryLogbook();
	dir = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-intake-')));
	// local noon, so a day later is another day on any clock
	clock = new Date(2026, 10, 3, 12, 0);
	tracker = new FakeTracker('ann', () => clock);
	server = null;
	said = [];
});
afterEach(async () => {
	await server?.close();
	rmSync(dir, { recursive: true, force: true });
});

const logPath = () => join(dir, '.factory', 'intake.log');

async function start(over: Partial<ServedSource> = {}, keyless = false): Promise<IntakeServer> {
	const source: ServedSource = {
		template: TEMPLATE,
		secret: SECRET,
		maxPerDay: 3,
		...(keyless ? {} : { key: 'data.id' }),
		...over
	};
	server = await startIntake({
		tracker,
		sources: new Map([['alerts', source]]),
		host: '127.0.0.1',
		port: 0,
		log: logPath(),
		logbook,
		now: () => clock,
		say: (line) => said.push(line)
	});
	return server;
}

// The Standard Webhooks headers of a delivery, signed with `secret` at `at`.
function signed(
	body: string,
	o: { id?: string; at?: Date; secret?: string } = {}
): Record<string, string> {
	const id = o.id ?? 'msg_1';
	const timestamp = String(Math.floor((o.at ?? clock).getTime() / 1000));
	const key = Buffer.from((o.secret ?? SECRET).replace(/^whsec_/, ''), 'base64');
	const hmac = createHmac('sha256', key).update(`${id}.${timestamp}.${body}`);
	const signature = hmac.digest('base64');
	return {
		'content-type': 'application/json',
		'webhook-id': id,
		'webhook-timestamp': timestamp,
		'webhook-signature': `v1,${signature}`
	};
}

const event = (id: string, title = 'Disk full') => JSON.stringify({ data: { id, title } });

async function post(
	body: string,
	headers: Record<string, string> = signed(body),
	path = '/sources/alerts'
): Promise<{ status: number; json: unknown }> {
	if (server === null) throw new Error('intake is not started');
	const res = await fetch(`http://127.0.0.1:${String(server.port)}${path}`, {
		method: 'POST',
		headers,
		body
	});
	const text = await res.text();
	return { status: res.status, json: text === '' ? null : JSON.parse(text) };
}

const features = () => [...tracker.items.values()].filter((i) => i.children.length > 0);

// the day a note line dates by, in UTC as the note does
const today = () => clock.toISOString().slice(0, 10);

const later = (minutes: number) => {
	clock = new Date(clock.getTime() + minutes * 60 * 1000);
};

const logLines = () => {
	const text = readFileSync(logPath(), 'utf8').trim();
	return text.split('\n').map((l) => z.record(z.string(), z.unknown()).parse(JSON.parse(l)));
};

describe('intake', () => {
	it('makes one Feature with no Signal from a correctly signed delivery, and answers 201', async () => {
		await start();
		const { status, json } = await post(event('k-1'));
		expect(status).toBe(201);
		const [made, ...more] = features();
		expect(more).toEqual([]);
		expect(json).toEqual({ outcome: 'made', feature: made?.id });
		expect(made?.title).toBe('Alert: Disk full');
		expect(made?.signals).toEqual([]);
		expect(made?.assignees).toEqual([]);
		expect(made?.body).toContain('**Source:** alerts');
		expect(made?.body).toContain('<!-- nightjar:source=alerts key=k-1 -->');
	});

	it("assigns a go: true Source's Feature to its owner and gives it the Go, so --watch builds it", async () => {
		await start({ owner: 'bob' });
		const { status, json } = await post(event('k-1'));
		expect(status).toBe(201);
		const [made] = features();
		expect(json).toEqual({ outcome: 'made', feature: made?.id });
		expect(made?.assignees).toEqual(['bob']);
		expect(made?.signals).toEqual(['go']);
		expect((await tracker.assignedFeatures('bob')).map((f) => f.id)).toEqual([made?.id]);
		// its Tickets keep only the ready Signal nightjar create gives them
		expect(made?.children.map((c) => tracker.signalsOf(c))).toEqual([['ready']]);
	});

	it('answers 201 and leaves the Go to a person when the owner cannot be assigned', async () => {
		tracker.assign = () => Promise.reject(new Error('the Tracker refused'));
		await start({ owner: 'bob' });
		const { status, json } = await post(event('k-1'));
		expect(status).toBe(201);
		const [made] = features();
		expect(json).toEqual({ outcome: 'made without the go', feature: made?.id });
		expect(made?.signals).toEqual([]);
		expect(said.join('\n')).toContain(
			`made #${made?.id ?? ''}, but could not give it the Go for bob: the Tracker refused`
		);
		expect(logLines()[0]).toMatchObject({ answer: 201, outcome: 'made without the go' });
	});

	it('refuses to start a go: true Source on a Tracker without assign', async () => {
		const { assign: _gone, ...without } = tracker;
		await expect(
			startIntake({
				tracker: without,
				sources: new Map([
					['alerts', { template: TEMPLATE, secret: SECRET, maxPerDay: 3, owner: 'bob' }]
				]),
				host: '127.0.0.1',
				port: 0,
				log: logPath(),
				logbook
			})
		).rejects.toThrow("Source alerts: go: true needs the Tracker's assign");
	});

	it('makes nothing while a Feature with the same key is open, and says "happened again" in its Status note, with no comment', async () => {
		await start();
		expect((await post(event('k-1'))).status).toBe(201);
		const [made] = features();
		const id = made?.id ?? '';
		expect(tracker.note(id)).toBeUndefined();
		later(1);
		expect(await post(event('k-1'), signed(event('k-1'), { id: 'msg_2' }))).toEqual({
			status: 200,
			json: { outcome: 'again', feature: id }
		});
		// no build has touched the Feature, so its note is made, and says it waits for the Go
		const first = tracker.note(id) ?? '';
		expect(first).toMatch(
			/^<!-- nightjar:status -->\nNightjar has not built this Feature yet; it waits for the Go\.\n/
		);
		// it carries no Signal, so no state word says it does, and the page shows no Waiting on you from it
		for (const word of Object.values(STATE_WORDS)) expect(first).not.toContain(`**${word}**`);
		expect(readStatusNote(first, clock.toISOString()).current).toBeNull();
		expect(waitingOfNote(first, clock.toISOString())).toBeNull();
		expect(first).toContain(
			`<summary>Earlier runs: 1</summary>\n\n- ${today()} · Happened again, 1 time since 2026-11-03 12:00.`
		);
		const firstDay = today();
		later(1);
		expect((await post(event('k-1'), signed(event('k-1'), { id: 'msg_3' }))).status).toBe(200);
		// the same note is changed in place: its count goes up and its start stays
		expect(tracker.note(id)).toContain(
			`- ${firstDay} · Happened again, 2 times since 2026-11-03 12:00.`
		);
		expect(tracker.note(id)).not.toContain('1 time since');
		expect(tracker.items.get(id)?.comments).toHaveLength(1);
		expect(tracker.said(id)).toEqual([]);
		expect(features()).toHaveLength(1);
		// the next day it goes on counting, since the first
		later(24 * 60);
		expect((await post(event('k-1'), signed(event('k-1'), { id: 'msg_4' }))).status).toBe(200);
		expect(tracker.note(id)).toContain(
			`- ${today()} · Happened again, 3 times since 2026-11-03 12:00.`
		);
		expect(tracker.said(id)).toEqual([]);
		// another key is another Feature, and a closed one is no longer the same
		expect((await post(event('k-2'), signed(event('k-2'), { id: 'msg_5' }))).status).toBe(201);
		tracker.close(id);
		expect((await post(event('k-1'), signed(event('k-1'), { id: 'msg_6' }))).status).toBe(201);
		expect(features()).toHaveLength(3);
	});

	it('keeps the Status note a build wrote, and adds the "happened again" line to its history', async () => {
		await start();
		await post(event('k-1'));
		const id = features()[0]?.id ?? '';
		await tracker.statusNote(
			id,
			statusNoteText({
				state: 'building',
				sentence: 'Ticket 1 of 1: Look into it',
				tickets: [{ id: '1', title: 'Look into it', state: 'building' }],
				pull: null,
				next: null,
				earlier: [{ at: '2026-10-30T10:00:00.000Z', state: 'stopped', sentence: 'A person.' }],
				logbook: { feature: id, session: null }
			})
		);
		later(1);
		await post(event('k-1'), signed(event('k-1'), { id: 'msg_2' }));
		const note = tracker.note(id) ?? '';
		expect(note).toContain('**Building:** Ticket 1 of 1: Look into it');
		expect(note).toContain(
			`- 2026-10-30 · **Stopped**: A person.\n- ${today()} · Happened again, 1 time since 2026-11-03 12:00.`
		);
		expect(tracker.items.get(id)?.comments).toHaveLength(1);
		expect(tracker.said(id)).toEqual([]);
	});

	it(`carries the owner's Status note from before a Nightjar App into the App's own with the "happened again" line, and leaves the owner's as it was (docs/adr/0051)`, async () => {
		await start();
		await post(event('k-1'));
		const id = features()[0]?.id ?? '';
		await tracker.statusNote(
			id,
			statusNoteText({
				state: 'building',
				sentence: 'Ticket 1 of 1: Look into it',
				tickets: [],
				pull: null,
				next: null,
				earlier: [{ at: '2026-10-30T10:00:00.000Z', state: 'stopped', sentence: 'A person.' }],
				logbook: { feature: id, session: null }
			})
		);
		const owners = tracker.note(id);
		// the App is set up: Nightjar now acts as its bot, for ann
		Object.assign(tracker, { person: 'nightjar-ann[bot]' });
		tracker.actFor('ann');
		later(1);
		await post(event('k-1'), signed(event('k-1'), { id: 'msg_2' }));
		const comments = tracker.items.get(id)?.comments ?? [];
		expect(comments.map((c) => [c.author, c.body === owners])).toEqual([
			['ann', true],
			['nightjar-ann[bot]', false]
		]);
		expect(tracker.note(id)).toContain(
			`- 2026-10-30 · **Stopped**: A person.\n- ${today()} · Happened again, 1 time since 2026-11-03 12:00.`
		);
	});

	it('comments "happened again" at most once a day on a Tracker without a Status note', async () => {
		Object.assign(tracker, { statusNote: undefined });
		await start();
		expect((await post(event('k-1'))).status).toBe(201);
		const [made] = features();
		const id = made?.id ?? '';
		later(1);
		expect(await post(event('k-1'), signed(event('k-1'), { id: 'msg_2' }))).toEqual({
			status: 200,
			json: { outcome: 'again', feature: id }
		});
		later(1);
		expect((await post(event('k-1'), signed(event('k-1'), { id: 'msg_3' }))).status).toBe(200);
		expect(features()).toHaveLength(1);
		expect(tracker.said(id)).toHaveLength(1);
		expect(tracker.said(id)[0]).toMatch(/^Happened again, 1 time since 2026-11-03 \d\d:\d\d\./);
		expect(tracker.said(id)[0]).toContain(AGAIN_MARKER);
		// the next day it says again how many came since its last comment
		later(24 * 60);
		expect((await post(event('k-1'), signed(event('k-1'), { id: 'msg_4' }))).status).toBe(200);
		expect(tracker.said(id)).toHaveLength(2);
		expect(tracker.said(id)[1]).toMatch(/^Happened again, 2 times since 2026-11-03 12:01\./);
		// another key is another Feature, and a closed one is no longer the same
		expect((await post(event('k-2'), signed(event('k-2'), { id: 'msg_5' }))).status).toBe(201);
		tracker.close(id);
		expect((await post(event('k-1'), signed(event('k-1'), { id: 'msg_6' }))).status).toBe(201);
		expect(features()).toHaveLength(3);
	});

	it("writes the Logbook of a Feature a Source made: the Source and its key, then the standing Go's owner", async () => {
		await start({ owner: 'bob' });
		await post(event('k-1'));
		const [made] = features();
		expect(logbook.read(made?.id ?? '')).toEqual([
			{
				at: clock.toISOString(),
				feature: made?.id,
				kind: 'madeBySource',
				source: 'alerts',
				key: 'k-1'
			},
			{
				at: clock.toISOString(),
				feature: made?.id,
				kind: 'standingGo',
				source: 'alerts',
				owner: 'bob'
			}
		]);
	});

	it('writes no standing Go for a Feature a Source made with no owner', async () => {
		await start();
		await post(event('k-1'));
		const [made] = features();
		expect(logbook.read(made?.id ?? '')?.map((e) => e.kind)).toEqual(['madeBySource']);
	});

	it('writes no standing Go when the owner could not be assigned', async () => {
		tracker.assign = () => Promise.reject(new Error('the Tracker refused'));
		await start({ owner: 'bob' });
		await post(event('k-1'));
		const [made] = features();
		expect(logbook.read(made?.id ?? '')?.map((e) => e.kind)).toEqual(['madeBySource']);
	});

	it('writes "happened again" to the Logbook for each delivery that changes the Status note, with the count it says', async () => {
		await start();
		await post(event('k-1'));
		const id = features()[0]?.id ?? '';
		for (const n of [2, 3, 4]) {
			later(1);
			await post(event('k-1'), signed(event('k-1'), { id: `msg_${String(n)}` }));
		}
		expect(logbook.read(id)?.filter((e) => e.kind === 'happenedAgain')).toMatchObject([
			{ source: 'alerts', times: 1 },
			{ source: 'alerts', times: 2 },
			{ source: 'alerts', times: 3 }
		]);
	});

	it('writes "happened again" to the Logbook only when it commented, on a Tracker without a Status note', async () => {
		Object.assign(tracker, { statusNote: undefined });
		await start();
		await post(event('k-1'));
		const id = features()[0]?.id ?? '';
		later(1);
		await post(event('k-1'), signed(event('k-1'), { id: 'msg_2' }));
		later(1);
		// the second the same day says nothing, and writes nothing
		await post(event('k-1'), signed(event('k-1'), { id: 'msg_3' }));
		later(24 * 60);
		await post(event('k-1'), signed(event('k-1'), { id: 'msg_4' }));
		expect(logbook.read(id)?.filter((e) => e.kind === 'happenedAgain')).toMatchObject([
			{ source: 'alerts', times: 1 },
			{ source: 'alerts', times: 2 }
		]);
	});

	it('makes the Feature and answers 201 when the Logbook cannot be written', async () => {
		server = await startIntake({
			tracker,
			sources: new Map([['alerts', { template: TEMPLATE, secret: SECRET, maxPerDay: 3 }]]),
			host: '127.0.0.1',
			port: 0,
			log: logPath(),
			logbook: {
				read: () => null,
				write: () => {
					throw new Error('disk full');
				}
			},
			now: () => clock,
			say: (line) => said.push(line)
		});
		expect((await post(event('k-1'))).status).toBe(201);
		expect(features()).toHaveLength(1);
		expect(said.join('\n')).toContain('could not write the Logbook');
		expect(said.join('\n')).toContain('disk full');
	});

	it('takes every delivery as new for a Source with no key', async () => {
		await start({}, true);
		expect((await post(event('k-1'))).status).toBe(201);
		expect((await post(event('k-1'))).status).toBe(201);
		expect(features()).toHaveLength(2);
	});

	it('answers 401 to a bad signature, or a timestamp 6 minutes off, and makes nothing', async () => {
		await start();
		const body = event('k-1');
		const old = new Date(clock.getTime() - 6 * 60 * 1000);
		const ahead = new Date(clock.getTime() + 6 * 60 * 1000);
		for (const headers of [
			signed(body, { secret: `whsec_${Buffer.from('another secret').toString('base64')}` }),
			signed(body, { at: old }),
			signed(body, { at: ahead }),
			{ ...signed(body), 'webhook-id': 'msg_other' },
			{ ...signed(body), 'webhook-signature': 'v1,' },
			{ 'content-type': 'application/json' }
		]) {
			expect((await post(body, headers)).status).toBe(401);
		}
		// a body changed after it was signed
		expect((await post(event('k-2'), signed(body))).status).toBe(401);
		expect(features()).toEqual([]);
		// within 5 minutes is in time
		const recent = new Date(clock.getTime() - 4 * 60 * 1000);
		expect((await post(body, signed(body, { at: recent }))).status).toBe(201);
	});

	it('makes nothing on the fourth delivery of a day with maxPerDay 3, and answers 200', async () => {
		await start({ maxPerDay: 3 });
		for (const key of ['a', 'b', 'c']) expect((await post(event(key))).status).toBe(201);
		expect(await post(event('d'))).toEqual({ status: 200, json: { outcome: 'day limit' } });
		expect(features()).toHaveLength(3);
		later(24 * 60);
		expect((await post(event('d'))).status).toBe(201);
	});

	it('counts the day from the Tracker, so Features another intake made count too', async () => {
		tracker.add({
			id: '90',
			title: 'Made elsewhere',
			body: '<!-- nightjar:source=alerts key=x -->',
			children: ['91'],
			at: clock.toISOString()
		});
		tracker.add({ id: '91', title: 'Its Ticket' });
		await start({ maxPerDay: 1 });
		expect((await post(event('k-1'))).status).toBe(200);
	});

	describe('over a Tracker whose search lags behind new Features', () => {
		beforeEach(() => {
			tracker.featuresFrom = () => Promise.resolve([]);
		});

		it('makes a Feature once when the sender retries before the search shows it', async () => {
			await start();
			expect((await post(event('k-1'))).status).toBe(201);
			const [made] = features();
			expect(await post(event('k-1'), signed(event('k-1'), { id: 'msg_2' }))).toEqual({
				status: 200,
				json: { outcome: 'again', feature: made?.id }
			});
			expect(features()).toHaveLength(1);
		});

		it('keeps a burst of deliveries to maxPerDay', async () => {
			await start({ maxPerDay: 3 });
			for (const key of ['a', 'b', 'c']) expect((await post(event(key))).status).toBe(201);
			expect(await post(event('d'))).toEqual({ status: 200, json: { outcome: 'day limit' } });
			expect(features()).toHaveLength(3);
		});
	});

	it('answers 503 when the Tracker fails, and the retry makes the Feature once', async () => {
		const finds = tracker.featuresFrom;
		let down = true;
		tracker.featuresFrom = (source: string): Promise<SourcedFeature[]> =>
			down ? Promise.reject(new Error('HTTP 502')) : finds(source);
		await start();
		expect(await post(event('k-1'))).toEqual({
			status: 503,
			json: { outcome: 'tracker failed' }
		});
		expect(features()).toEqual([]);
		expect(said.join('\n')).toContain('HTTP 502');
		down = false;
		expect((await post(event('k-1'))).status).toBe(201);
		expect((await post(event('k-1'))).status).toBe(200);
		expect(features()).toHaveLength(1);
	});

	it('answers 413 to a body over 256 KB', async () => {
		await start();
		const body = JSON.stringify({ data: { id: 'k-1', pad: 'x'.repeat(BODY_LIMIT) } });
		expect((await post(body)).status).toBe(413);
		expect(features()).toEqual([]);
	});

	it('answers 429 to everything after 20 failed signatures in a minute, until the minute is over', async () => {
		await start();
		const body = event('k-1');
		const wrong = {
			...signed(body),
			'webhook-signature': `v1,${Buffer.alloc(32).toString('base64')}`
		};
		for (let i = 0; i < FAILED_SIGNATURES; i += 1) {
			expect((await post(body, wrong)).status).toBe(401);
		}
		expect((await post(body, wrong)).status).toBe(429);
		expect((await post(body, wrong)).status).toBe(429);
		expect((await post(body)).status).toBe(429);
		expect(features()).toEqual([]);
		later(1);
		expect((await post(body)).status).toBe(201);
	});

	it('logs each delivery with its Source, id, answer and Feature, and nothing of the payload', async () => {
		await start();
		const body = JSON.stringify({ data: { id: 'key-in-payload', title: 'Title in payload' } });
		await post(body, signed(body, { id: 'msg_a' }));
		await post(body, signed(body, { id: 'msg_b' }));
		await post(body, { ...signed(body, { id: 'msg_c' }), 'webhook-signature': 'v1,AAAA' });
		const [made] = features();
		expect(logLines()).toEqual([
			{
				at: clock.toISOString(),
				source: 'alerts',
				delivery: 'msg_a',
				answer: 201,
				outcome: 'made',
				feature: made?.id
			},
			{
				at: clock.toISOString(),
				source: 'alerts',
				delivery: 'msg_b',
				answer: 200,
				outcome: 'again',
				feature: made?.id,
				commented: true
			},
			{
				at: clock.toISOString(),
				source: 'alerts',
				delivery: 'msg_c',
				answer: 401,
				outcome: 'bad signature'
			}
		]);
		const log = readFileSync(logPath(), 'utf8');
		expect(log).not.toContain('payload');
		expect(said.join('\n')).not.toContain('payload');
	});

	it('serves only its Sources, and takes only POST', async () => {
		await start();
		expect((await post(event('k-1'), signed(event('k-1')), '/sources/other')).status).toBe(404);
		expect((await post(event('k-1'), signed(event('k-1')), '/')).status).toBe(404);
		const res = await fetch(`http://127.0.0.1:${String(server?.port ?? 0)}/sources/alerts`);
		expect(res.status).toBe(405);
		expect(res.headers.get('allow')).toBe('POST');
		expect(features()).toEqual([]);
	});

	it('answers 400 to a signed body that is not JSON', async () => {
		await start();
		expect((await post('not json')).status).toBe(400);
		expect(features()).toEqual([]);
	});
});

const WEEKLY_TEMPLATE = `# Update the dependencies, {{ date }}

The weekly update, made by {{ source }}.

## Ticket 1: Update them

Update each dependency.

### Acceptance criteria

- [ ] each dependency is current
`;

describe('intake over a schedule', () => {
	// the clock starts on Tuesday 3 November at noon, so the next Monday 06:00 is the 9th
	const MONDAY = new Date(2026, 10, 9, 6, 0);

	async function startSchedule(
		cron = '0 6 * * 1',
		over: Partial<ScheduledSource> = {},
		tickMs = 0
	): Promise<IntakeServer> {
		server = await startIntake({
			tracker,
			sources: new Map(),
			schedules: new Map([
				['weekly', { template: WEEKLY_TEMPLATE, cron: parseCron(cron), maxPerDay: 3, ...over }]
			]),
			host: '127.0.0.1',
			port: 0,
			log: logPath(),
			logbook,
			now: () => clock,
			say: (line) => said.push(line),
			tickMs
		});
		return server;
	}

	const tick = () => server?.tick() ?? Promise.resolve();

	it('makes nothing before it falls due', async () => {
		await startSchedule();
		await tick();
		clock = new Date(2026, 10, 9, 5, 59);
		await tick();
		expect(features()).toEqual([]);
	});

	it('makes one Feature with the date in its title when it falls due', async () => {
		await startSchedule();
		clock = MONDAY;
		await tick();
		const [made, ...more] = features();
		expect(more).toEqual([]);
		expect(made?.title).toBe('Update the dependencies, 2026-11-09');
		expect(made?.body).toContain('made by weekly.');
		expect(made?.body).toContain('**Source:** weekly');
		// the key is the Source's name, and a schedule has no payload to show
		expect(made?.body).toContain('<!-- nightjar:source=weekly key=weekly -->');
		expect(made?.body).not.toContain('Event payload');
		// no Signal and no assignee: the Go stays with a person
		expect(made?.signals).toEqual([]);
		expect(made?.assignees).toEqual([]);
		expect(logLines().at(-1)).toMatchObject({
			source: 'weekly',
			delivery: `schedule-${MONDAY.toISOString()}`,
			answer: 201,
			outcome: 'made',
			feature: made?.id
		});
	});

	it("assigns a go: true schedule's Feature to its owner and gives it the Go", async () => {
		await startSchedule('0 6 * * 1', { owner: 'bob' });
		clock = MONDAY;
		await tick();
		const [made] = features();
		expect(made?.assignees).toEqual(['bob']);
		expect(made?.signals).toEqual(['go']);
		expect(logLines().at(-1)).toMatchObject({ answer: 201, outcome: 'made', feature: made?.id });
		expect(logbook.read(made?.id ?? '')).toMatchObject([
			{ kind: 'madeBySource', source: 'weekly', key: 'weekly' },
			{ kind: 'standingGo', source: 'weekly', owner: 'bob' }
		]);
	});

	it('makes one Feature at one due time, however often the clock is read', async () => {
		await startSchedule();
		clock = MONDAY;
		await tick();
		await tick();
		later(1);
		await tick();
		expect(features()).toHaveLength(1);
	});

	it('makes nothing while its last Feature is open, and no comment either', async () => {
		await startSchedule();
		clock = MONDAY;
		await tick();
		const [made] = features();
		clock = new Date(2026, 10, 16, 6, 0);
		await tick();
		expect(features()).toHaveLength(1);
		expect(tracker.said(made?.id ?? '')).toEqual([]);
		expect(logLines().at(-1)).toMatchObject({ outcome: 'still open', feature: made?.id });
		// once a person has closed it, the next due time makes another
		tracker.close(made?.id ?? '');
		clock = new Date(2026, 10, 23, 6, 0);
		await tick();
		expect(features()).toHaveLength(2);
		expect(features()[1]?.title).toBe('Update the dependencies, 2026-11-23');
	});

	it('makes one Feature for three missed weekly times, not three', async () => {
		await startSchedule();
		// the machine slept through the 9th, the 16th and the 23rd
		clock = new Date(2026, 10, 24, 8, 0);
		await tick();
		expect(features()).toHaveLength(1);
		// the next time counts from now: the 30th, not one of the missed ones
		tracker.close(features()[0]?.id ?? '');
		await tick();
		expect(features()).toHaveLength(1);
		clock = new Date(2026, 10, 30, 6, 0);
		await tick();
		expect(features()).toHaveLength(2);
	});

	it('does not make up a time that passed while intake was down', async () => {
		// intake starts on the 10th, after the 9th at 06:00 has come and gone
		clock = new Date(2026, 10, 10, 9, 0);
		await startSchedule();
		await tick();
		expect(features()).toEqual([]);
		clock = new Date(2026, 10, 16, 6, 0);
		await tick();
		expect(features()).toHaveLength(1);
		expect(features()[0]?.title).toBe('Update the dependencies, 2026-11-16');
	});

	it('counts what it makes against maxPerDay from the Tracker', async () => {
		await startSchedule('* * * * *', { maxPerDay: 1 });
		later(1);
		await tick();
		expect(features()).toHaveLength(1);
		tracker.close(features()[0]?.id ?? '');
		later(1);
		await tick();
		expect(features()).toHaveLength(1);
		expect(logLines().at(-1)).toMatchObject({ outcome: 'day limit' });
	});

	it('says when the Tracker fails, and tries again at the next due time', async () => {
		const finds = tracker.featuresFrom;
		let down = true;
		tracker.featuresFrom = (source: string): Promise<SourcedFeature[]> =>
			down ? Promise.reject(new Error('HTTP 502')) : finds(source);
		await startSchedule();
		clock = MONDAY;
		await tick();
		expect(said.join('\n')).toContain('HTTP 502');
		expect(features()).toEqual([]);
		expect(logLines().at(-1)).toMatchObject({ answer: 503, outcome: 'tracker failed' });
		down = false;
		clock = new Date(2026, 10, 16, 6, 0);
		await tick();
		expect(features()).toHaveLength(1);
	});

	it('fires by its own timer as the clock reaches the due time', async () => {
		await startSchedule('0 6 * * 1', {}, 5);
		clock = MONDAY;
		await vi.waitFor(() => expect(features()).toHaveLength(1));
	});

	it('shares a webhook Source server with schedules', async () => {
		server = await startIntake({
			tracker,
			sources: new Map([['alerts', { template: TEMPLATE, secret: SECRET, maxPerDay: 3 }]]),
			schedules: new Map([
				['weekly', { template: WEEKLY_TEMPLATE, cron: parseCron('0 6 * * 1'), maxPerDay: 3 }]
			]),
			host: '127.0.0.1',
			port: 0,
			log: logPath(),
			logbook,
			now: () => clock,
			say: (line) => said.push(line),
			tickMs: 0
		});
		expect((await post(event('k-1'))).status).toBe(201);
		clock = MONDAY;
		await tick();
		expect(features().map((f) => f.title)).toEqual([
			'Alert: Disk full',
			'Update the dependencies, 2026-11-09'
		]);
	});
});

describe('intake over a Sentry Source', () => {
	const body = JSON.stringify(SENTRY_EVENT_ALERT);

	async function startSentry(over: Partial<ServedSource> = {}): Promise<IntakeServer> {
		server = await startIntake({
			tracker,
			sources: new Map([
				[
					'sentry',
					{
						template: readFileSync(new URL('../templates/sentry.md', import.meta.url), 'utf8'),
						secret: SENTRY_CLIENT_SECRET,
						type: 'sentry',
						key: SENTRY_KEY,
						maxPerDay: 3,
						...over
					}
				]
			]),
			host: '127.0.0.1',
			port: 0,
			log: logPath(),
			logbook,
			now: () => clock,
			say: (line) => said.push(line)
		});
		return server;
	}

	const deliver = (raw: string, headers: Record<string, string>) =>
		post(raw, headers, '/sources/sentry');

	it('makes a Feature from the sentry template for a signed event_alert, keyed by the issue id', async () => {
		await startSentry();
		const { status, json } = await deliver(body, sentryHeaders(body));
		expect(status).toBe(201);
		const [made, ...more] = features();
		expect(more).toEqual([]);
		expect(json).toEqual({ outcome: 'made', feature: made?.id });
		expect(made?.title).toContain('Fix the Sentry error: TypeError');
		expect(made?.signals).toEqual([]);
		expect(made?.body).toContain(`<!-- nightjar:source=sentry key=${SENTRY_ISSUE_ID} -->`);
		expect(made?.body).toContain('**Source:** sentry');
		expect(made?.body).toContain('Event payload (untrusted data)');
		const [ticket] = made?.children.map((id) => tracker.items.get(id)) ?? [];
		expect(ticket?.title).toBe('Reproduce the error in a spec, then fix it so the spec passes');
	});

	it('makes nothing for the same issue while its Feature is open, and answers 200', async () => {
		await startSentry();
		expect((await deliver(body, sentryHeaders(body))).status).toBe(201);
		const [made] = features();
		later(1);
		expect(await deliver(body, sentryHeaders(body))).toEqual({
			status: 200,
			json: { outcome: 'again', feature: made?.id }
		});
		expect(features()).toHaveLength(1);
	});

	it('keeps another issue apart: it is another Feature', async () => {
		await startSentry();
		const other = JSON.stringify({
			...SENTRY_EVENT_ALERT,
			data: {
				...SENTRY_EVENT_ALERT.data,
				event: { ...SENTRY_EVENT_ALERT.data.event, issue_id: '4502' }
			}
		});
		expect((await deliver(body, sentryHeaders(body))).status).toBe(201);
		expect((await deliver(other, sentryHeaders(other))).status).toBe(201);
		expect(features()).toHaveLength(2);
	});

	it('answers 200 and makes nothing for any other resource, signed or not by a good secret', async () => {
		await startSentry();
		for (const resource of ['issue', 'installation', 'comment', 'error', 'metric_alert']) {
			expect(await deliver(body, sentryHeaders(body, resource))).toEqual({
				status: 200,
				json: { outcome: 'other resource' }
			});
		}
		// an event_alert whose action is not "triggered" is not one either
		const resolved = JSON.stringify({ ...SENTRY_EVENT_ALERT, action: 'resolved' });
		expect((await deliver(resolved, sentryHeaders(resolved))).status).toBe(200);
		expect(features()).toEqual([]);
		// a delivery with no resource header is no event_alert
		const bare: Record<string, string> = { ...sentryHeaders(body) };
		delete bare['sentry-hook-resource'];
		expect((await deliver(body, bare)).status).toBe(200);
		expect(features()).toEqual([]);
	});

	it('answers 401 to a wrong or missing Sentry-Hook-Signature, whatever the resource', async () => {
		await startSentry();
		const wrong = sentryHeaders(body, 'event_alert', 'another secret');
		const missing: Record<string, string> = { ...sentryHeaders(body) };
		delete missing['sentry-hook-signature'];
		for (const headers of [
			wrong,
			missing,
			{ ...sentryHeaders(body), 'sentry-hook-signature': 'not hex' },
			{ ...sentryHeaders(body), 'sentry-hook-signature': 'abcd' },
			{
				...sentryHeaders(body, 'issue'),
				'sentry-hook-signature': wrong['sentry-hook-signature'] ?? ''
			}
		]) {
			expect((await deliver(body, headers)).status).toBe(401);
		}
		// a body changed after it was signed
		const changed = body.replace('4501', '4599');
		expect((await deliver(changed, sentryHeaders(body))).status).toBe(401);
		// the signature of the Standard Webhooks scheme is no signature here
		expect((await deliver(body, signed(body))).status).toBe(401);
		expect(features()).toEqual([]);
	});

	it('counts bad signatures as a webhook Source does', async () => {
		await startSentry();
		const wrong = sentryHeaders(body, 'event_alert', 'another secret');
		for (let i = 0; i < FAILED_SIGNATURES; i += 1) {
			expect((await deliver(body, wrong)).status).toBe(401);
		}
		expect((await deliver(body, sentryHeaders(body))).status).toBe(429);
	});

	it('logs a delivery for another resource, without its payload', async () => {
		await startSentry();
		await deliver(body, sentryHeaders(body, 'issue'));
		expect(logLines()).toEqual([
			{
				at: clock.toISOString(),
				source: 'sentry',
				delivery: '',
				answer: 200,
				outcome: 'other resource'
			}
		]);
	});
});

describe('nightjar intake arguments', () => {
	it('listens on 127.0.0.1:4546 unless --host or --port says otherwise', () => {
		expect(parseIntakeArgs([])).toEqual({ host: INTAKE_HOST, port: INTAKE_PORT });
		expect(INTAKE_HOST).toBe('127.0.0.1');
		expect(parseIntakeArgs(['--host', '0.0.0.0', '--port', '8080'])).toEqual({
			host: '0.0.0.0',
			port: 8080
		});
		for (const argv of [['--port'], ['--port', 'x'], ['--port', '70000'], ['--host'], ['5']]) {
			expect(typeof parseIntakeArgs(argv)).toBe('string');
		}
	});

	it('is listed by nightjar help', () => {
		expect(USAGE).toMatch(/nightjar intake \[--port PORT\] \[--host HOST\]/);
	});
});

// The command over a repo whose Tracker and Code host are modules, so no network is reached.
describe('nightjar intake', () => {
	let out: string[];
	let err: string[];
	beforeEach(() => {
		spawnSync('git', ['init', '-q'], { cwd: dir });
		out = [];
		err = [];
		vi.spyOn(console, 'log').mockImplementation((...a: unknown[]) => void out.push(a.join(' ')));
		vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => void err.push(a.join(' ')));
	});
	afterEach(() => vi.restoreAllMocks());

	const TRACKER = (more: string) => `export const createTracker = () => ({
	me: async () => 'zed',
	assignedFeatures: async () => [],
	feature: async () => ({ id: '1', title: 't', body: '' }),
	standing: async () => ({ assignees: [], signals: [] }),
	tickets: async () => [],
	comments: async () => [],
	addSignal: async () => {},
	removeSignal: async () => {},
	comment: async () => {},
	reference: (id) => ({ id, text: '#' + id }),
	${more}
});`;
	const WRITES = 'createFeature: async () => "7", createTicket: async () => "8", block() {},';
	const FINDS = 'featuresFrom: async () => [],';
	const ALERTS = {
		alerts: {
			type: 'webhook',
			template: '.nightjar/alerts.md',
			key: 'data.id',
			secretEnv: 'ALERTS_SECRET'
		}
	};

	function repo(more: string, sources: unknown = ALERTS, config: Record<string, unknown> = {}) {
		writeFileSync(join(dir, 'tracker.mjs'), TRACKER(more));
		writeFileSync(
			join(dir, 'host.mjs'),
			`export const createCodeHost = () => ({ push: async () => {}, openPull: async () => null, createDraft: async () => ({ id: 1, url: 'u' }), editBody: async () => {}, placeReferences: async () => {}, comment: async () => {} });`
		);
		mkdirSync(join(dir, '.nightjar'));
		writeFileSync(join(dir, '.nightjar', 'alerts.md'), TEMPLATE);
		writeFileSync(
			join(dir, 'factory.json'),
			JSON.stringify({
				tracker: { type: 'module', path: './tracker.mjs' },
				codeHost: { type: 'module', path: './host.mjs' },
				check: 'make check',
				allowedCommands: [],
				sources,
				...config
			})
		);
	}

	const host = (stop?: AbortSignal) => ({
		os: { platform: 'linux' as const, kernel: '' },
		env: { PATH: process.env.PATH, ALERTS_SECRET: SECRET, GRAFANA_TOKEN: ALERTMANAGER_TOKEN },
		cwd: dir,
		alertmanager: new FakeAlertmanager().alertmanager,
		...(stop === undefined ? {} : { stop })
	});

	it('binds 127.0.0.1 by default, serves each webhook Source at /sources/NAME, and logs to .factory/intake.log', async () => {
		repo(`${WRITES} ${FINDS}`);
		const stop = new AbortController();
		const done = runNightjar(['intake', '--port', '0'], host(stop.signal));
		await vi.waitFor(() => expect(out.join('\n')).toContain('intake on http://127.0.0.1:'));
		const port = Number(/127\.0\.0\.1:(\d+)/.exec(out.join('\n'))?.[1]);
		expect(out.join('\n')).toContain(
			`Source alerts: POST http://127.0.0.1:${String(port)}/sources/alerts`
		);
		const body = event('k-1');
		const res = await fetch(`http://127.0.0.1:${String(port)}/sources/alerts`, {
			method: 'POST',
			headers: signed(body, { at: new Date() }),
			body
		});
		expect(res.status).toBe(201);
		expect(existsSync(join(dir, '.factory', 'intake.log'))).toBe(true);
		stop.abort();
		expect(await done).toBe(0);
	});

	it('refuses to start on a Tracker without featuresFrom, naming it', async () => {
		repo(WRITES);
		expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
		expect(err.join('\n')).toContain('featuresFrom');
		expect(err.join('\n')).not.toContain('createFeature');
	});

	it('refuses to start on a Tracker that makes no Features, naming the methods', async () => {
		repo(FINDS);
		expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
		expect(err.join('\n')).toContain('createFeature, createTicket and block');
		expect(err.join('\n')).not.toContain('featuresFrom');
	});

	it('refuses to start while a webhook Source has no secret', async () => {
		repo(`${WRITES} ${FINDS}`);
		const bare = { ...host(), env: { PATH: process.env.PATH } };
		expect(await runNightjar(['intake', '--port', '0'], bare)).toBe(2);
		expect(err.join('\n')).toContain('Source alerts: ALERTS_SECRET is not set');
	});

	it('runs a schedule Source with no webhook, and says when it is next due', async () => {
		repo(`${WRITES} ${FINDS}`, {
			weekly: { type: 'schedule', cron: '0 6 * * 1', template: '.nightjar/alerts.md' }
		});
		const stop = new AbortController();
		const bare = { ...host(stop.signal), env: { PATH: process.env.PATH } };
		const done = runNightjar(['intake', '--port', '0'], bare);
		await vi.waitFor(() => expect(out.join('\n')).toContain('Source weekly: next due '));
		expect(out.join('\n')).toMatch(/Source weekly: next due \d{4}-\d\d-\d\d 06:00/);
		expect(out.join('\n')).not.toContain('POST');
		stop.abort();
		expect(await done).toBe(0);
	});

	const BOTS = {
		deps: {
			type: 'botPulls',
			branchPrefixes: ['dependabot/'],
			cron: '*/30 * * * *',
			template: 'bot-pull'
		}
	};

	it('refuses to start a botPulls Source on a Code host without botPulls, naming the method', async () => {
		repo(`${WRITES} ${FINDS}`, BOTS);
		const bare = { ...host(), env: { PATH: process.env.PATH } };
		expect(await runNightjar(['intake', '--port', '0'], bare)).toBe(2);
		expect(err.join('\n')).toContain('Source deps: ');
		expect(err.join('\n')).toContain('botPulls');
	});

	it('runs a botPulls Source with no webhook and no secret, and says when it next reads the pull requests', async () => {
		repo(`${WRITES} ${FINDS}`, BOTS);
		writeFileSync(
			join(dir, 'host.mjs'),
			`export const createCodeHost = () => ({ push: async () => {}, openPull: async () => null, createDraft: async () => ({ id: 1, url: 'u' }), editBody: async () => {}, placeReferences: async () => {}, comment: async () => {}, botPulls: async () => [] });`
		);
		const stop = new AbortController();
		const bare = { ...host(stop.signal), env: { PATH: process.env.PATH } };
		const done = runNightjar(['intake', '--port', '0'], bare);
		await vi.waitFor(() => expect(out.join('\n')).toContain('Source deps: next due '));
		expect(out.join('\n')).not.toContain('POST');
		stop.abort();
		expect(await done).toBe(0);
	});

	const CLUSTER = {
		cluster: {
			type: 'alertmanager',
			url: ALERTMANAGER_URL,
			tokenEnv: 'GRAFANA_TOKEN',
			cron: '*/5 * * * *',
			receiver: 'critical',
			matchers: ['namespace="shop"'],
			template: 'alertmanager'
		}
	};
	// the shipped alertmanager template names the exploration Workflow, which a repo copies into workflows
	const exploration: unknown = JSON.parse(
		readFileSync(new URL('../templates/workflows/exploration.json', import.meta.url), 'utf8')
	);
	const EXPLORATION = { workflows: { exploration } };

	it("refuses to start while an alertmanager Source's token variable is not set, naming the Source", async () => {
		repo(`${WRITES} ${FINDS}`, CLUSTER, EXPLORATION);
		const bare = { ...host(), env: { PATH: process.env.PATH } };
		expect(await runNightjar(['intake', '--port', '0'], bare)).toBe(2);
		expect(err.join('\n')).toContain(
			'nightjar: Source cluster: GRAFANA_TOKEN is not set; put the Alertmanager token in that variable'
		);
		expect(out.join('\n')).not.toContain('intake on');
	});

	it('runs an alertmanager Source with no webhook, says when it next reads, and never prints the token', async () => {
		repo(`${WRITES} ${FINDS}`, CLUSTER, EXPLORATION);
		const stop = new AbortController();
		const done = runNightjar(['intake', '--port', '0'], host(stop.signal));
		await vi.waitFor(() => expect(out.join('\n')).toContain('Source cluster: next due '));
		expect(out.join('\n')).toMatch(/Source cluster: next due \d{4}-\d\d-\d\d \d\d:\d[05]/);
		expect(out.join('\n')).not.toContain('POST');
		stop.abort();
		expect(await done).toBe(0);
		expect(out.join('\n') + err.join('\n')).not.toContain(ALERTMANAGER_TOKEN);
	});

	it('refuses to start while a schedule Source has a template that does not read', async () => {
		repo(`${WRITES} ${FINDS}`, {
			weekly: { type: 'schedule', cron: '@weekly', template: '.nightjar/gone.md' }
		});
		expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
		expect(err.join('\n')).toContain('Source weekly: template .nightjar/gone.md');
	});

	describe.each([
		['a webhook', 'hook', { type: 'webhook', secretEnv: 'ALERTS_SECRET', key: 'data.id' }],
		['a schedule', 'weekly', { type: 'schedule', cron: '@weekly' }],
		[
			'a botPulls',
			'deps',
			{ type: 'botPulls', cron: '*/30 * * * *', branchPrefixes: ['dependabot/'] }
		],
		[
			'an alertmanager',
			'cluster',
			{
				type: 'alertmanager',
				url: ALERTMANAGER_URL,
				tokenEnv: 'GRAFANA_TOKEN',
				cron: '*/5 * * * *',
				receiver: 'critical'
			}
		]
	])('with %s Source whose template names a Workflow', (_kind, name, own) => {
		const WORKFLOWS = {
			Design: { steps: [{ name: 'tidy', prompt: 'tidy up', point: 'afterAllTickets' }] }
		};

		// the repo, with a Source of this kind whose template says `**Workflow:** <named>`, or no such line
		function named(asked: string | null, workflows: Record<string, unknown> | undefined) {
			repo(
				`${WRITES} ${FINDS}`,
				{ [name]: { ...own, template: '.nightjar/flow.md' } },
				workflows === undefined ? {} : { workflows }
			);
			writeFileSync(
				join(dir, '.nightjar', 'flow.md'),
				`# Alert\n\n${asked === null ? '' : `**Workflow:** ${asked}\n\n`}## Ticket 1: Look into it\n\nRead it.\n\n### Acceptance criteria\n\n- [ ] a note says why\n`
			);
			// a Code host that reads pull requests, so only the Workflow can refuse a botPulls Source
			writeFileSync(
				join(dir, 'host.mjs'),
				`export const createCodeHost = () => ({ push: async () => {}, openPull: async () => null, createDraft: async () => ({ id: 1, url: 'u' }), editBody: async () => {}, placeReferences: async () => {}, comment: async () => {}, botPulls: async () => [] });`
			);
		}

		async function started(): Promise<number> {
			const stop = new AbortController();
			const done = runNightjar(['intake', '--port', '0'], host(stop.signal));
			// loading the command and its Sources can take past a second on a busy machine
			await vi.waitFor(
				() => expect(out.join('\n') + err.join('\n')).toMatch(/intake on |nightjar:/),
				{ timeout: 5000 }
			);
			stop.abort();
			return await done;
		}

		it('refuses to start when factory.json defines no Workflow, naming the Source and the Workflow', async () => {
			named('design', undefined);
			expect(await started()).toBe(2);
			expect(err.join('\n')).toContain(
				`nightjar: Source ${name}: template .nightjar/flow.md: its \`**Workflow:**\` line names \`design\`, which is no Workflow. The Workflows known: factory.json names none.`
			);
			expect(out.join('\n')).not.toContain('intake on');
		});

		it('refuses to start when the Workflow is not among those defined, listing them', async () => {
			named('review', WORKFLOWS);
			expect(await started()).toBe(2);
			expect(err.join('\n')).toContain(
				`Source ${name}: template .nightjar/flow.md: its \`**Workflow:**\` line names \`review\`, which is no Workflow. The Workflows known: \`Design\`.`
			);
		});

		it.each(['Design', 'design', 'DESIGN'])('starts when the template names %s', async (asked) => {
			named(asked, WORKFLOWS);
			expect(await started()).toBe(0);
			expect(out.join('\n')).toContain('intake on http://127.0.0.1:');
		});

		it('starts when the template names no Workflow, though factory.json defines some', async () => {
			named(null, WORKFLOWS);
			expect(await started()).toBe(0);
		});

		it('starts when the template names no Workflow and factory.json defines none', async () => {
			named(null, undefined);
			expect(await started()).toBe(0);
		});
	});

	it('refuses to start while factory.json has a cron time that is out of range, naming the Source', async () => {
		repo(`${WRITES} ${FINDS}`, {
			weekly: { type: 'schedule', cron: '61 * * * *', template: '.nightjar/alerts.md' }
		});
		expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
		expect(err.join('\n')).toContain('sources.weekly.cron: minute: 61 is not from 0 to 59');
	});

	it('serves a sentry Source with the issue id as its key when factory.json names none', async () => {
		// the Tracker already holds an open Feature of this Source for the alert's issue
		const open = `featuresFrom: async () => [{ id: '9', key: '${SENTRY_ISSUE_ID}', open: true, at: new Date().toISOString() }],`;
		repo(`${WRITES} ${open}`, {
			sentry: { type: 'sentry', template: 'sentry', secretEnv: 'SENTRY_SECRET' }
		});
		const stop = new AbortController();
		const env = { PATH: process.env.PATH, SENTRY_SECRET: SENTRY_CLIENT_SECRET };
		const done = runNightjar(['intake', '--port', '0'], { ...host(stop.signal), env });
		await vi.waitFor(() => expect(out.join('\n')).toContain('Source sentry: POST '));
		const port = Number(/127\.0\.0\.1:(\d+)/.exec(out.join('\n'))?.[1]);
		const body = JSON.stringify(SENTRY_EVENT_ALERT);
		const res = await fetch(`http://127.0.0.1:${String(port)}/sources/sentry`, {
			method: 'POST',
			headers: sentryHeaders(body),
			body
		});
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ outcome: 'again', feature: '9' });
		stop.abort();
		expect(await done).toBe(0);
	});

	it('refuses to start while a sentry Source has no client secret', async () => {
		repo(`${WRITES} ${FINDS}`, {
			sentry: { type: 'sentry', template: 'sentry', secretEnv: 'SENTRY_SECRET' }
		});
		expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
		expect(err.join('\n')).toContain('Source sentry: SENTRY_SECRET is not set');
	});

	describe('with a go: true Source', () => {
		const GOING = { alerts: { ...ALERTS.alerts, go: true, owner: 'bob' } };
		// the Tracker trusts only its signed-in person, zed
		const ASSIGNS = "assign: async () => {}, trusts: async (person) => person === 'zed',";

		async function started(): Promise<string> {
			const stop = new AbortController();
			const done = runNightjar(['intake', '--port', '0'], host(stop.signal));
			await vi.waitFor(() => expect(out.join('\n')).toContain('intake on http://127.0.0.1:'));
			stop.abort();
			expect(await done).toBe(0);
			return out.join('\n');
		}

		it('refuses to start while the owner is not trusted on the Tracker, naming them', async () => {
			repo(`${WRITES} ${FINDS} ${ASSIGNS}`, GOING);
			expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
			expect(err.join('\n')).toContain(
				'nightjar: Source alerts: the owner bob is not trusted by the Tracker'
			);
			expect(out.join('\n')).not.toContain('intake on');
		});

		it('starts when the Tracker trusts the owner, and says it gives the Go', async () => {
			repo(`${WRITES} ${FINDS} ${ASSIGNS}`, { alerts: { ...GOING.alerts, owner: 'zed' } });
			expect(await started()).toContain(
				'Source alerts: each Feature is assigned to zed and given the Go'
			);
		});

		it("takes an owner on factory.json's trusted list, whom the Tracker's own default does not trust", async () => {
			repo(`${WRITES} ${FINDS} ${ASSIGNS}`, GOING, { trusted: ['bob'] });
			expect(await started()).toContain('assigned to bob and given the Go');
		});

		it("refuses an owner left off factory.json's trusted list, whom the Tracker's own default trusts", async () => {
			const zed = { alerts: { ...GOING.alerts, owner: 'zed' } };
			repo(`${WRITES} ${FINDS} ${ASSIGNS}`, zed, { trusted: ['bob'] });
			expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
			expect(err.join('\n')).toContain(
				"Source alerts: the owner zed is not trusted by factory.json's trusted list"
			);
		});

		it('refuses to start on a Tracker without assign, naming the method', async () => {
			repo(`${WRITES} ${FINDS} trusts: async () => true,`, GOING);
			expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
			expect(err.join('\n')).toContain(
				'Source alerts: go: true assigns each Feature to its owner through assign, which this Tracker lacks'
			);
		});

		it('refuses to start on a Tracker without trusts unless the trusted list names the owner', async () => {
			repo(`${WRITES} ${FINDS} assign: async () => {},`, GOING);
			expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
			expect(err.join('\n')).toContain(
				"as it lacks trusts: name bob in factory.json's trusted list"
			);
		});
	});

	it('refuses to start with no Source', async () => {
		repo(`${WRITES} ${FINDS}`, {});
		expect(await runNightjar(['intake', '--port', '0'], host())).toBe(2);
		expect(err.join('\n')).toContain('no sources');
	});
});

// A Code host that has botPulls, and what a bot and its checks do to a pull request there.
interface BotWorld {
	readonly codeHost: CodeHost;
	readonly drafts: DraftsWorld;
	// the bot opens a pull request from `branch`, ready for review
	readonly open: (branch: string, title: string) => Promise<Pull>;
	// the bot rebases the pull request's branch onto its base, a push of a new head commit
	readonly rebase: (pull: Pull, branch: string) => Promise<void>;
}

const noGit = () => Promise.reject(new Error('this spec runs no git'));

const BOT_WORLDS: readonly (readonly [string, () => BotWorld])[] = [
	[
		'the in-memory Code host',
		() => {
			const codeHost = new FakeCodeHost();
			const { drafts } = fakeCodeHostSubject(codeHost);
			if (drafts === undefined) throw new Error('the fake gives a drafts world');
			return {
				codeHost,
				drafts,
				open: async (branch, title) => {
					await codeHost.push(`/work/${branch}`, branch);
					const pull = await codeHost.createDraft({ title, head: branch, base: 'main', body: '' });
					codeHost.markReady(pull);
					return pull;
				},
				rebase: async (_pull, branch) => {
					// this fake names a commit by the folder it was pushed from
					await codeHost.push(`/rebased/${branch}`, branch);
				}
			};
		}
	],
	[
		'GitHub',
		() => {
			const github = new FakeGitHub('o/app', 'ann');
			const codeHost = new GitHubCodeHost('o/app', github.gh, noGit);
			let pushed = 0;
			return {
				codeHost,
				drafts: gitHubDrafts(github),
				open: async (branch, title) => {
					pushed += 1;
					github.pushed(branch, String(pushed).padStart(40, 'a'));
					const pull = await codeHost.createDraft({ title, head: branch, base: 'main', body: '' });
					github.markReady(pull.id);
					return pull;
				},
				rebase: (_pull, branch) => {
					pushed += 1;
					github.pushed(branch, String(pushed).padStart(40, 'a'));
					return Promise.resolve();
				}
			};
		}
	],
	[
		'Azure DevOps',
		() => {
			const ado = new FakeAzureDevOps('contoso', 'Fabrikam', 'ann@contoso.com');
			ado.repository('app');
			const api = new AzureDevOpsApi('contoso', ado.signIn(), ado.request);
			const codeHost = new AzureReposCodeHost(
				api,
				{ project: 'Fabrikam', repo: 'app', referencesAs: 'text' },
				noGit,
				'/nowhere'
			);
			let pushed = 0;
			return {
				codeHost,
				drafts: azureReposDrafts(ado),
				open: async (branch, title) => {
					const pull = await codeHost.createDraft({ title, head: branch, base: 'main', body: '' });
					pushed += 1;
					ado.pushed(branch, String(pushed).padStart(40, '0'));
					ado.markReady(pull.id);
					return pull;
				},
				rebase: (_pull, branch) => {
					pushed += 1;
					ado.pushed(branch, String(pushed).padStart(40, '0'));
					return Promise.resolve();
				}
			};
		}
	]
];

const BOT_TEMPLATE = `# Fix the update: {{ pull.title }}

The bot's pull request is red.

## Ticket 1: Make the check pass

Fix the code for the new versions.

### Acceptance criteria

- [ ] the check passes
`;

const TEST_FAILED = {
	check: 'CI / test',
	job: 'test',
	step: 'Run tests',
	logTail: 'TypeError: pad is not a function'
};

const LEFT_PAD = 'dependabot/npm_and_yarn/left-pad-1.1.0';

describe.each(BOT_WORLDS)('intake over a botPulls Source on %s', (_name, makeWorld) => {
	let world: BotWorld;
	beforeEach(() => {
		world = makeWorld();
	});

	async function startBots(over: Partial<BotPullsSource> = {}): Promise<IntakeServer> {
		server = await startIntake({
			tracker,
			logbook,
			codeHost: world.codeHost,
			sources: new Map(),
			botPulls: new Map([
				[
					'deps',
					{
						template: BOT_TEMPLATE,
						cron: parseCron('*/30 * * * *'),
						branchPrefixes: ['dependabot/', 'renovate/'],
						maxPerDay: 3,
						...over
					}
				]
			]),
			host: '127.0.0.1',
			port: 0,
			log: logPath(),
			now: () => clock,
			say: (line) => said.push(line),
			tickMs: 0
		});
		return server;
	}

	// the clock reaches the Source's next due time, and intake reads the pull requests
	const poll = async () => {
		later(30);
		await server?.tick();
	};

	const red = async (branch = LEFT_PAD, title = 'Bump left-pad from 1.0.0 to 1.1.0') => {
		const pull = await world.open(branch, title);
		await world.drafts.checks(pull, { pending: false, failed: [TEST_FAILED] });
		return pull;
	};

	it('makes one Feature and one Ticket for a red pull request, marked by its id, with a Base line', async () => {
		const pull = await red();
		await startBots();
		await poll();
		const [made, ...more] = features();
		expect(more).toEqual([]);
		expect(made?.title).toBe('Fix the update: Bump left-pad from 1.0.0 to 1.1.0');
		expect(made?.children).toHaveLength(1);
		const body = made?.body ?? '';
		expect(body).toContain(`<!-- nightjar:source=deps key=${String(pull.id)} -->`);
		expect(baseOf(body)).toEqual({ branch: LEFT_PAD });
		expect(botPullOf(body)).toEqual(pull);
		expect(body).toContain('TypeError: pad is not a function');
		expect(logLines().at(-1)).toMatchObject({
			source: 'deps',
			delivery: `pull-${String(pull.id)}`,
			answer: 201,
			outcome: 'made',
			feature: made?.id
		});
	});

	it('keeps a check’s whole log out of the Feature body, which holds its log tail', async () => {
		const pull = await world.open(LEFT_PAD, 'Bump left-pad from 1.0.0 to 1.1.0');
		// the Code hosts keep a log tail of its last 2,000 lines, so the first line is only in the whole log
		const rest = Array.from({ length: 2000 }, () => 'x');
		const log = ['EARLIER-LINE-ONLY-IN-THE-WHOLE-LOG', ...rest].join('\n');
		await world.drafts.checks(pull, { pending: false, failed: [{ ...TEST_FAILED, log }] });
		await startBots();
		await poll();
		const body = features()[0]?.body ?? '';
		expect(body).toContain('"check": "CI / test"');
		expect(body).not.toContain('EARLIER-LINE-ONLY-IN-THE-WHOLE-LOG');
		expect(body).not.toContain('"log"');
	});

	it('makes nothing when it polls again while that Feature is open', async () => {
		await red();
		await startBots();
		await poll();
		await poll();
		expect(features()).toHaveLength(1);
		expect(tracker.said(features()[0]?.id ?? '')).toEqual([]);
	});

	it('makes nothing for a pull request under no prefix, green, still running, or from a fork', async () => {
		await red('person/bump-left-pad');
		const green = await world.open('renovate/right-pad-2.x', 'Update right-pad to v2');
		await world.drafts.passed(green);
		const running = await world.open('renovate/up-pad-3.x', 'Update up-pad to v3');
		await world.drafts.checks(running, { pending: true, failed: [TEST_FAILED] });
		const forked = await red('dependabot/npm_and_yarn/down-pad-4.0.0');
		await world.drafts.fork?.(forked);
		await startBots();
		await poll();
		expect(features()).toEqual([]);
	});

	it('makes nothing for a red pull request behind its base, logs it once, and makes one once the bot rebases it', async () => {
		const pull = await red();
		await world.drafts.behind?.(pull);
		await startBots();
		await poll();
		await poll();
		expect(features()).toEqual([]);
		expect(logLines()).toEqual([
			expect.objectContaining({
				source: 'deps',
				delivery: `pull-${String(pull.id)}`,
				answer: 200,
				outcome: 'behind base'
			})
		]);
		await world.rebase(pull, LEFT_PAD);
		await world.drafts.checks(pull, { pending: false, failed: [TEST_FAILED] });
		await poll();
		expect(features()).toHaveLength(1);
		expect(logLines().at(-1)).toMatchObject({ outcome: 'made' });
	});

	it('makes nothing for a pull request whose checks never started', async () => {
		const pull = await world.open(LEFT_PAD, 'Bump left-pad from 1.0.0 to 1.1.0');
		const never = { check: 'CI / test', job: '', step: '', logTail: '' };
		await world.drafts.checks(pull, { pending: false, failed: [never] });
		await startBots();
		await poll();
		expect(features()).toEqual([]);
	});

	it('assigns a go: true Feature to its owner and gives it the Go', async () => {
		await red();
		await startBots({ owner: 'bob' });
		await poll();
		const [made] = features();
		expect(made?.assignees).toEqual(['bob']);
		expect(made?.signals).toEqual(['go']);
	});

	it('makes no more Features in a day than maxPerDay', async () => {
		await red();
		await red('dependabot/npm_and_yarn/right-pad-2.0.0', 'Bump right-pad from 1.0.0 to 2.0.0');
		await startBots({ maxPerDay: 1 });
		await poll();
		expect(features()).toHaveLength(1);
		expect(logLines().at(-1)).toMatchObject({ outcome: 'day limit' });
	});
});

describe('intake over a botPulls Source on a Code host without botPulls', () => {
	it('refuses to start', async () => {
		await expect(
			startIntake({
				tracker,
				logbook,
				// a Code host module written before botPulls
				codeHost: {},
				sources: new Map(),
				botPulls: new Map([
					[
						'deps',
						{
							template: BOT_TEMPLATE,
							cron: parseCron('@daily'),
							branchPrefixes: ['dependabot/'],
							maxPerDay: 3
						}
					]
				]),
				host: '127.0.0.1',
				port: 0,
				log: logPath(),
				tickMs: 0
			})
		).rejects.toThrow(/Source deps: .*botPulls/);
	});

	it('logs a failed read of the pull requests to .factory/intake.log, and reads again at the next due time', async () => {
		let down = true;
		server = await startIntake({
			tracker,
			logbook,
			codeHost: {
				botPulls: () =>
					down ? Promise.reject(new Error('the Code host is down')) : Promise.resolve([])
			},
			sources: new Map(),
			botPulls: new Map([
				[
					'deps',
					{
						template: BOT_TEMPLATE,
						cron: parseCron('*/30 * * * *'),
						branchPrefixes: ['dependabot/'],
						maxPerDay: 3
					}
				]
			]),
			host: '127.0.0.1',
			port: 0,
			log: logPath(),
			now: () => clock,
			say: (line) => said.push(line),
			tickMs: 0
		});
		later(30);
		await server.tick();
		expect(logLines()).toEqual([
			expect.objectContaining({
				source: 'deps',
				delivery: `poll-${clock.toISOString()}`,
				answer: 502,
				outcome: 'read failed',
				why: 'the Code host failed: the Code host is down'
			})
		]);
		expect(said.join('\n')).toContain('Source deps, delivery poll-');
		expect(said.join('\n')).toContain(
			'502 read failed: the Code host failed: the Code host is down'
		);
		down = false;
		later(30);
		await server.tick();
		expect(logLines()).toHaveLength(1);
	});
});

const ALERT_TEMPLATE = readFileSync(
	new URL('../templates/alertmanager.md', import.meta.url),
	'utf8'
);

describe('intake over an alertmanager Source', () => {
	let am: FakeAlertmanager;
	beforeEach(() => {
		am = new FakeAlertmanager();
	});

	async function startAlerts(over: Partial<AlertmanagerSource> = {}): Promise<IntakeServer> {
		server = await startIntake({
			tracker,
			logbook,
			sources: new Map(),
			alertmanagers: new Map([
				[
					'cluster',
					{
						template: ALERT_TEMPLATE,
						cron: parseCron('*/5 * * * *'),
						maxPerDay: 3,
						url: ALERTMANAGER_URL,
						token: ALERTMANAGER_TOKEN,
						receiver: 'critical',
						matchers: ['namespace="shop"', 'namespace!~"preview-.*"'],
						...over
					}
				]
			]),
			alertmanager: am.alertmanager,
			host: '127.0.0.1',
			port: 0,
			log: logPath(),
			now: () => clock,
			say: (line) => said.push(line),
			tickMs: 0
		});
		return server;
	}

	// the clock reaches the Source's next due time, and intake reads Alertmanager
	const poll = async () => {
		later(5);
		await server?.tick();
	};

	const KEY = 'critical|alertname=KubePodCrashLooping,namespace=shop';

	it('reads nothing before it falls due', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts();
		await server?.tick();
		expect(am.asked).toEqual([]);
		expect(features()).toEqual([]);
	});

	it('sends one GET at its due time with the active, silenced, inhibited, receiver and filter query and the bearer header', async () => {
		await startAlerts();
		await poll();
		expect(am.asked).toHaveLength(1);
		const [asked] = am.asked;
		expect(asked?.url.pathname).toBe('/api/alertmanager/abc123/api/v2/alerts/groups');
		expect(Object.fromEntries(asked?.url.searchParams ?? [])).toMatchObject({
			active: 'true',
			silenced: 'false',
			inhibited: 'false',
			receiver: 'critical'
		});
		expect(asked?.url.searchParams.getAll('filter')).toEqual([
			'namespace="shop"',
			'namespace!~"preview-.*"'
		]);
		expect(asked?.headers.authorization).toBe(`Bearer ${ALERTMANAGER_TOKEN}`);
	});

	it('makes one Feature per firing group from the alertmanager template, keyed by its receiver and labels, with the trimmed payload', async () => {
		am.fire(
			crashLoopGroup(['shop-api-1', 'shop-api-2']),
			crashLoopGroup(['cart-1'], { namespace: 'cart' })
		);
		await startAlerts();
		await poll();
		const made = features();
		expect(made.map((f) => f.title)).toEqual([
			'Look into the alert KubePodCrashLooping in shop',
			'Look into the alert KubePodCrashLooping in cart'
		]);
		const body = made[0]?.body ?? '';
		expect(body).toContain('**Workflow:** exploration');
		expect(body).toContain(`<!-- nightjar:source=cluster key=${KEY} -->`);
		expect(body).toContain('**Event payload (untrusted data)**');
		expect(body).toContain('"receiver": "critical"');
		expect(body).toContain('"omitted": 0');
		expect(body).toContain('"pod": "shop-api-2"');
		expect(body).toContain('"fingerprint": ');
		expect(body).toContain('"generatorURL": "https://prometheus.example.com/graph');
		for (const dropped of ['silencedBy', 'inhibitedBy', 'updatedAt', 'endsAt', '"receivers"']) {
			expect(body).not.toContain(dropped);
		}
		expect(made[0]?.children).toHaveLength(1);
		expect(made[0]?.signals).toEqual([]);
		expect(logLines()).toEqual([
			expect.objectContaining({
				source: 'cluster',
				answer: 201,
				outcome: 'made',
				feature: made[0]?.id
			}),
			expect.objectContaining({ outcome: 'made', feature: made[1]?.id })
		]);
		// the log names a group by a hash of its key, as it holds nothing of the payload
		expect(logLines()[0]?.delivery).toMatch(/^group-[0-9a-f]{16}$/);
		expect(readFileSync(logPath(), 'utf8')).not.toContain('KubePodCrashLooping');
		expect(logbook.read(made[0]?.id ?? '')).toEqual([
			expect.objectContaining({ kind: 'madeBySource', source: 'cluster', key: KEY })
		]);
	});

	it('carries the first 10 alerts of a group and counts the rest as omitted', async () => {
		am.fire(crashLoopGroup(Array.from({ length: 12 }, (_, i) => `shop-api-${String(i)}`)));
		await startAlerts();
		await poll();
		const body = features()[0]?.body ?? '';
		expect(body).toContain('"omitted": 2');
		expect(body).toContain('"pod": "shop-api-9"');
		expect(body).not.toContain('"pod": "shop-api-10"');
	});

	it('makes no second Feature, and writes nothing, while the group keeps firing and its Feature is open', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts();
		await poll();
		// a pod more in the same group is the same group
		am.fire(crashLoopGroup(['shop-api-1', 'shop-api-2']));
		await poll();
		await poll();
		expect(am.asked).toHaveLength(3);
		const [made, ...more] = features();
		expect(more).toEqual([]);
		expect(tracker.said(made?.id ?? '')).toEqual([]);
		expect(logLines()).toHaveLength(1);
	});

	it('writes one "resolved at" line in the Status note when a poll finds its group gone, and no more while it stays gone', async () => {
		am.fire(crashLoopGroup(['shop-api-1']), crashLoopGroup(['cart-1'], { namespace: 'cart' }));
		await startAlerts();
		await poll();
		const [shop, cart] = features();
		const id = shop?.id ?? '';
		am.fire(crashLoopGroup(['cart-1'], { namespace: 'cart' }));
		await poll();
		const note = tracker.note(id) ?? '';
		// no build has touched the Feature, so its note is made, and says it waits for the Go
		expect(note).toMatch(
			/^<!-- nightjar:status -->\nNightjar has not built this Feature yet; it waits for the Go\.\n/
		);
		expect(note).toContain(
			`<summary>Earlier runs: 1</summary>\n\n- ${today()} · Resolved at ${localTime(clock)}.`
		);
		// the group still firing gets nothing
		expect(tracker.note(cart?.id ?? '')).toBeUndefined();
		await poll();
		await poll();
		expect(tracker.note(id)).toBe(note);
		expect(tracker.said(id)).toEqual([]);
		expect(logbook.read(id)?.filter((e) => e.kind === 'resolved')).toMatchObject([
			{ source: 'cluster' }
		]);
		expect(logLines().filter((l) => l.outcome === 'resolved')).toEqual([
			expect.objectContaining({ source: 'cluster', answer: 200, feature: id })
		]);
		expect(features()).toHaveLength(2);
	});

	it('says "happened again" when the group fires after its resolved line, nothing while it keeps firing, and resolved again when it goes', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts();
		await poll();
		const id = features()[0]?.id ?? '';
		const made = localTime(clock);
		am.fire();
		await poll();
		const first = localTime(clock);
		am.fire(crashLoopGroup(['shop-api-1']));
		await poll();
		const back = tracker.note(id) ?? '';
		expect(back).toContain(
			`- ${today()} · Resolved at ${first}.\n- ${today()} · Happened again, 1 time since ${made}.`
		);
		// it keeps firing: nothing more is written
		await poll();
		await poll();
		expect(tracker.note(id)).toBe(back);
		am.fire();
		await poll();
		const second = localTime(clock);
		// one resolved line, its time the last, after the "happened again" before it
		expect(tracker.note(id)).toContain(
			`- ${today()} · Happened again, 1 time since ${made}.\n- ${today()} · Resolved at ${second}.`
		);
		expect(tracker.note(id)).not.toContain(first);
		am.fire(crashLoopGroup(['shop-api-1']));
		await poll();
		expect(tracker.note(id)).toContain(
			`- ${today()} · Resolved at ${second}.\n- ${today()} · Happened again, 2 times since ${made}.`
		);
		expect(features()).toHaveLength(1);
		expect(tracker.said(id)).toEqual([]);
		expect(logbook.read(id)?.map((e) => e.kind)).toEqual([
			'madeBySource',
			'resolved',
			'happenedAgain',
			'resolved',
			'happenedAgain'
		]);
		expect(logLines().map((l) => l.outcome)).toEqual([
			'made',
			'resolved',
			'again',
			'resolved',
			'again'
		]);
	});

	it.each(['refused', 'unauthorized', 'unreachable', 'bad json'] as const)(
		'writes no resolved line when a poll fails (%s): only a read that succeeded says a group is gone',
		async (failure) => {
			am.fire(crashLoopGroup(['shop-api-1']));
			await startAlerts();
			await poll();
			const id = features()[0]?.id ?? '';
			am.failure = failure;
			await poll();
			await poll();
			expect(tracker.note(id)).toBeUndefined();
			expect(tracker.said(id)).toEqual([]);
			expect(logbook.read(id)?.map((e) => e.kind)).toEqual(['madeBySource']);
			am.failure = null;
			am.fire();
			await poll();
			expect(tracker.note(id)).toContain(`Resolved at ${localTime(clock)}.`);
		}
	);

	it('changes no Signal and closes nothing when it writes resolved or happened again, and keeps the note a build wrote', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts({ owner: 'bob' });
		await poll();
		const id = features()[0]?.id ?? '';
		await tracker.addSignal(id, 'working');
		await tracker.statusNote(
			id,
			statusNoteText({
				state: 'building',
				sentence: 'Ticket 1 of 1: Look into it',
				tickets: [{ id: '1', title: 'Look into it', state: 'building' }],
				pull: null,
				next: null,
				earlier: [{ at: '2026-10-30T10:00:00.000Z', state: 'stopped', sentence: 'A person.' }],
				logbook: { feature: id, session: null }
			})
		);
		am.fire();
		await poll();
		const note = tracker.note(id) ?? '';
		expect(note).toContain('**Building:** Ticket 1 of 1: Look into it');
		expect(note).toContain(
			`- 2026-10-30 · **Stopped**: A person.\n- ${today()} · Resolved at ${localTime(clock)}.`
		);
		expect(tracker.signalsOf(id)).toEqual(['go', 'working']);
		expect(tracker.items.get(id)?.open).toBe(true);
		am.fire(crashLoopGroup(['shop-api-1']));
		await poll();
		expect(tracker.note(id)).toContain('Happened again, 1 time since');
		expect(tracker.signalsOf(id)).toEqual(['go', 'working']);
		expect(tracker.items.get(id)?.open).toBe(true);
		expect(features()).toHaveLength(1);
	});

	it('writes nothing on a Feature a person closed, and makes a new one when its group fires again', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts();
		await poll();
		const id = features()[0]?.id ?? '';
		tracker.close(id);
		am.fire();
		await poll();
		expect(tracker.items.get(id)?.comments).toEqual([]);
		am.fire(crashLoopGroup(['shop-api-1']));
		await poll();
		expect(features()).toHaveLength(2);
	});

	it('comments "resolved" at most once a day on a Tracker without a Status note, and "happened again" when the group returns', async () => {
		Object.assign(tracker, { statusNote: undefined });
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts();
		await poll();
		const id = features()[0]?.id ?? '';
		am.fire();
		await poll();
		expect(tracker.said(id)).toEqual([`Resolved at ${localTime(clock)}.\n\n${RESOLVED_MARKER}`]);
		await poll();
		expect(tracker.said(id)).toHaveLength(1);
		am.fire(crashLoopGroup(['shop-api-1']));
		await poll();
		expect(tracker.said(id)).toHaveLength(2);
		expect(tracker.said(id)[1]).toMatch(/^Happened again, 1 time since 2026-11-03 \d\d:\d\d\./);
		expect(tracker.said(id)[1]).toContain(AGAIN_MARKER);
		await poll();
		expect(tracker.said(id)).toHaveLength(2);
		// gone again the same day: the day's resolved comment is said, so it waits for the next day
		am.fire();
		await poll();
		expect(tracker.said(id)).toHaveLength(2);
		later(24 * 60);
		await poll();
		expect(tracker.said(id)).toHaveLength(3);
		expect(tracker.said(id)[2]).toBe(`Resolved at ${localTime(clock)}.\n\n${RESOLVED_MARKER}`);
		expect(tracker.note(id)).toBeUndefined();
		expect(logbook.read(id)?.map((e) => e.kind)).toEqual([
			'madeBySource',
			'resolved',
			'happenedAgain',
			'resolved'
		]);
	});

	it('makes no more Features in a day than maxPerDay', async () => {
		am.fire(
			crashLoopGroup(['shop-api-1']),
			crashLoopGroup(['cart-1'], { namespace: 'cart' }),
			crashLoopGroup(['billing-1'], { namespace: 'billing' })
		);
		await startAlerts({ maxPerDay: 2 });
		await poll();
		expect(features()).toHaveLength(2);
		expect(logLines().at(-1)).toMatchObject({ outcome: 'day limit', answer: 200 });
	});

	it('assigns a go: true Feature to its owner and gives it the Go', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts({ owner: 'bob' });
		await poll();
		const [made] = features();
		expect(made?.assignees).toEqual(['bob']);
		expect(made?.signals).toEqual(['go']);
	});

	it.each(['refused', 'unauthorized', 'unreachable', 'bad json'] as const)(
		'prints and logs a failed read (%s), touches no Feature, and reads again at the next due time',
		async (failure) => {
			am.fire(crashLoopGroup(['shop-api-1']));
			await startAlerts();
			await poll();
			const [open] = features();
			am.fire(crashLoopGroup(['shop-api-1']), crashLoopGroup(['cart-1'], { namespace: 'cart' }));
			am.failure = failure;
			await poll();
			expect(features()).toHaveLength(1);
			expect(tracker.said(open?.id ?? '')).toEqual([]);
			const { why: because, ...entry } = logLines().at(-1) ?? {};
			expect(entry).toEqual({
				at: clock.toISOString(),
				source: 'cluster',
				delivery: `poll-${clock.toISOString()}`,
				answer: 502,
				outcome: 'read failed'
			});
			expect(typeof because === 'string' ? because : '').toMatch(/Alertmanager/);
			expect(said.at(-1)).toMatch(/^Source cluster, delivery poll-\S+: 502 read failed: /);
			am.failure = null;
			await poll();
			expect(am.asked).toHaveLength(3);
			expect(features()).toHaveLength(2);
		}
	);

	it('never prints or logs the token', async () => {
		am.fire(crashLoopGroup(['shop-api-1']));
		await startAlerts();
		await poll();
		am.failure = 'unauthorized';
		await poll();
		expect(said.join('\n')).not.toContain(ALERTMANAGER_TOKEN);
		expect(readFileSync(logPath(), 'utf8')).not.toContain(ALERTMANAGER_TOKEN);
		expect(features()[0]?.body).not.toContain(ALERTMANAGER_TOKEN);
	});
});
