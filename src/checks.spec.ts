// Single checks, each run in-process on the facts it needs; doctor.spec.ts runs them all on a machine.
import { describe, expect, it } from 'vitest';
import { fromPartial } from '@total-typescript/shoehorn';
import type { Adapters } from './adapters.js';
import { runChecks } from './check-runner.js';
import {
	apiKeyCheck,
	codeHostCheck,
	issueStatusCheck,
	reachCheck,
	pushProtectionCheck,
	trackerCheck,
	type CheckOptions
} from './checks.js';
import type { PushProtection } from './code-host.js';
import type { Config } from './config.js';

const options = (over: Partial<CheckOptions> = {}): CheckOptions => ({
	useApiKey: false,
	env: {},
	cwd: '/nowhere',
	failFast: false,
	os: { platform: 'linux', kernel: '' },
	...over
});

// Adapters whose Tracker and Code host fail as `fault` says, each fixed with its own hint.
function adapters(fault: string | null): Adapters {
	const reach = () => (fault === null ? Promise.resolve() : Promise.reject(new Error(fault)));
	const tracker = { me: () => reach().then(() => 'ann') };
	return fromPartial({
		tracker,
		repo: 'o/app',
		checked: (person: string) => `the board as ${person}`,
		trackerFix: (m: string) => `${m} Sign in to the board.`,
		reachCodeHost: reach,
		codeHostFix: (m: string) => `${m} Sign in to the host.`
	});
}

describe('the reach check', () => {
	const run = (type: 'github' | 'azure-devops', ownerReach?: string) =>
		runChecks(
			[reachCheck],
			options(),
			false,
			fromPartial({
				adapters: fromPartial<Adapters>({ repo: 'o/app', ...(ownerReach ? { ownerReach } : {}) }),
				loaded: { config: fromPartial<Config>({ tracker: { type } }), rules: null }
			})
		);

	it('says one run for the Home repo by default, and for the owner under reach "owner"', async () => {
		expect((await run('github')).lines[0]?.detail).toBe('repo, one run for o/app');
		expect((await run('github', 'o')).lines[0]?.detail).toBe(
			'owner, one run for the repos of o, under a lock on o'
		);
	});

	it('says nothing for a Tracker with no reach', async () => {
		expect((await run('azure-devops')).lines).toEqual([]);
	});
});

describe('the API key check', () => {
	it('refuses a set key the person did not choose', async () => {
		const { lines } = await runChecks(
			[apiKeyCheck],
			options({ env: { ANTHROPIC_API_KEY: 'sk-test' } }),
			false
		);
		expect(lines[0]?.status).toBe('fail');
		expect(lines[0]?.detail).toMatch(/pass --use-api-key/);
	});

	it('names the key when it is chosen', async () => {
		const { lines } = await runChecks(
			[apiKeyCheck],
			options({ useApiKey: true, env: { ANTHROPIC_API_KEY: 'sk-test' } }),
			false
		);
		expect(lines).toEqual([
			{
				name: 'API key',
				status: 'ok',
				detail: 'ANTHROPIC_API_KEY chosen',
				summary: 'ANTHROPIC_API_KEY chosen'
			}
		]);
	});
});

describe('the Tracker check', () => {
	it('names the person it reached the Tracker as', async () => {
		const { lines, found } = await runChecks([trackerCheck], options(), false, {
			adapters: adapters(null)
		});
		expect(lines[0]?.detail).toBe('the board as ann');
		expect(found.me).toBe('ann');
	});

	it("says the Tracker's own fix when it cannot be reached", async () => {
		const { lines, found } = await runChecks([trackerCheck], options(), false, {
			adapters: adapters('the board is down.')
		});
		expect(lines[0]).toMatchObject({
			status: 'fail',
			detail: 'the board is down. Sign in to the board.'
		});
		expect(found.me).toBeUndefined();
	});

	it('says nothing when there are no adapters to reach it by', async () => {
		const { lines } = await runChecks([trackerCheck], options(), false);
		expect(lines).toEqual([]);
	});
});

