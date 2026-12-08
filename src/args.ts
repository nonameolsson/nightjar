// The `nightjar` command's arguments.
import type { Env } from './git.js';
import { MAX_PARALLEL, MIN_POLL_SECONDS } from './person-config.js';

export const USAGE = `usage: nightjar <build <FEATURE | --watch | --once> | doctor [FEATURE]> [--use-api-key] [--profile NAME] [--model M] [--effort LEVEL] [--poll SECONDS] [--parallel N]

  build FEATURE  build that Feature, by its id (42, #42, PROJ-123), now; plain "nightjar FEATURE" does the same
  --watch        build the Features assigned to you with the Go, oldest first, and look again every 2 minutes (pollSeconds in config.json)
  --poll SECONDS with --watch only: look again after this many seconds (at least 30), over config.json's pollSeconds
  --parallel N   with --watch or --once only: hold N Slots, so N Features build at once (1 to 8), over config.json's parallel
  --once         build the oldest Feature assigned to you with the Go, then exit
  doctor         check this machine and list the Features it would build, building nothing (--dry-run is the old name)
  doctor FEATURE check that Feature's open Tickets against the Ticket contract, changing nothing; exits 1 when one fails
  --use-api-key  let the sessions bill ANTHROPIC_API_KEY instead of your Claude plan
  --profile NAME run the sessions as the Claude login in ~/.claude-NAME (a path is the folder itself, default is ~/.claude); over config.json's profile
  --model M      the model of every session, over a Ticket's own line and factory.json
  --effort LEVEL the effort of every session, over a Ticket's own line and factory.json
  --version, -v  print the installed version

       nightjar init [--yes] [--dry-run] [--no-tour] [--check CMD] ...   write factory.json, create the Signal labels, check the logins; asks for the Tracker and Code host, or on a terminal confirms what it guessed and then makes your first Feature and builds it once you give it the Go (--no-tour does not); --yes asks nothing; --dry-run only shows what it would do; --skills only copies the nightjar plugin's skills into .claude/skills
       nightjar create [--dry-run] FILE   make a Feature and its Tickets on the Tracker from a Feature file
       nightjar sweep ID [--go]   make one Feature under a Sweep (an item one level above a Feature, with a **Repos:** line and the Tickets every repo gets) for each listed repo that has none, with a **Repo:** line and its own copies of the Tickets; --go also assigns each new Feature to you and gives it the Go. It never edits a Feature that exists
       nightjar ui [--port PORT] [--allow-host NAME]  serve a page about this repo's builds on http://127.0.0.1:4545 (127.0.0.1 only; NAME also answers behind a proxy), read from .factory/
       nightjar preflight FEATURE  run that Feature's Preflight now, before its Go: setup in the worktree a build would use, then one read-only Session (preflight.usd and preflight.minutes, $1 and 10 by default) that says buildable, questions or out of reach; it changes no Signal and posts no comment, and exits 1 unless buildable
       nightjar retro [--create]  read the Sessions of the last 30 days that failed or were handed back, and have one read-only Session (at most $3 and 10 minutes) propose changes to this repo's guidance as a Feature file in .factory/plans/; --create makes it on the Tracker, with no Signal
       nightjar survey [PATH] [--create]  measure this repo from git (the largest files, the most changed of the last 90 days, the pairs that change together, the source files no test names), and have one read-only Session (at most $3 and 10 minutes) propose one refactor of code that is hard to change as a Feature file in .factory/plans/; PATH narrows it to a folder or file; --create makes it on the Tracker, with no Signal
       nightjar explore ISSUE  investigate that issue, assigned to you and carrying the explore Signal, in one sandboxed Session (at most $3 and 20 minutes; explore in factory.json raises them) in a worktree thrown away after it, and post its cause as one comment; builds nothing
       nightjar logbook FEATURE [--follow]  print that Feature's Logbook (its Sessions and Nightjar's decisions, in order, with each Transcript's path), read from .factory/; --follow then keeps printing each new decision and the running Session's lines until the build ends
       nightjar logbook --session ID [--full] [--follow]  print one Session: the Coding agent's text and a line per Tool call; --full adds each tool result; --follow keeps printing a running Session's new lines until it ends
       nightjar diagnose FEATURE [--out FILE] [--offline]  print that Feature's Case file: one Markdown document of what Nightjar knows of it, in fixed sections, sized and cleaned to paste into a conversation, read from .factory/ and git on this machine and from the Tracker and the Code host; --out writes it to FILE; --offline makes no Tracker or Code host call
       nightjar mcp   serve this repo's builds to an MCP client, such as Claude Code, over stdio: read the run's status, a Feature's Case file and Logbook, and a Session; Give the Go, Take over and Stop, as the page's buttons do (claude mcp add nightjar -- nightjar mcp)
       nightjar repair-ledger [--dry-run]  set each line of .factory/runs.jsonl that counted a resumed Session's earlier runs again (a Quick or fix round recorded before Nightjar took a resumed run's own spend) to that round's own spend, read from its Transcript; it keeps the ledger as it was beside it, and --dry-run only prints what it would change
       nightjar intake [--port PORT] [--host HOST]  take the webhooks of factory.json's Sources on http://127.0.0.1:4546/sources/NAME and make each Feature on the Tracker; it builds nothing
       nightjar contract MODULE   check a module's own Tracker or Code host against the contract suites`;

