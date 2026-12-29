// `nightjar app`: makes a Nightjar App (docs/adr/0051) from GitHub's App manifest flow. A one-page flow on 127.0.0.1 posts the manifest to GitHub; GitHub sends the person back with a code, which is traded for the App's key. The key goes to a file only the person can read, under their Nightjar config folder, and the App to their config.json; never to factory.json.
import { randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fetchRequest } from './azure-devops/api.js';
import { ConfigError } from './config.js';
import type { Env } from './git.js';
import {
	appManifest,
	ConversionFailure,
	convertManifest,
	installLink,
	newAppPage,
	settingsPage,
	type MadeApp
} from './github/app-manifest.js';
import type { AppRequest } from './github/app-token.js';
import { escape, html, styleElement, type Html } from './html.js';
import {
	APP_ID_VARIABLE,
	APP_KEY_VARIABLE,
	loadPersonConfig,
	personConfigObject,
	personConfigPath,
	writePersonConfig
} from './person-config.js';
import { say, why } from './say.js';
import { withTokens } from './stylesheet.js';
import { lookFile } from './ui-look.js';

export const APP_PORT = 4547;

export const APP_USAGE = `usage: nightjar app [--org ORG] [--replace] [--port PORT]

  --org ORG    make the App under the organization ORG, which you administer, as for a company's server
  --replace    make a new App in place of the one your config.json names; the old one stays on GitHub
  --port PORT  serve the page on this port, ${String(APP_PORT)} by default`;

export interface AppHost {
	readonly env: Env;
	// trades GitHub's code for the App; a spec passes a fake GitHub
	readonly request?: AppRequest;
	// ends the wait for GitHub; Ctrl-C or SIGTERM unless a spec passes its own
	readonly stop?: AbortSignal;
}

interface AppArgs {
	readonly org?: string;
	readonly replace: boolean;
	readonly port: number;
}

// A GitHub organization's login: letters, digits and single hyphens, at most 39.
const ORG = /^[A-Za-z0-9](?:-?[A-Za-z0-9]){0,38}$/;

// The arguments of `app`, or the line that says what is wrong with them.
function parseAppArgs(argv: readonly string[]): AppArgs | string {
	let org: string | undefined;
	let replace = false;
	let port = APP_PORT;
	for (let i = 0; i < argv.length; i += 1) {
		const flag = argv[i] ?? '';
		if (flag === '--replace') {
			replace = true;
			continue;
		}
		if (flag !== '--org' && flag !== '--port') return `unknown argument ${flag}`;
		const value = argv[i + 1];
		if (value === undefined || value.startsWith('--')) return `${flag} needs a value`;
		i += 1;
		if (flag === '--org') {
			if (!ORG.test(value))
				return `--org needs an organization's login, such as acme, not ${value}`;
			org = value;
		} else {
			const n = /^\d+$/.test(value) ? Number(value) : NaN;
			if (!(n <= 65535)) return `--port needs a number from 0 to 65535, not ${value}`;
			port = n;
		}
	}
	return { replace, port, ...(org === undefined ? {} : { org }) };
}

// What the flow answers one request with.
export interface Answer {
	readonly status: number;
	readonly body: Html;
}

// The App made and saved: where its key and config.json are, and where to install it.
export interface Saved {
	readonly app: MadeApp;
	readonly keyFile: string;
	readonly configPath: string;
	readonly link: string;
	// its settings on GitHub, where its logo goes
	readonly settings: string;
}

export interface AppFlowOptions {
	readonly env: Env;
	readonly request: AppRequest;
	// the page's own address, such as http://127.0.0.1:4547, known once it listens
	readonly origin: () => string;
	readonly org?: string;
	// a new unguessable state for each manifest page; random unless a spec passes its own
	readonly state?: () => string;
}

export interface AppFlow {
	// answers one GET: `/`, the manifest page, or `/callback`, where GitHub sends the person back
	answer(path: string): Promise<Answer>;
	// settles once an App is made and saved
	readonly saved: Promise<Saved>;
}

