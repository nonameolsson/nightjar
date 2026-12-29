// The `nightjar` command's arguments.
import type { Env } from './git.js';
import { MAX_PARALLEL, MIN_POLL_SECONDS } from './person-config.js';

export const USAGE = `nightjar builds your Features with nobody at the keyboard.

usage: nightjar <command> [options]
       nightjar FEATURE        same as: nightjar build FEATURE

START
  nightjar init [--yes] [--dry-run] [--no-tour] [--skills] [...]
      Write factory.json, create the Signal labels and the Nightjar mark's
      label, check the logins, then make your first Feature and build it once
      you give it the Go.
      --yes         ask nothing
      --dry-run     only show what it would do
      --no-tour     skip the first Feature
      --skills      only copy the nightjar plugin's skills into .claude/skills
      Every other flag (--check, --setup, --tracker-*, ...): init --help
  nightjar doctor [FEATURE]
      Check this machine and list the Features it would build; builds
      nothing (--dry-run is the old name). With FEATURE, check that
      Feature's open Tickets against the Ticket contract instead; exits 1
      when one fails.
  nightjar preflight FEATURE
      Run that Feature's Preflight now, before its Go: setup, then one
      read-only Session that says buildable, questions or out of reach.
      Exits 1 unless buildable.
  nightjar app [--org ORG] [--replace] [--port PORT]
      Make a Nightjar App on GitHub from a page on http://127.0.0.1:4547,
      so Nightjar acts as its bot, not as you, and save it to your
      config.json.
      --org         make it under this organization
      --replace     make a new one in place of the App config.json names
      --port        serve the page on this port, 4547 by default

QUEUE
  nightjar create [--dry-run] FILE
      Make a Feature and its Tickets on the Tracker from a Feature file.
  nightjar sweep ID [--go]
      Make one Feature under a Sweep for each listed repo that has none.
      Never edits a Feature that exists.
      ID            the Sweep: the item above a Feature that lists the repos
      --go          also assign each new Feature to you and give it the Go

BUILD
  nightjar build FEATURE
      Build one Feature now, by its id (42, #42, PROJ-123).
  nightjar build --watch [--poll SECONDS] [--parallel N]
      Build the Features assigned to you with the Go, oldest first, and
      look again every 2 minutes.
      --poll        look again after this many seconds (at least 30)
      --parallel    hold N Slots, so N Features build at once (1 to 8)
  nightjar build --once [--parallel N]
      Build the oldest Feature assigned to you with the Go, then exit.

  Options for build, preflight, retro, survey, shortlist and explore:
    --model M         The model of every Session, over a Ticket's own line
                      and factory.json.
    --effort LEVEL    The effort of every Session, over a Ticket's own line
                      and factory.json.
    --use-api-key     Bill ANTHROPIC_API_KEY instead of your Claude plan.
    --profile NAME    Run the Sessions as the Claude login in ~/.claude-NAME
                      (a path is the folder itself; default is ~/.claude).
  doctor takes --use-api-key and --profile. Each of these flags is over the
  same setting in your config.json.

SEE WHAT HAPPENED
  nightjar ui [--port PORT] [--allow-host NAME]
      Serve a page about this repo's builds on http://127.0.0.1:4545
      (127.0.0.1 only), read from .factory/.
      --port        listen on this port, 4545 by default
      --allow-host  also answer behind a proxy under NAME
  nightjar logbook FEATURE [--follow]
      Print that Feature's Logbook: its Sessions and Nightjar's decisions,
      in order, with each Transcript's path.
      --follow      keep printing new decisions until the build ends
  nightjar logbook --session ID [--full] [--follow]
      Print one Session: the Coding agent's text and a line per Tool call.
      --full        add each tool result
      --follow      keep printing new lines until the Session ends
  nightjar diagnose FEATURE [--out FILE] [--offline]
      Print that Feature's Case file: one Markdown document of what
      Nightjar knows, sized to paste into a conversation.
      --out FILE    write it to FILE
      --offline     make no Tracker or Code host call

INVESTIGATE
  nightjar explore ISSUE
      Investigate an issue assigned to you that carries the explore Signal,
      in one sandboxed Session (at most $3 and 20 minutes), and post its
      cause as one comment. Builds nothing.
  nightjar retro [--create]
      Read the Sessions of the last 30 days that failed or were handed
      back, and propose changes to this repo's guidance as a Feature file
      in .factory/plans/ (at most $5 and 15 minutes).
      --create      make it on the Tracker, with no Signal
  nightjar survey [PATH] [--create]
      Measure this repo from git and rank up to five refactors of code that
      is hard to change, each a Feature file; the top one is written to
      .factory/plans/ and all to a Survey file beside it (at most $3 and
      10 minutes).
      PATH          narrow it to a folder or file
      --create      make the top one on the Tracker, with no Signal
  nightjar shortlist
      Say what to do next: the finished work that waits on you, the next
      three to five issues to build, and the issues that look done,
      replaced or doubled. One read-only Session reads the open issues (at
      most $5 and 15 minutes). Changes nothing on the Tracker.

CONNECT
  nightjar mcp
      Serve this repo's builds to an MCP client over stdio
      (claude mcp add nightjar -- nightjar mcp).
  nightjar intake [--port PORT] [--host HOST]
      Take the webhooks of factory.json's Sources on
      http://127.0.0.1:4546/sources/NAME and make each Feature on the
      Tracker. Builds nothing.
      --port        listen on this port, 4546 by default
      --host        listen on this address, 127.0.0.1 by default

MAINTAIN
  nightjar upgrade [--dry-run]
      Bring the agent section and the copied skills up to this release,
      leaving each one you edited as it is.
      --dry-run     only print what it would change
  nightjar repair-ledger [--dry-run]
      Fix an older .factory/runs.jsonl that counted a resumed Session's
      earlier runs again.
      --dry-run     only print what it would change
  nightjar contract MODULE
      Check a module's own Tracker or Code host against the contract
      suites.

  --version, -v     Print the installed version.
  --help, -h        Print this help; COMMAND --help prints one command's.

Terms (see GLOSSARY.md for the rest)
  Feature     the change one draft pull request builds, with its Tickets
  Go          the Signal you put on a Feature to say "build this"
  Signal      a mark (label or tag) on a Feature or Ticket that steers a build
  Slot        one place for work on one Feature; --parallel sets how many
  Session     one run of the Coding agent; its Transcript is all it did
  Logbook     every Session on a Feature plus Nightjar's decisions, in order
  Case file   one Markdown document of what Nightjar knows about a stuck Feature
Files: factory.json is this repo's; ~/.config/nightjar/config.json is yours.
Exit codes: 0 done, 1 a build that did not end well or a check that failed,
2 bad arguments or a machine that cannot run it.
More: docs/articles/ and README.md in the repo.`;