describe('the Code host check', () => {
	it('names the repo, and leaves it out of the summary', async () => {
		const { lines } = await runChecks([codeHostCheck], options(), false, {
			adapters: adapters(null)
		});
		expect(lines).toEqual([{ name: 'Code host', status: 'ok', detail: 'o/app', summary: null }]);
	});

	it("says the Code host's own fix when it cannot be reached", async () => {
		const { lines } = await runChecks([codeHostCheck], options(), false, {
			adapters: adapters('the host is down.')
		});
		expect(lines[0]?.detail).toBe('the host is down. Sign in to the host.');
	});

	it('is skipped without a usable factory.json', async () => {
		const { lines } = await runChecks([codeHostCheck], options(), false);
		expect(lines).toEqual([
			{ name: 'Code host', status: 'skip', detail: 'needs a usable factory.json', summary: null }
		]);
	});
});

describe('the push protection check', () => {
	// Adapters whose Code host answers the read as `read` does, or has none
	const hostWith = (read: (() => Promise<PushProtection>) | undefined): Adapters =>
		fromPartial({
			repo: 'o/app',
			codeHost: read === undefined ? {} : { pushProtection: read }
		});
	const lines = async (read: (() => Promise<PushProtection>) | undefined) =>
		(await runChecks([pushProtectionCheck], options(), false, { adapters: hostWith(read) })).lines;

	it('warns, naming the setting to turn on, when the Code host says push protection is off', async () => {
		const [line, ...rest] = await lines(() => Promise.resolve('no'));
		expect(rest).toEqual([]);
		expect(line).toMatchObject({ name: 'push protection', status: 'warn', summary: null });
		expect(line?.detail).toContain('o/app');
		expect(line?.detail).toContain('Push protection');
	});

	it('says nothing when it is on, when the Code host cannot tell, and when it has no such read', async () => {
		expect(await lines(() => Promise.resolve('yes'))).toEqual([]);
		expect(await lines(() => Promise.resolve('unknown'))).toEqual([]);
		expect(await lines(undefined)).toEqual([]);
	});

	it('says nothing, and is no failure, when the read itself fails', async () => {
		expect(await lines(() => Promise.reject(new Error('403 Forbidden')))).toEqual([]);
	});

	it('says nothing when there are no adapters to read it by', async () => {
		expect((await runChecks([pushProtectionCheck], options(), false)).lines).toEqual([]);
	});
});

describe('the issueStatus check', () => {
	const loaded = (issueStatus: boolean) => ({
		config: fromPartial<Config>({ issueStatus }),
		rules: null
	});
	const reading = (answer: () => Promise<string>): Adapters =>
		fromPartial({ checkIssueStatuses: answer });

	it('says what the adapter found when the repo holds the statuses Nightjar writes', async () => {
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: reading(() => Promise.resolve('o/app has the statuses')),
			loaded: loaded(true)
		});
		expect(lines).toEqual([
			{ name: 'issueStatus', status: 'ok', detail: 'o/app has the statuses', summary: null }
		]);
	});

	it('fails with what the adapter says is missing, without throwing', async () => {
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: reading(() => Promise.reject(new Error('o/app lacks In review.'))),
			loaded: loaded(true)
		});
		expect(lines).toEqual([
			{ name: 'issueStatus', status: 'fail', detail: 'o/app lacks In review.', summary: null }
		]);
	});

	it('says nothing with issueStatus off, and reads nothing', async () => {
		let read = false;
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: reading(() => {
				read = true;
				return Promise.resolve('read');
			}),
			loaded: loaded(false)
		});
		expect(lines).toEqual([]);
		expect(read).toBe(false);
	});

	it('says nothing on a Tracker whose statuses cannot be read', async () => {
		const { lines } = await runChecks([issueStatusCheck], options(), false, {
			adapters: fromPartial<Adapters>({}),
			loaded: loaded(true)
		});
		expect(lines).toEqual([]);
	});
});