const STYLE = withTokens(`
body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.5 var(--sans); }
main { max-width: 36rem; margin: 4rem auto; padding: 0 1.5rem; }
h1 { font-size: 1.5rem; margin: 0 0 1rem; }
.muted { color: var(--muted); }
button, .button { display: inline-block; font: inherit; color: var(--ink); background: var(--surface-2); border: 1px solid var(--accent); border-radius: 6px; padding: 0.5rem 1rem; text-decoration: none; cursor: pointer; }
button:hover, .button:hover { background: var(--surface-3); }
code { font-size: 0.9em; }
a { color: inherit; text-underline-offset: 2px; }
.steps { padding-left: 1.5rem; }
.steps > li { margin-top: 2rem; }
.steps p { margin: 0.5rem 0 0; }
.logo { display: block; width: 96px; height: 96px; margin-top: 0.75rem; border-radius: 6px; }
`);

const page = (title: string, body: Html): Html => html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
${styleElement(STYLE)}
</head>
<body><main>
${body}
</main></body>
</html>
`;

// GitHub limits an App's name to 34 characters.
const MAX_NAME = 34;

// The headers the page is sent with: no script, no referrer, no picture but one the page itself holds, and a form that may post only to GitHub.
export const PAGE_HEADERS: Readonly<Record<string, string>> = {
	'Content-Type': 'text/html; charset=utf-8',
	'Cache-Control': 'no-store',
	'Referrer-Policy': 'no-referrer',
	'Content-Security-Policy':
		"default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action https://github.com; frame-ancestors 'none'"
};

const LOGO = 'nightjar-logo.png';
// the same file on the site, whose root is website/
const LOGO_LINK = `https://nonameolsson.github.io/nightjar/${LOGO}`;

// The logo inside the page itself, as the server stops once this page is sent.
const logoData = () => `data:image/png;base64,${lookFile(LOGO, 'website').toString('base64')}`;

const randomState = () => randomBytes(16).toString('hex');

// Saves the App: its key to a file only the person can read, beside config.json, then `app` in config.json, keeping its other keys. A fault before config.json is written leaves no key behind. Also gives config.json's `assignee`, which a run with an App needs.
export function saveApp(
	env: Env,
	app: MadeApp
): { keyFile: string; configPath: string; assignee: string | undefined } {
	const configPath = personConfigPath(env);
	const config = personConfigObject(configPath);
	const assignee = typeof config['assignee'] === 'string' ? config['assignee'] : undefined;
	const dir = dirname(configPath);
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	const keyFile = join(dir, `app-${String(app.id)}.pem`);
	writeFileSync(keyFile, app.pem, { mode: 0o600 });
	// a file that was there keeps its old mode through writeFileSync
	chmodSync(keyFile, 0o600);
	try {
		writePersonConfig(configPath, { ...config, app: { id: app.id, keyFile } });
	} catch (fault) {
		rmSync(keyFile, { force: true });
		throw fault;
	}
	return { keyFile, configPath, assignee };
}