export const INTAKE_USAGE = `usage: nightjar intake [--port PORT] [--host HOST]

  --port PORT  the port to listen on, 4546 by default
  --host HOST  the address to listen on, 127.0.0.1 by default; set it for a reverse proxy on another machine`;

export const INTAKE_PORT = 4546;
export const INTAKE_HOST = '127.0.0.1';

export interface IntakeArgs {
	readonly port: number;
	readonly host: string;
}

// The address intake listens on, or the line that says what is wrong with the arguments.
export function parseIntakeArgs(argv: readonly string[]): IntakeArgs | string {
	let port = INTAKE_PORT;
	let host = INTAKE_HOST;
	for (let i = 0; i < argv.length; i += 1) {
		const a = argv[i] ?? '';
		if (a !== '--port' && a !== '--host') return `unknown argument ${a}`;
		const value = argv[i + 1];
		if (value === undefined || value.startsWith('--') || value.trim() === '')
			return `${a} needs a value`;
		i += 1;
		if (a === '--host') host = value;
		else {
			const n = /^\d+$/.test(value) ? Number(value) : NaN;
			if (!(n <= 65535)) return `--port needs a number from 0 to 65535, not ${value}`;
			port = n;
		}
	}
	return { port, host };
}

export interface Args {
	readonly mode:
		'watch' | 'once' | 'feature' | 'doctor' | 'retro' | 'survey' | 'preflight' | 'explore';
	// the Feature to build or check, or with explore, the issue to explore
	readonly feature?: string;
	// with survey only: the folder or file to survey, as given
	readonly path?: string;
	// with retro or survey only: make the Feature it proposes on the Tracker
	readonly create?: boolean;
	readonly useApiKey: boolean;
	readonly profile?: string;
	readonly model?: string;
	readonly effort?: string;
	// seconds between --watch polls, over config.json's pollSeconds
	readonly poll?: number;
	// Slots for --watch and --once, over config.json's parallel
	readonly parallel?: number;
}

