// A read GitHub answers 304 for costs no rate limit, so a gh that sends the last ETag back keeps polling cheap.
import { describe, expect, it } from 'vitest';
import type { Env, Run } from '../git.js';
import type { GhRunner } from './api.js';
import { conditionalGh } from './conditional.js';

const answered = (status: string, headers: string[], body: string, ok = true): Run => ({
	ok,
	out: `${[`HTTP/2.0 ${status}`, ...headers].join('\r\n')}\r\n\r\n${body}`,
	err: ok ? '' : `gh: HTTP ${status.slice(0, 3)}`,
	missing: false
});

// a gh that answers each call with the next reply and keeps the args it was called with
function scripted(...replies: Run[]): { gh: GhRunner; calls: string[][] } {
	const calls: string[][] = [];
	const gh: GhRunner = (args) => {
		calls.push([...args]);
		const next = replies.shift();
		if (next === undefined) throw new Error('no reply left');
		return Promise.resolve(next);
	};
	return { gh, calls };
}

describe('conditionalGh', () => {
	it('sends the last ETag back and gives the kept body when GitHub answers 304', async () => {
		const { gh, calls } = scripted(
			answered('200 OK', ['Etag: W/"v1"'], '[{"number":1}]'),
			answered('304 Not Modified', ['Etag: W/"v1"'], '', false)
		);
		const cheap = conditionalGh(gh);

		const first = await cheap(['api', 'repos/o/r/pulls']);
		const second = await cheap(['api', 'repos/o/r/pulls']);

		expect(first).toEqual({ ok: true, out: '[{"number":1}]', err: '', missing: false });
		expect(second).toEqual(first);
		expect(calls[0]).toEqual(['api', '-i', 'repos/o/r/pulls']);
		expect(calls[1]).toEqual(['api', '-i', '-H', 'If-None-Match: W/"v1"', 'repos/o/r/pulls']);
	});

	it('takes the new body and ETag when the read changed', async () => {
		const { gh, calls } = scripted(
			answered('200 OK', ['ETag: "a"'], '1'),
			answered('200 OK', ['ETag: "b"'], '2'),
			answered('304 Not Modified', [], '', false)
		);
		const cheap = conditionalGh(gh);

		await cheap(['api', 'p']);
		expect((await cheap(['api', 'p'])).out).toBe('2');
		expect((await cheap(['api', 'p'])).out).toBe('2');
		expect(calls[2]).toContain('If-None-Match: "b"');
	});

	it('gives a failure with its body and gh reason, headers taken out', async () => {
		const { gh } = scripted(answered('404 Not Found', [], '{"message":"Not Found"}', false));
		const got = await conditionalGh(gh)(['api', 'repos/o/r/labels/x']);
		expect(got).toEqual({
			ok: false,
			out: '{"message":"Not Found"}',
			err: 'gh: HTTP 404',
			missing: false
		});
	});

	it('leaves a job log read as it is, since a log is read once and kept nowhere', async () => {
		const plain: Run = { ok: true, out: 'line 1\n\nline 2', err: '', missing: false };
		const { gh, calls } = scripted(plain);
		const logs = ['api', 'repos/o/r/actions/jobs/7/logs'];

		expect(await conditionalGh(gh)(logs)).toEqual(plain);
		expect(calls).toEqual([logs]);
	});

	it('forgets the read used longest ago, not the one kept first', async () => {
		const { gh, calls } = scripted(
			answered('200 OK', ['ETag: "a"'], 'A'),
			answered('200 OK', ['ETag: "b"'], 'B'),
			answered('304 Not Modified', [], '', false),
			answered('200 OK', ['ETag: "c"'], 'C'),
			answered('304 Not Modified', [], '', false),
			answered('200 OK', ['ETag: "b"'], 'B')
		);
		const cheap = conditionalGh(gh, 2);

		await cheap(['api', 'a']);
		await cheap(['api', 'b']);
		await cheap(['api', 'a']);
		await cheap(['api', 'c']);
		expect((await cheap(['api', 'a'])).out).toBe('A');
		expect(calls[4]).toContain('If-None-Match: "a"');
		await cheap(['api', 'b']);
		expect(calls[5]).toEqual(['api', '-i', 'b']);
	});

	it('gives the answer as it is when it has no status line', async () => {
		const bare: Run = { ok: true, out: '{"login":"ann"}', err: '', missing: false };
		const { gh } = scripted(bare);
		expect(await conditionalGh(gh)(['api', 'user'])).toEqual(bare);
	});

	it('leaves writes, GraphQL and calls with flags as they are', async () => {
		const plain: Run = { ok: true, out: '{}', err: '', missing: false };
		const { gh, calls } = scripted(plain, plain, plain);
		const cheap = conditionalGh(gh);
		const write = ['api', '-X', 'POST', 'repos/o/r/labels', '-f', 'name=x'];
		const graphql = ['api', 'graphql', '-f', 'query=q'];

		await cheap(write);
		await cheap(graphql);
		await cheap(['pr', 'view', '1']);

		expect(calls).toEqual([write, graphql, ['pr', 'view', '1']]);
	});

	it("hands gh each call's own env, such as a Nightjar App's GH_TOKEN, on a read it keeps and on a call it leaves as it is", async () => {
		const replies = [
			answered('200 OK', ['ETag: "a"'], 'A'),
			answered('304 Not Modified', [], '', false),
			{ ok: true, out: '{}', err: '', missing: false } satisfies Run
		];
		const seen: (Env | undefined)[] = [];
		const gh: GhRunner = (_args, env) => {
			seen.push(env);
			const next = replies.shift();
			if (next === undefined) throw new Error('no reply left');
			return Promise.resolve(next);
		};
		const cheap = conditionalGh(gh);

		expect((await cheap(['api', 'p'], { GH_TOKEN: 'ghs_1' })).out).toBe('A');
		expect((await cheap(['api', 'p'], { GH_TOKEN: 'ghs_2' })).out).toBe('A');
		await cheap(['api', '-X', 'POST', 'p'], { GH_TOKEN: 'ghs_3' });

		expect(seen).toEqual([{ GH_TOKEN: 'ghs_1' }, { GH_TOKEN: 'ghs_2' }, { GH_TOKEN: 'ghs_3' }]);
	});
});