// The manifest flow, apart from the server that carries it: each manifest page holds a new state, which GitHub's callback must hand back, once.
export function appFlow(o: AppFlowOptions): AppFlow {
	const newState = o.state ?? randomState;
	// read before anything is made on GitHub, so a missing file cannot fail a page after the App is saved
	const logo = escape(logoData());
	// the states of pages served and not yet called back, and those called back
	const open = new Set<string>();
	const used = new Set<string>();
	const suffix = randomBytes(3).toString('hex');
	const name = (
		o.org === undefined ? `nightjar-${suffix}` : `nightjar-${o.org.toLowerCase()}`
	).slice(0, MAX_NAME);
	let settle: (saved: Saved) => void = () => undefined;
	const saved = new Promise<Saved>((done) => {
		settle = done;
	});
	let made: Saved | null = null;

	const refuse = (status: number, reason: string): Answer => {
		say(`made no App: ${reason}`);
		return {
			status,
			body: page(
				'No Nightjar App made',
				html`<h1>No Nightjar App made</h1>
<p>${escape(reason)}</p>
<p><a class="button" href="/">Start again</a></p>`
			)
		};
	};

	const manifestPage = (): Answer => {
		const state = newState();
		open.add(state);
		const manifest = appManifest(name, `${o.origin()}/callback`);
		const where =
			o.org === undefined
				? html`your GitHub account`
				: html`the organization <strong>${escape(o.org)}</strong>`;
		return {
			status: 200,
			body: page(
				'Make a Nightjar App',
				html`<h1>Make a Nightjar App</h1>
<p>Nightjar will act on GitHub through a GitHub App of yours, so its comments, labels and draft pull requests are the App's bot's, not yours, and GitHub notifies you of them.</p>
<p>This makes the App under ${where}, with read and write on issues, pull requests and contents, read on checks, commit statuses, Actions and metadata, and no webhook.</p>
<form method="post" action="${escape(newAppPage(o.org, state))}">
<input type="hidden" name="manifest" value="${escape(JSON.stringify(manifest))}">
<button type="submit">Create the App on GitHub</button>
</form>
<p class="muted">GitHub shows the App before it makes it, and lets you change its name. Then it sends you back here, and Nightjar saves the App's private key where only you can read it.</p>`
			)
		};
	};

	const callback = async (params: URLSearchParams): Promise<Answer> => {
		const state = params.get('state') ?? '';
		const code = params.get('code') ?? '';
		const again = `start again at ${o.origin()}`;
		if (used.has(state))
			return refuse(
				409,
				`this link from GitHub was used already, and a code is good once: ${again}.`
			);
		if (made !== null) return refuse(409, `the Nightjar App ${made.app.slug} is made already.`);
		if (!open.has(state))
			return refuse(
				400,
				`this link carries no state this page gave, so it may not come from GitHub: ${again}.`
			);
		open.delete(state);
		used.add(state);
		if (code === '') return refuse(400, `GitHub sent no code to trade for the App: ${again}.`);
		let app: MadeApp;
		try {
			app = await convertManifest(o.request, code);
		} catch (fault) {
			if (!(fault instanceof ConversionFailure)) throw fault;
			return refuse(
				502,
				`${fault.message}. If GitHub made the App, delete it under Settings, Developer settings, GitHub Apps, then ${again}.`
			);
		}
		let where: ReturnType<typeof saveApp>;
		try {
			where = saveApp(o.env, app);
		} catch (fault) {
			return refuse(
				500,
				`could not save the App ${app.slug}: ${why(fault)}. Delete it under Settings, Developer settings, GitHub Apps on GitHub, then ${again}.`
			);
		}
		made = {
			app,
			keyFile: where.keyFile,
			configPath: where.configPath,
			link: installLink(app.slug),
			settings: settingsPage(o.org, app.slug)
		};
		sayMade(made, o.env, where.assignee);
		settle(made);
		return {
			status: 200,
			body: page(
				'Nightjar App made',
				html`<h1>Nightjar App made</h1>
<p>GitHub made <strong>${escape(app.name)}</strong> under ${escape(app.owner)}, and Nightjar saved its private key to <code>${escape(where.keyFile)}</code>.</p>
<p>Three steps are left. You can close this page after them.</p>
<ol class="steps">
<li><strong>Install it on the repos Nightjar builds in.</strong>
<p><a class="button" href="${escape(made.link)}" target="_blank">Install the App on GitHub</a></p></li>
<li><strong>Give it Nightjar's logo (optional).</strong>
<p>Without one, GitHub shows the owner's picture beside the App's comments. GitHub takes a logo only by hand.</p>
<img class="logo" src="${logo}" alt="Nightjar's logo, a nightjar in front of a yellow moon" width="96" height="96">
<p><a href="${logo}" download="${LOGO}">Download the logo</a>, then upload it under <strong>Display information</strong> in <a href="${escape(made.settings)}" target="_blank">the App's settings</a>.</p></li>
<li><strong>Check the setup.</strong>
<p>Run <code>nightjar doctor</code> in a repo Nightjar builds in.</p></li>
</ol>`
			)
		};
	};

	return {
		saved,
		async answer(path) {
			const url = new URL(path, 'http://127.0.0.1');
			if (url.pathname === '/') return manifestPage();
			if (url.pathname === '/callback') return callback(url.searchParams);
			return { status: 404, body: page('Not found', html`<h1>Not found</h1>`) };
		}
	};
}

function onSignals(): AbortSignal {
	const stop = new AbortController();
	process.once('SIGINT', () => stop.abort());
	process.once('SIGTERM', () => stop.abort());
	return stop.signal;
}

