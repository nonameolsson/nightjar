// `nightjar ui`: the argument, the repo root, the Tracker the page reads, and keeping the page up until it is told to stop.
import { homedir } from 'node:os';
import type { AzureDevOpsRequest } from './azure-devops/index.js';
import { loadPersonConfig, type PersonConfig } from './person-config.js';
import { recordedRepos } from './repo-record.js';
import type { GhRunner } from './github/api.js';
import { run, type Env } from './git.js';
import { say, why } from './say.js';
import { startUi, UI_PORT } from './ui.js';
import type { FleetLimits } from './ui-fleet.js';
import { closerOf } from './ui-shortlist-close.js';
import { sweepsFrom } from './ui-sweeps.js';
import { detailFrom, listsFrom, openOnce, openPageTracker, remoteFrom } from './ui-tracker.js';

export const UI_USAGE = `usage: nightjar ui [--port PORT] [--allow-host NAME]

  --port PORT        listen on this port, 4545 by default
  --allow-host NAME  also answer behind a proxy under NAME`;

export interface UiHost {
	readonly cwd: string;
	readonly env: Env;
	// ends the page; Ctrl-C or SIGTERM unless a spec passes its own
	readonly stop?: AbortSignal;
	// answers every Azure DevOps call; a spec passes a fake Azure DevOps
	readonly request?: AzureDevOpsRequest;
	// runs every `gh` call; a spec passes a fake GitHub
	readonly gh?: GhRunner;
	// the page's clock, which judges a Build Stuck; the machine's unless a spec passes its own
	readonly now?: () => Date;
}