// What `nightjar build`, `doctor`, `preflight`, `retro`, `survey`, `shortlist` and `explore` print for --help, and after a bad argument.
export const BUILD_USAGE = `usage: nightjar build <FEATURE | --watch | --once> [--poll SECONDS] [--parallel N]
                     [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  FEATURE     build that Feature now, by its id (42, #42, PROJ-123); "nightjar FEATURE" does the same
  --watch     build the Features assigned to you with the Go, oldest first, and look again every 2 minutes
  --once      build the oldest Feature assigned to you with the Go, then exit
  --poll SECONDS  with --watch only: look again after this many seconds (at least 30), over your config.json's pollSeconds
  --parallel N    with --watch or --once only: hold N Slots, so N Features build at once (1 to 8), over your config.json's parallel
  --model M       the model of every Session, over a Ticket's own line and factory.json
  --effort LEVEL  the effort of every Session, over a Ticket's own line and factory.json
  --use-api-key   bill ANTHROPIC_API_KEY instead of your Claude plan
  --profile NAME  run the Sessions as the Claude login in ~/.claude-NAME (a path is the folder itself; default is ~/.claude), over your config.json's profile or its profiles, the Login pool`;

export const DOCTOR_USAGE = `usage: nightjar doctor [FEATURE] [--use-api-key] [--profile NAME]

  doctor          check this machine and list the Features it would build, building nothing (--dry-run is the old name)
  doctor FEATURE  check that Feature's open Tickets against the Ticket contract, changing nothing; exits 1 when one fails
  --use-api-key   check with ANTHROPIC_API_KEY instead of your Claude plan
  --profile NAME  check the Claude login in ~/.claude-NAME (a path is the folder itself; default is ~/.claude), and not those of your config.json's profiles, the Login pool`;

