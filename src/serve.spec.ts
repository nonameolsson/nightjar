import { connect, createServer } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import { startServe } from './serve.js';

const open = (port: number) =>
	new Promise<boolean>((done) => {
		const socket = connect({ port, host: '127.0.0.1' });
		socket.once('connect', () => {
			socket.destroy();
			done(true);
		});
		socket.once('error', () => done(false));
	});

const LISTEN = `node -e "require('net').createServer().listen(Number(process.env.WEB_PORT),'127.0.0.1')"`;

describe('startServe', () => {
	it('waits for the port, hands the command its environment, and ends it on stop', async () => {
		// an ephemeral port, clear of the reserved block that other specs run a whole Nightjar on
		const port = await new Promise<number>((done) => {
			const probe = createServer();
			probe.listen(0, '127.0.0.1', () => {
				const address = probe.address();
				if (address === null || typeof address === 'string') throw new Error('no port');
				const { port: got } = address;
				probe.close(() => done(got));
			});
		});
		const served = await startServe(
			LISTEN,
			process.cwd(),
			{ ...process.env, WEB_PORT: String(port) },
			port
		);
		expect(served.ok).toBe(true);
		expect(await open(port)).toBe(true);
		if (served.ok) await served.stop();
		// the kernel closes the listener a moment after the process ends, longer when the machine is loaded
		await vi.waitFor(async () => expect(await open(port)).toBe(false), { timeout: 10_000 });
	});

	it('fails with what the command said when it exits before it listens', async () => {
		const served = await startServe('echo no config >&2; exit 3', process.cwd(), process.env, 4999);
		expect(served).toMatchObject({ ok: false });
		expect(!served.ok && served.tail).toContain('exited with code 3');
		expect(!served.ok && served.tail).toContain('no config');
	});

	it('starts a command that listens on no port, without waiting', async () => {
		const served = await startServe('sleep 30', process.cwd(), process.env, null);
		expect(served.ok).toBe(true);
		if (served.ok) await served.stop();
	});
});
