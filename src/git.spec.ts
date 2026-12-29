import { describe, expect, it } from 'vitest';
import { run, type RunOptions } from './git.js';

const sh = (script: string, options?: RunOptions) =>
	run('sh', ['-c', script], process.cwd(), process.env, options);

describe('run', () => {
	it('keeps what a failed command wrote to stderr', async () => {
		const got = await sh('echo "fatal: no such ref" >&2; exit 128');
		expect(got).toMatchObject({ ok: false, err: 'fatal: no such ref\n', missing: false });
	});

	it('says the output passed the limit when a command printed more than it holds', async () => {
		const got = await sh('i=0; while [ $i -lt 100 ]; do echo 0123456789; i=$((i+1)); done', {
			maxBuffer: 64
		});
		expect(got.ok).toBe(false);
		expect(got.err).toBe('its output passed 64 bytes, so it was stopped');
	});

	it('takes more output than the default limit when asked to', async () => {
		const got = await sh('head -c 20000000 /dev/zero', { maxBuffer: 32 * 1024 * 1024 });
		expect(got.ok).toBe(true);
		expect(got.out).toHaveLength(20_000_000);
	});

	it('names the signal that stopped a silent command', async () => {
		const got = await sh('kill -9 $$');
		expect(got).toMatchObject({ ok: false, err: 'it was killed by SIGKILL' });
	});

	it('kills a command that takes longer than it may, though it ignores SIGTERM, and counts it as failed', async () => {
		const got = await sh('trap "" TERM; while :; do :; done', { timeoutMs: 100 });
		expect(got).toMatchObject({ ok: false, err: 'it was killed by SIGKILL', missing: false });
	});

	it('gives a command its input on stdin, and survives one that reads none of it', async () => {
		expect(await sh('cat', { input: 'a\0b\n' })).toMatchObject({ ok: true, out: 'a\0b\n' });
		expect(await sh('exit 0', { input: 'x'.repeat(1_000_000) })).toMatchObject({ ok: true });
	});

	it('names the exit code of a command that failed without a word', async () => {
		const got = await sh('exit 3');
		expect(got).toMatchObject({ ok: false, err: 'it exited with code 3 and wrote nothing' });
	});

	it('gives the exit code of a command that failed with a word, too', async () => {
		const got = await sh('echo "usage: git merge-tree" >&2; exit 129');
		expect(got).toMatchObject({ ok: false, code: 129 });
	});
});
