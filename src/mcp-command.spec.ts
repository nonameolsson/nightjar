// `nightjar mcp` end to end over a pair of streams in a real git repo: a client's handshake, the tool list and one call, then the end of stdin. No login, no run alive.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { runMcpCommand } from './mcp-command.js';

let root: string;
beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), 'nightjar-mcp-command-')));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe('nightjar mcp', () => {
	it('answers a client over stdio with its seven tools, and ends when the client closes stdin', async () => {
		execFileSync('git', ['init', '-q'], { cwd: root });
		const stdin = new PassThrough();
		const stdout = new PassThrough();
		// a JSON-RPC message as the spec reads it: its id, and the rest kept for toMatchObject
		const message = z.looseObject({ id: z.number().optional() });
		const lines: z.infer<typeof message>[] = [];
		let buffer = '';
		stdout.on('data', (chunk: Buffer) => {
			buffer += chunk.toString();
			const parts = buffer.split('\n');
			buffer = parts.pop() ?? '';
			for (const p of parts) if (p.trim() !== '') lines.push(message.parse(JSON.parse(p)));
		});
		const answered = (id: number) =>
			new Promise<z.infer<typeof message>>((done) => {
				const look = () => {
					const found = lines.find((l) => l.id === id);
					if (found === undefined) setTimeout(look, 5);
					else done(found);
				};
				look();
			});
		const send = (message: object) => stdin.write(`${JSON.stringify(message)}\n`);
		const ended = runMcpCommand([], {
			cwd: root,
			env: { PATH: process.env.PATH, HOME: root },
			alive: () => false,
			stdin,
			stdout
		});
		send({
			jsonrpc: '2.0',
			id: 1,
			method: 'initialize',
			params: {
				protocolVersion: '2025-06-18',
				capabilities: {},
				clientInfo: { name: 'spec', version: '1' }
			}
		});
		expect(await answered(1)).toMatchObject({ result: { serverInfo: { name: 'nightjar' } } });
		send({ jsonrpc: '2.0', method: 'notifications/initialized' });
		send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
		const listed = z
			.object({ result: z.object({ tools: z.array(z.object({ name: z.string() })) }) })
			.parse(await answered(2));
		expect(listed.result.tools.map((x) => x.name)).toEqual([
			'status',
			'case_file',
			'logbook',
			'session',
			'give_go',
			'take_over',
			'stop'
		]);
		send({
			jsonrpc: '2.0',
			id: 3,
			method: 'tools/call',
			params: { name: 'status', arguments: {} }
		});
		expect(await answered(3)).toMatchObject({
			result: { structuredContent: { run: 'off' } }
		});
		stdin.end();
		expect(await ended).toBe(0);
	});

	it('refuses an argument, and a folder that is no git checkout', async () => {
		const host = { cwd: root, env: { PATH: process.env.PATH, HOME: root } };
		expect(await runMcpCommand(['--port'], host)).toBe(2);
		expect(await runMcpCommand([], host)).toBe(2);
	});
});
