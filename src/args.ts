// The `nightjar` command's arguments.
import type { Env } from './git.js';
import { MAX_PARALLEL, MIN_POLL_SECONDS } from './person-config.js';

export const USAGE = `nightjar builds your Features with nobody at the keyboard.

usage: nightjar <build <FEATURE | --watch | --once> | doctor [FEATURE]> [options]
       nightjar FEATURE            same as: nightjar build FEATURE

BUILD
  build FEATURE        Build one Feature now, by its id (42, #42, PROJ-123).
  build --watch        Build the Features assigned to you with the Go, oldest
                       first, and look again every 2 minutes.
  build --once         Build the oldest Feature assigned to you with the Go, then exit.
  doctor               Check this machine and list the Features it would build.
                       Builds nothing (--dry-run is the old name).
  doctor FEATURE       Check that Feature's open Tickets against the Ticket
                       contract. Exits 1 when one fails.
  preflight FEATURE    Run that Feature's Preflight now, before its Go: setup,
                       then one read-only Session that says buildable,
                       questions or out of reach. Exits 1 unless buildable.

  Options for build and doctor:
    --poll SECONDS     With --watch: look again after this many seconds
                       (at least 30). Over config.json's pollSeconds.
    --parallel N       With --watch or --once: hold N Slots, so N Features
                       build at once (1 to 8). Over config.json's parallel.
    --model M          The model of every session, over a Ticket's own line
                       and factory.json.
    --effort LEVEL     The effort of every session, over a Ticket's own line
                       and factory.json.
    --use-api-key      Bill ANTHROPIC_API_KEY instead of your Claude plan.
    --profile NAME     Run the sessions as the Claude login in ~/.claude-NAME
                       (a path is the folder itself; default is ~/.claude).
                       Over config.json's profile.

SET UP
  init                 Write factory.json, create the Signal labels, check the
                       logins, then make your first Feature and build it once
                       you give it the Go.
    nightjar init [--yes] [--dry-run] [--no-tour] [--check CMD] [--skills]
    --yes asks nothing; --dry-run only shows what it would do; --no-tour skips
    the first Feature; --skills only copies the nightjar plugin's skills into
    .claude/skills.
  create FILE          Make a Feature and its Tickets on the Tracker from a Feature file.
    nightjar create [--dry-run] FILE
  sweep ID             Make one Feature under a Sweep for each listed repo
                       that has none. Never edits a Feature that exists.
    nightjar sweep ID [--go]
    --go also assigns each new Feature to you and gives it the Go.

WATCH
  ui                   Serve a page about this repo's builds on
                       http://127.0.0.1:4545 (127.0.0.1 only), read from .factory/.
    nightjar ui [--port PORT] [--allow-host NAME]
    --allow-host NAME also answers behind a proxy.
  logbook FEATURE      Print that Feature's Logbook: its Sessions and Nightjar's
                       decisions, in order, with each Transcript's path.
    nightjar logbook FEATURE [--follow]
    --follow keeps printing new decisions until the build ends.
  logbook --session ID Print one Session: the Coding agent's text and a line per Tool call.
    nightjar logbook --session ID [--full] [--follow]
    --full adds each tool result; --follow keeps printing new lines until it ends.
  diagnose FEATURE     Print that Feature's Case file: one Markdown document of
                       what Nightjar knows, sized to paste into a conversation.
    nightjar diagnose FEATURE [--out FILE] [--offline]
    --out writes it to FILE; --offline makes no Tracker or Code host call.
  mcp                  Serve this repo's builds to an MCP client over stdio
                       (claude mcp add nightjar -- nightjar mcp).

INVESTIGATE
  explore ISSUE        Investigate an issue assigned to you that carries the
                       explore Signal, in one sandboxed Session (at most $3 and
                       20 minutes), and post its cause as one comment.
                       Builds nothing.
  retro                Read the Sessions of the last 30 days that failed or were
                       handed back, and propose changes to this repo's guidance
                       as a Feature file in .factory/plans/ (at most $3 and 10
                       minutes).
    nightjar retro [--create]
    --create makes it on the Tracker, with no Signal.

OTHER
  intake               Take the webhooks of factory.json's Sources on
                       http://127.0.0.1:4546/sources/NAME and make each Feature
                       on the Tracker. Builds nothing.
    nightjar intake [--port PORT] [--host HOST]
  repair-ledger        Set each line of .factory/runs.jsonl that counted a
                       resumed Session's earlier runs again to that round's own spend.
    nightjar repair-ledger [--dry-run]
    --dry-run only prints what it would change.
  contract MODULE      Check a module's own Tracker or Code host against the contract suites.
    nightjar contract MODULE

  --version, -v        Print the installed version.
  --help, -h           Print this help.`;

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
	readonly mode: 'watch' | 'once' | 'feature' | 'doctor' | 'retro' | 'preflight' | 'explore';
	// the Feature to build or check, or with explore, the issue to explore
	readonly feature?: string;
	// with retro only: make the Feature it proposes on the Tracker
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
		} else if (/^#?[A-Za-z0-9][\w.-]*$/.test(a)) {
			if (preflight) {
				named.push(a.replace(/^#/, ''));
				continue;
			}
			fault = pick('build');
			feature = a.replace(/^#/, '');
		} else return `unknown argument ${a}`;
		if (fault) return fault;
	}
	if (create && !retro) return '--create goes with retro only';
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