export const PREFLIGHT_USAGE = `usage: nightjar preflight FEATURE [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  FEATURE  run that Feature's Preflight now, before its Go: setup in the worktree a build would use, then one read-only Session (preflight.usd and preflight.minutes, $1 and 10 by default) that says buildable, questions or out of reach; it changes no Signal and posts no comment, and exits 1 unless buildable`;

export const RETRO_USAGE = `usage: nightjar retro [--create] [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  retro     read the Sessions of the last 30 days that failed or were handed back, and have one read-only Session (at most $5 and 15 minutes) propose changes to this repo's guidance as a Feature file in .factory/plans/
  --create  make it on the Tracker, with no Signal`;

export const SURVEY_USAGE = `usage: nightjar survey [PATH] [--create] [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  survey    measure this repo from git (the largest files, the most changed of the last 90 days, the pairs that change together, the source files no test names), and have one read-only Session (at most $3 and 10 minutes) rank up to five refactors of code that is hard to change, each a Feature file, the top one in .factory/plans/
  PATH      narrow it to a folder or file
  --create  make the top one on the Tracker, with no Signal`;

export const SHORTLIST_USAGE = `usage: nightjar shortlist [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  shortlist  read the open issues, Nightjar's open pull requests and what this machine recorded, and have one read-only Session (at most $5 and 15 minutes) say what to do next: the finished work that waits on you, the next three to five issues to build, and the issues that look done, replaced or doubled; it is written to .factory/plans/, and nothing changes on the Tracker or the Code host`;

export const EXPLORE_USAGE = `usage: nightjar explore ISSUE [--model M] [--effort LEVEL] [--use-api-key] [--profile NAME]

  ISSUE  investigate that issue, assigned to you and carrying the explore Signal, in one sandboxed Session (at most $3 and 20 minutes; explore in factory.json raises them) in a worktree thrown away after it, and post its cause as one comment; builds nothing`;

// The usage of the command a bad argument came to, found as parseArgs finds it; the short form when no command was named.
export function usageFor(argv: readonly string[]): string {
	if (argv.includes('explore')) return EXPLORE_USAGE;
	if (argv.includes('retro')) return RETRO_USAGE;
	if (argv.includes('survey')) return SURVEY_USAGE;
	if (argv.includes('shortlist')) return SHORTLIST_USAGE;
	if (argv.includes('preflight')) return PREFLIGHT_USAGE;
	if (argv.includes('doctor')) return DOCTOR_USAGE;
	if (argv.includes('build') || argv.includes('--watch') || argv.includes('--once'))
		return BUILD_USAGE;
	return USAGE.split('\n').slice(2, 4).join('\n');
}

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
		| 'watch'
		| 'once'
		| 'feature'
		| 'doctor'
		| 'retro'
		| 'survey'
		| 'shortlist'
		| 'preflight'
		| 'explore';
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
	let shortlist = false;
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
		// after survey it is a PATH, as a folder may have that name
		else if (a === 'shortlist' && !survey) shortlist = true;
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
			// a Feature's id has a digit (42, PROJ-123), so a bare word without one is a mistyped command, not something to build
			if (!/\d/.test(a)) return `unknown command ${a}`;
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
	if (shortlist) {
		if (survey || retro || explore || build || preflight || chosen.mode !== null || chosen.doctor)
			return 'shortlist goes alone, with no --watch, --once, Feature, doctor, retro, survey, explore or preflight';
		if (poll !== undefined) return '--poll goes with --watch only';
		if (parallel !== undefined) return '--parallel goes with --watch and --once only';
		return {
			mode: 'shortlist',
			useApiKey,
			...(profile === undefined ? {} : { profile }),
			...(model === undefined ? {} : { model }),
			...(effort === undefined ? {} : { effort })
		};
	}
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
