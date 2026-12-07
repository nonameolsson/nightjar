// `nightjar mcp`: serves the tools of src/mcp.ts to one MCP client over stdio (docs/adr/0035). The client starts it as a process in the repo, as `claude mcp add nightjar -- nightjar mcp` does; it answers until the client closes its stdin. stdout carries the protocol alone, so anything Nightjar says while it serves goes to stderr.
import { homedir } from 'node:os';
import type { Readable, Writable } from 'node:stream';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { z } from 'zod';
import { makeAdapters } from './adapters.js';
import type { AzureDevOpsRequest } from './azure-devops/index.js';
import type { Remote } from './case-file-remote.js';
import { loadConfig } from './config.js';
import { run, type Env } from './git.js';
import type { GhRunner } from './github/api.js';
import {
	caseFile,
	logbook,
	session,
	signalAction,
	status,
	stop,
	type McpDeps,
	type ToolAnswer
} from './mcp.js';
import { recordedRepos } from './repo-record.js';
import { why } from './say.js';
import { openOnce } from './ui-tracker.js';
import { packageVersion } from './version.js';

export const MCP_USAGE = `usage: nightjar mcp

  serve this repo's builds to an MCP client over stdio: read the run's status, a Feature's Case file and Logbook, and a Session; Give the Go, Take over and Stop, as the page's buttons do
  add it to Claude Code, in the repo: claude mcp add nightjar -- nightjar mcp`;

export interface McpHost {
	readonly cwd: string;
	readonly env: Env;
	// answers every Azure DevOps call; a spec passes a fake Azure DevOps
	readonly request?: AzureDevOpsRequest;
	// runs every `gh` call; a spec passes a fake GitHub
	readonly gh?: GhRunner;
	readonly alive?: (pid: number) => boolean;
	// the protocol's two streams; the process's own unless a spec passes a pair
	readonly stdin?: Readable;
	readonly stdout?: Writable;
}

// The answer as the protocol carries it: the text, and the data beside it where there is some
const result = (a: ToolAnswer) => ({
	content: [{ type: 'text' as const, text: a.text }],
	...(a.data === undefined ? {} : { structuredContent: a.data }),
	...(a.isError === undefined ? {} : { isError: true })
});

// A tool that throws answers with why, as an error the model reads, and the server serves on
const answering =
	<A>(tool: (args: A) => ToolAnswer | Promise<ToolAnswer>) =>
	async (args: A) => {
		try {
			return result(await tool(args));
		} catch (fault) {
			return result({ text: `nightjar: ${why(fault)}`, isError: true });
		}
	};

const FEATURE = z.object({
	feature: z.string().describe("The Feature's id on the Tracker: 42, #42 or PROJ-123")
});

const READ = { readOnlyHint: true, openWorldHint: false } as const;