// The arguments, or the line that says what is wrong with them.
export function parseArgs(argv: readonly string[]): Args | string {
	// doctor with a Feature checks that Feature, so those two may be said together
	const chosen: { mode: 'watch' | 'once' | 'build' | null; doctor: boolean } = {
		mode: null,
		doctor: false
	};
	let feature: string | undefined;
	let useApiKey = false;
	let profile: string | undefined;
	let model: string | undefined;
	let effort: string | undefined;
	let poll: number | undefined;
	let retro = false;
	let survey = false;
	// with survey, what follows it that is no option is its PATH
	const paths: string[] = [];
	let explore = false;
	let build = false;
	let create = false;
	let parallel: number | undefined;
	// with preflight, the Features named are counted rather than picked, so a second one is refused as preflight's own fault
	const preflight = argv.includes('preflight');
	const named: string[] = [];
	const pick = (m: 'watch' | 'once' | 'build' | 'doctor') => {
		const clash = 'choose one of --watch, --once, a Feature and doctor';
		if (m === 'doctor') {
			if (chosen.mode === 'watch' || chosen.mode === 'once') return clash;
			chosen.doctor = true;
			return null;
		}
		// two Features are refused rather than the last one built, since a build spends money
		if (chosen.mode !== null || (m !== 'build' && chosen.doctor)) return clash;
		chosen.mode = m;
		return null;
	};
	for (let i = 0; i < argv.length; i += 1) {
		const a = argv[i] ?? '';
		let fault: string | null = null;
		if (a === '--watch') fault = pick('watch');
		else if (a === '--once') fault = pick('once');
		else if (a === 'doctor' || a === '--dry-run') fault = pick('doctor');
		else if (a === 'retro') retro = true;
		else if (a === 'survey' && !survey) survey = true;
		else if (a === 'explore' && !explore) explore = true;
		// the verb of a build: `build 42`, `build --once`, `build --watch`; the bare forms still work
		else if (a === 'build') build = true;
		else if (a === 'preflight') continue;
		else if (a === '--create') create = true;
		else if (a === '--use-api-key') useApiKey = true;
		else if (a === '--model' || a === '--effort' || a === '--profile') {
			const value = argv[i + 1];
			if (value === undefined || value.startsWith('--')) return `${a} needs a value`;
			if (a === '--model') model = value;
			else if (a === '--profile') profile = value;
			else effort = value;
			i += 1;
		} else if (a === '--poll') {
			const value = argv[i + 1];
			if (value === undefined || value.startsWith('--')) return '--poll needs a value';
			if (!/^\d+$/.test(value) || Number(value) < MIN_POLL_SECONDS)
				return `--poll needs a whole number of seconds, at least ${String(MIN_POLL_SECONDS)}`;
			poll = Number(value);
			i += 1;
		} else if (a === '--parallel') {
			const value = argv[i + 1];
			if (value === undefined || value.startsWith('--')) return '--parallel needs a value';
			if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > MAX_PARALLEL)
				return `--parallel needs a whole number from 1 to ${String(MAX_PARALLEL)}`;
			parallel = Number(value);
			i += 1;
		} else if (survey && !a.startsWith('-') && a !== '') paths.push(a);
		else if (/^#?[A-Za-z0-9][\w.-]*$/.test(a)) {
			if (preflight) {
				named.push(a.replace(/^#/, ''));
				continue;
			}
			fault = pick('build');
			feature = a.replace(/^#/, '');
		} else return `unknown argument ${a}`;
		if (fault) return fault;
	}
	if (create && !retro && !survey) return '--create goes with retro or survey only';
	if (survey) {
		if (retro || explore || build || preflight || chosen.mode !== null || chosen.doctor)
			return 'survey goes alone, with no --watch, --once, Feature, doctor, retro, explore or preflight';
		if (paths.length > 1) return 'survey takes one PATH at most';
		if (poll !== undefined) return '--poll goes with --watch only';
		if (parallel !== undefined) return '--parallel goes with --watch and --once only';
		const [path] = paths;
		return {
			mode: 'survey',
			useApiKey,
			...(path === undefined ? {} : { path }),
			...(create ? { create } : {}),
			...(profile === undefined ? {} : { profile }),
			...(model === undefined ? {} : { model }),
			...(effort === undefined ? {} : { effort })
		};
	}
	if (explore) {
		if (
			retro ||
			build ||
			preflight ||
			chosen.doctor ||
			(chosen.mode !== null && chosen.mode !== 'build')
		)
			return 'explore goes with one issue alone, with no --watch, --once, doctor or retro';
		if (feature === undefined) return 'say which issue to explore: nightjar explore ISSUE';
		if (poll !== undefined) return '--poll goes with --watch only';
		if (parallel !== undefined) return '--parallel goes with --watch and --once only';
		return {
			mode: 'explore',
			feature,
			useApiKey,
			...(profile === undefined ? {} : { profile }),
			...(model === undefined ? {} : { model }),
			...(effort === undefined ? {} : { effort })
		};
	}
	if (build && (preflight || retro || chosen.doctor))
		return 'build goes with one Feature, --watch or --once, and not with doctor, retro or preflight';
	if (preflight) {
		if (chosen.mode !== null || chosen.doctor || retro || named.length > 1)
			return 'preflight goes with one Feature, and no --watch, --once, doctor or retro';
		const [one] = named;
		if (one === undefined) return 'preflight needs one Feature';
		if (poll !== undefined) return '--poll goes with --watch only';
		if (parallel !== undefined) return '--parallel goes with --watch and --once only';
		return {
			mode: 'preflight',
			feature: one,
			useApiKey,
			...(profile === undefined ? {} : { profile }),
			...(model === undefined ? {} : { model }),
			...(effort === undefined ? {} : { effort })
		};
	}
	if (retro) {
		if (chosen.mode !== null || chosen.doctor)
			return 'retro goes alone, with no --watch, --once, Feature or doctor';
		if (poll !== undefined) return '--poll goes with --watch only';
		if (parallel !== undefined) return '--parallel goes with --watch and --once only';
		return {
			mode: 'retro',
			useApiKey,
			...(create ? { create } : {}),
			...(profile === undefined ? {} : { profile }),
			...(model === undefined ? {} : { model }),
			...(effort === undefined ? {} : { effort })
		};
	}
	const mode: Args['mode'] | null = chosen.doctor
		? 'doctor'
		: chosen.mode === 'build'
			? 'feature'
			: chosen.mode;
	if (mode === null)
		return build ? 'build needs a Feature, --watch or --once' : 'say what to build';
	if (poll !== undefined && mode !== 'watch') return '--poll goes with --watch only';
	if (parallel !== undefined && mode !== 'watch' && mode !== 'once')
		return '--parallel goes with --watch and --once only';
	return {
		...(poll === undefined ? {} : { poll }),
		...(parallel === undefined ? {} : { parallel }),
		mode,
		useApiKey,
		...(feature === undefined ? {} : { feature }),
		...(profile === undefined ? {} : { profile }),
		...(model === undefined ? {} : { model }),
		...(effort === undefined ? {} : { effort })
	};
}

export function apiKeyProblem(env: Env, useApiKey: boolean): string | null {
	if (useApiKey || !env.ANTHROPIC_API_KEY) return null;
	return 'ANTHROPIC_API_KEY is set, so every session would bill it per token instead of your Claude plan. Unset it, or pass --use-api-key if that is what you want.';
}

// WSL2 reports linux, so only a native Windows process is stopped.
export function platformProblem(platform: NodeJS.Platform): string | null {
	return platform === 'win32'
		? 'native Windows is not supported; Nightjar runs on macOS, Linux and WSL2.'
		: null;
}