// A lowercase DNS name with a dot, whose last label is not all digits: no scheme, port, path, wildcard or IP address, and not `localhost`.
const DNS_NAME =
	/^(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;
const isDnsName = (name: string) =>
	DNS_NAME.test(name) && !/^\d+$/.test(name.split('.').at(-1) ?? '');

// The port and the one extra host, or the line that says what is wrong with the arguments. There is no flag for the address: the page is on 127.0.0.1 only (docs/adr/0031).
function parseArgs(argv: readonly string[]): { port: number; allowHost?: string } | string {
	let port = UI_PORT;
	let allowHost: string | undefined;
	for (let i = 0; i < argv.length; i += 2) {
		const flag = argv[i];
		const value = argv[i + 1];
		if ((flag !== '--port' && flag !== '--allow-host') || value === undefined)
			return `unknown argument ${flag === '--port' || flag === '--allow-host' ? `${flag} needs a value` : (flag ?? '')}`;
		if (flag === '--port') {
			const n = /^\d+$/.test(value) ? Number(value) : NaN;
			if (!(n <= 65535)) return `--port needs a number from 0 to 65535, not ${value}`;
			port = n;
		} else {
			if (!isDnsName(value))
				return `--allow-host needs a lowercase DNS name such as my-mac.tail1234.ts.net, not ${value}`;
			allowHost = value;
		}
	}
	return allowHost === undefined ? { port } : { port, allowHost };
}

function onSignals(): AbortSignal {
	const stop = new AbortController();
	process.once('SIGINT', () => stop.abort());
	process.once('SIGTERM', () => stop.abort());
	return stop.signal;
}

// The person's own limits for the Fleet's Stuck and Costly
const limitsOf = (person: PersonConfig): FleetLimits => ({
	stuckMs: person.stuckMinutes * 60_000,
	costlyShare: person.costlyShare
});

export async function runUiCommand(argv: readonly string[], host: UiHost): Promise<number> {
	const args = parseArgs(argv);
	if (typeof args === 'string') {
		console.error(`nightjar: ${args}\n\n${UI_USAGE}`);
		return 2;
	}
	const { port, allowHost } = args;
	const top = await run('git', ['rev-parse', '--show-toplevel'], host.cwd, host.env);
	if (!top.ok) {
		console.error('nightjar: not inside a git checkout; run ui in the repo.');
		return 2;
	}
	const root = top.out.trim();
	const env: Env = { ...host.env, GIT_TERMINAL_PROMPT: '0' };
	const seams = {
		...(host.request === undefined ? {} : { request: host.request }),
		...(host.gh === undefined ? {} : { gh: host.gh })
	};
	// one Tracker for the lists and the Feature detail panel, opened on the first read
	const page = openOnce(() => openPageTracker(root, env, seams));
	try {
		// the person's own limits for Stuck and Costly; a wrong value is a fault they can read, not a silent default
		let limits = limitsOf(loadPersonConfig(host.env));
		const ui = await startUi({
			root,
			port,
			...(allowHost === undefined ? {} : { allowHost }),
			...(host.now === undefined ? {} : { now: host.now }),
			limits: () => {
				try {
					limits = limitsOf(loadPersonConfig(host.env));
				} catch {
					// a file that breaks while the page is up leaves the last good limits in force; the Settings page says what is wrong with it
				}
				return limits;
			},
			// the lists are read only; its writes are a Signal the person presses on the Fleet (docs/adr/0021), which never assigns, comments or moves a Tracker state, the boxes it ticks in a Status note (`notes`), the Feature a Survey's card makes (`features`), and the comment and close of a Shortlist's row (`closer`)
			tracker: listsFrom(page),
			// a pick or a Keep or Undo ticks its step in the Feature's Status note, an edit that notifies no one (docs/adr/0066)
			notes: async () => {
				const tracker = (await page()).hosts?.tracker;
				if (tracker === undefined) throw new Error('the page holds no Tracker');
				return tracker;
			},
			signals: async () => {
				const { writer } = await page();
				if (writer === undefined) throw new Error('the Tracker cannot take a Signal from the page');
				return writer;
			},
			// a save of Repo settings, pushed and opened as a draft pull request (docs/adr/0067)
			repoSettings: async () => {
				const codeHost = (await page()).hosts?.codeHost;
				if (codeHost === undefined) throw new Error('the page holds no Code host');
				return codeHost;
			},
			// a person's pick on one of their Open issues, posted as their reply on the pull request (docs/adr/0054)
			replies: async () => {
				const codeHost = (await page()).hosts?.codeHost;
				if (codeHost?.questions === undefined || codeHost.answer === undefined)
					return 'the Code host cannot take a reply from the page';
				return {
					questions: (pull, scope) => codeHost.questions?.(pull, scope) ?? Promise.resolve([]),
					answer: (pull, question, body) =>
						codeHost.answer?.(pull, question, body) ?? Promise.resolve(),
					comment: (pull, body) => codeHost.comment(pull, body)
				};
			},
			// the Survey tab's Make this the Feature makes a candidate's Feature and its Tickets, with no Signal, as `nightjar create` does; a Tracker that cannot make one is said on each card
			features: async () =>
				(await page()).maker ?? 'the Tracker cannot make a Feature from the page',
			// the Shortlist tab's Close posts the person's comment on an issue and closes it (docs/adr/1658)
			closer: async () => closerOf((await page()).hosts?.tracker),
			feature: detailFrom(page),
			// a Feature's Case file, which reads the same Tracker and Code host, and writes nothing
			remote: remoteFrom(page),
			env,
			// the repos the person's runs build in, read afresh for each drawing of the Fleet
			repos: () => recordedRepos(host.env.HOME ?? homedir()),
			// the Sweeps and their Features' pull requests, read with the Tracker and shown as grids on the Fleet (docs/adr/0023)
			sweeps: sweepsFrom(page, {
				root,
				repos: () => recordedRepos(host.env.HOME ?? homedir())
			}),
			// read-only (docs/adr/0014): the open pull requests every minute, and whether one that left them merged; the Measures ask for the rest an hour apart at the most
			codeHost: async () => (await page()).codeHost,
			// the same, for each other repo the person's runs build in, so its Features read Pull request and Merged on the Fleet
			codeHostOf: async (repo) => (await page()).codeHostOf?.(repo)
		});
		say(`http://127.0.0.1:${String(ui.port)}  (Ctrl-C to stop)`);
		if (allowHost !== undefined)
			say(
				`also answers https://${allowHost}, as a proxy forwards it; anyone it lets through can give the Go, reply on your pull requests as you, close an issue your Shortlist proposes to close and change your limits`
			);
		const stop = host.stop ?? onSignals();
		await new Promise<void>((done) => {
			if (stop.aborted) done();
			stop.addEventListener('abort', () => done(), { once: true });
		});
		await ui.close();
		return 0;
	} catch (fault) {
		if (fault instanceof Error && 'code' in fault && fault.code === 'EADDRINUSE') {
			console.error(
				`nightjar: port ${String(port)} is taken; stop what uses it or pick another with --port.`
			);
		} else console.error(`nightjar: ${why(fault)}`);
		return 2;
	}
}