// The server, its tools named as the person knows them from the page and the commands
export function nightjarServer(deps: McpDeps): McpServer {
	const server = new McpServer(
		{ name: 'nightjar', version: packageVersion() },
		{
			capabilities: { tools: {} },
			instructions:
				"Nightjar builds this repo's Features from its Tracker, one draft pull request per Feature. Read `status` first. Give the Go and Take over write a Signal on the Tracker in the signed-in person's name, and Give the Go starts a build that spends money: use them only when the person asks."
		}
	);
	server.registerTool(
		'status',
		{
			title: 'Status',
			description:
				"Whether this repo's run is going, the latest Build of each Feature (Queued, Building, Handed back, Draft opened, Failed or Stopped, with why and its draft), and what waits on the person. Reads .factory/ alone.",
			annotations: READ
		},
		answering(() => status(deps))
	);
	server.registerTool(
		'case_file',
		{
			title: 'Case file',
			description:
				"A Feature's Case file, as `nightjar diagnose` prints it: where it stands, its Logbook, the last gate report, refused calls, the end of its failed Sessions, faults, cost, its worktree and branch, and what the Tracker and the Code host say. Use it to find why a Feature stopped or failed.",
			inputSchema: FEATURE.extend({
				offline: z
					.boolean()
					.optional()
					.describe('Make no Tracker or Code host call; this machine alone')
			}),
			annotations: { readOnlyHint: true, openWorldHint: true }
		},
		answering(({ feature, offline }) => caseFile(deps, feature, offline ?? false))
	);
	server.registerTool(
		'logbook',
		{
			title: 'Logbook',
			description:
				"A Feature's Logbook, as `nightjar logbook FEATURE` prints it: each Session and each decision of Nightjar's, in order, with each Session's id.",
			inputSchema: FEATURE,
			annotations: READ
		},
		answering(({ feature }) => logbook(deps, feature))
	);
	server.registerTool(
		'session',
		{
			title: 'Session',
			description:
				"One Session, as `nightjar logbook --session ID` prints it: the Coding agent's text and a line per tool call. Take the id from the Logbook.",
			inputSchema: z.object({
				id: z.string().describe("The Session's id, as the Logbook names it"),
				full: z.boolean().optional().describe("Add each tool call's result")
			}),
			annotations: READ
		},
		answering(({ id, full }) => session(deps, id, full ?? false))
	);
	server.registerTool(
		'give_go',
		{
			title: 'Give the Go',
			description:
				"Put the Go on a Feature whose latest Build Failed, was Handed back or was Stopped, so Nightjar builds it again; takes off needs info and needs a person. A build spends money: only when the person asks. Refused where the page's Fleet would not offer it.",
			inputSchema: FEATURE,
			annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true }
		},
		answering(({ feature }) => signalAction(deps, 'giveGo', feature))
	);
	server.registerTool(
		'take_over',
		{
			title: 'Take over',
			description:
				'Put needs a person on a Feature and take the Go off, so Nightjar leaves it to the person. Offered on a Feature that is Queued, Building, Failed or has its draft.',
			inputSchema: FEATURE,
			annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true }
		},
		answering(({ feature }) => signalAction(deps, 'takeOver', feature))
	);
	server.registerTool(
		'stop',
		{
			title: 'Stop',
			description:
				"End a Feature's running Build and free its Slot; the run puts needs a person on it. The Ticket being built is built again from the start when the Feature next gets the Go.",
			inputSchema: FEATURE,
			annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false }
		},
		answering(({ feature }) => stop(deps, feature))
	);
	return server;
}

// The Tracker and the Code host, or why there are none; made once, on the first tool that needs them
function remoteOf(root: string, host: McpHost, env: Env): () => Promise<Remote> {
	return openOnce(async (): Promise<Remote> => {
		try {
			const adapters = await makeAdapters(loadConfig(root), root, env, {
				...(host.request === undefined ? {} : { request: host.request }),
				...(host.gh === undefined ? {} : { gh: host.gh })
			});
			return { kind: 'hosts', tracker: adapters.tracker, codeHost: adapters.codeHost };
		} catch (fault) {
			return { kind: 'failed', reason: why(fault) };
		}
	});
}

export async function runMcpCommand(argv: readonly string[], host: McpHost): Promise<number> {
	if (argv.length > 0) {
		console.error(
			`nightjar: ${['--help', '-h'].includes(argv[0] ?? '') ? '' : `unknown argument ${argv[0] ?? ''}\n\n`}${MCP_USAGE}`
		);
		return ['--help', '-h'].includes(argv[0] ?? '') ? 0 : 2;
	}
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, host.env);
	if (!top.ok) {
		console.error('nightjar: not inside a git checkout; start mcp in the repo.');
		return 2;
	}
	const root = top.out.trim();
	const env: Env = { ...host.env, GIT_TERMINAL_PROMPT: '0' };
	const deps: McpDeps = {
		root,
		env,
		remote: remoteOf(root, host, env),
		repos: () => recordedRepos(host.env.HOME ?? homedir()).map((r) => r.root),
		...(host.alive === undefined ? {} : { alive: host.alive })
	};
	// stdout is the protocol's: a line an Adapter prints would break it
	const log = console.log;
	console.log = console.error;
	try {
		const transport = new StdioServerTransport(host.stdin, host.stdout);
		await new Promise<void>((done) => {
			serveStdio(() => nightjarServer(deps), {
				transport,
				onerror: (fault) => console.error(`nightjar: ${why(fault)}`)
			});
			// serveStdio closes the connection when the client closes stdin
			const closed = transport.onclose;
			transport.onclose = () => {
				closed?.();
				done();
			};
		});
		return 0;
	} finally {
		console.log = log;
	}
}