// The lines said once the App is saved: where it went, and what is left for the person to do.
function sayMade(saved: Saved, env: Env, assignee: string | undefined): void {
	const { app, keyFile, configPath, link, settings } = saved;
	say(`made the Nightjar App ${app.slug} (ID ${String(app.id)}) under ${app.owner}`);
	say(`wrote its private key to ${keyFile}, readable only by you`);
	say(`wrote "app" to ${configPath}`);
	if (env[APP_ID_VARIABLE] || env[APP_KEY_VARIABLE])
		say(
			`${APP_ID_VARIABLE} and ${APP_KEY_VARIABLE} are set here, and win over config.json: unset them for runs to use the new App`
		);
	if (assignee === undefined)
		say(
			`add "assignee", your GitHub login, to ${configPath}: with the App a run needs it to know whose Features it builds`
		);
	say(`next: install the App on the repos Nightjar builds in: ${link}`);
	say(
		`optional: give the App Nightjar's logo, ${LOGO_LINK}, under Display information: ${settings}`
	);
	say('then run `nightjar doctor`');
}

export async function runAppCommand(argv: readonly string[], host: AppHost): Promise<number> {
	const args = parseAppArgs(argv);
	if (typeof args === 'string') {
		console.error(`nightjar: ${args}\n\n${APP_USAGE}`);
		return 2;
	}
	try {
		// a config.json Nightjar cannot read is said now, before anything is made on GitHub
		const person = loadPersonConfig(host.env);
		if (person.app !== undefined && !args.replace) {
			console.error(
				`nightjar: ${personConfigPath(host.env)} names the Nightjar App ${String(person.app.id)} already; run \`nightjar app --replace\` to make a new one in its place.`
			);
			return 2;
		}
	} catch (fault) {
		if (!(fault instanceof ConfigError)) throw fault;
		console.error(`nightjar: ${fault.message}`);
		return 2;
	}
	let port = args.port;
	const origin = () => `http://127.0.0.1:${String(port)}`;
	const flow = appFlow({
		env: host.env,
		request: host.request ?? fetchRequest,
		origin,
		...(args.org === undefined ? {} : { org: args.org })
	});
	const server = createServer((req, res) => {
		// only this machine's own address, so a page elsewhere cannot reach the flow through another name for it
		const hosts = [`127.0.0.1:${String(port)}`, `localhost:${String(port)}`];
		if (req.method !== 'GET' || !hosts.includes(req.headers.host ?? '')) {
			res.writeHead(req.method === 'GET' ? 403 : 405, { 'Content-Type': 'text/plain' });
			res.end(req.method === 'GET' ? 'not this address\n' : 'GET only\n');
			return;
		}
		flow.answer(req.url ?? '/').then(
			(answer) => {
				res.writeHead(answer.status, PAGE_HEADERS);
				res.end(answer.body);
			},
			(fault: unknown) => {
				say(`made no App: ${why(fault)}`);
				res.writeHead(500, { 'Content-Type': 'text/plain' });
				res.end(`${why(fault)}\n`);
			}
		);
	});
	try {
		await new Promise<void>((done, fail) => {
			server.once('error', fail);
			server.listen(args.port, '127.0.0.1', () => {
				const bound = server.address();
				if (bound !== null && typeof bound !== 'string') port = bound.port;
				done();
			});
		});
	} catch (fault) {
		if (fault instanceof Error && 'code' in fault && fault.code === 'EADDRINUSE') {
			console.error(
				`nightjar: port ${String(args.port)} is taken; stop what uses it or pick another with --port.`
			);
		} else console.error(`nightjar: ${why(fault)}`);
		return 2;
	}
	say(
		`open ${origin()} in your browser to make the Nightjar App${args.org === undefined ? '' : ` under ${args.org}`} (Ctrl-C to stop)`
	);
	const stop = host.stop ?? onSignals();
	const saved = await Promise.race([
		flow.saved,
		new Promise<null>((done) => {
			if (stop.aborted) done(null);
			stop.addEventListener('abort', () => done(null), { once: true });
		})
	]);
	// the last page is sent before the server goes; a browser that holds its connection open is let go a moment later
	await new Promise<void>((closed) => {
		server.close(() => closed());
		server.closeIdleConnections();
		setTimeout(() => server.closeAllConnections(), 1000).unref();
	});
	if (saved === null) {
		say('stopped; no App was made');
		return 1;
	}
	return 0;
}
