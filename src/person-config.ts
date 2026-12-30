// ~/.config/nightjar/config.json: one person's own settings, which no repo's factory.json may set.
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { ConfigError, where } from './config.js';
import type { Env } from './git.js';
import { why } from './say.js';

export const DEFAULT_DAILY_USD = 60;

export const DEFAULT_POLL_SECONDS = 120;
export const MIN_POLL_SECONDS = 30;

export const DEFAULT_PARALLEL = 1;
export const MAX_PARALLEL = 8;

export const DEFAULT_PARALLEL_CHECKS = 3;
export const MAX_PARALLEL_CHECKS = 8;

export const MAX_USAGE_RESERVE = 99;
// How long a Building Build may write no Logbook entry and no Transcript line before the Fleet shows it as Stuck
export const DEFAULT_STUCK_MINUTES = 10;

// What share of its cap a running Session may pass before the Fleet shows its Build as Costly
export const DEFAULT_COSTLY_SHARE = 0.8;

// The Nightjar App's ID and the absolute path of its private key file (docs/adr/0051); never in factory.json.
const AppSchema = z.strictObject({
	id: z.int("the App's ID, a whole number").positive("the App's ID, a whole number above 0"),
	keyFile: z
		.string("the absolute path of the App's private key file")
		.refine(isAbsolute, "the absolute path of the App's private key file")
});

const PROFILE_WORDS = 'a Claude profile: a name, a path, or default';
const ProfileSchema = z.string(PROFILE_WORDS).regex(/\S/, PROFILE_WORDS);
const POOL_WORDS = 'a list of Claude profiles, such as ["work", "default"]';

// The keys of which a file may set one alone.
const ONE_LOGIN_KEY = ['profile', 'profiles'] as const;

// Each key's description is its one line on the Settings page of `nightjar ui`; its `meta` comes last, so the key's own schema carries it.
const PersonKeysSchema = z.strictObject({
	app: AppSchema.optional().meta({
		description:
			'The Nightjar App Nightjar acts on GitHub through: its ID and the absolute path of its private key file. Change it with `nightjar app`.'
	}),
	dailyUsd: z
		.number('a dollar amount above 0')
		.positive('a dollar amount above 0')
		.optional()
		.meta({
			description:
				'The Daily limit: the estimated spend in dollars per local day at which a run pauses. It counts per repo.'
		}),
	pollSeconds: z
		.number(`at least ${String(MIN_POLL_SECONDS)} seconds`)
		.min(MIN_POLL_SECONDS, `at least ${String(MIN_POLL_SECONDS)} seconds`)
		.optional()
		.meta({
			description: `How often, in seconds, \`--watch\` looks again when idle; at least ${String(MIN_POLL_SECONDS)}.`
		}),
	parallel: z
		.number(`a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.int(`a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.min(1, `a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.max(MAX_PARALLEL, `a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.optional()
		.meta({
			description: `How many Slots a run holds: the Features built at once, 1 to ${String(MAX_PARALLEL)}.`
		}),
	parallelChecks: z
		.number(`a whole number from 1 to ${String(MAX_PARALLEL_CHECKS)}`)
		.int(`a whole number from 1 to ${String(MAX_PARALLEL_CHECKS)}`)
		.min(1, `a whole number from 1 to ${String(MAX_PARALLEL_CHECKS)}`)
		.max(MAX_PARALLEL_CHECKS, `a whole number from 1 to ${String(MAX_PARALLEL_CHECKS)}`)
		.optional()
		.meta({
			description: `How many Turns a run has: the checks that run at once, whatever the number of Slots, 1 to ${String(MAX_PARALLEL_CHECKS)}.`
		}),
	stuckMinutes: z
		.number('a number of minutes above 0')
		.positive('a number of minutes above 0')
		.optional()
		.meta({
			description:
				'The minutes a Building Build may write nothing before the Fleet shows it as Stuck.'
		}),
	costlyShare: z
		.number('a share of the cap above 0 and at most 1, such as 0.8')
		.gt(0, 'a share of the cap above 0 and at most 1, such as 0.8')
		.max(1, 'a share of the cap above 0 and at most 1, such as 0.8')
		.optional()
		.meta({
			description:
				'The share of its cap running work may pass before the Fleet shows its Build as Costly, above 0 up to 1.'
		}),
	assignee: z.string().regex(/\S/, 'a login on the Tracker').optional().meta({
		description: 'The login on the Tracker whose Features a run builds.'
	}),
	profile: ProfileSchema.optional().meta({
		description:
			'The one Claude login the Sessions use: a name, a path, or `default`. Set this or `profiles`, not both.'
	}),
	profiles: z.array(ProfileSchema, POOL_WORDS).min(1, POOL_WORDS).optional().meta({
		description:
			'The Login pool: the Claude logins a run may use, the one you prefer first, each as `profile` names one. In the field, one on each line. A run uses the first that is signed in and not paused, and goes on with the next when one reaches a limit.'
	}),
	usageReserve: z
		.number(`a whole percent from 0 to ${String(MAX_USAGE_RESERVE)}`)
		.int(`a whole percent from 0 to ${String(MAX_USAGE_RESERVE)}`)
		.min(0, `a whole percent from 0 to ${String(MAX_USAGE_RESERVE)}`)
		.max(MAX_USAGE_RESERVE, `a whole percent from 0 to ${String(MAX_USAGE_RESERVE)}`)
		.optional()
		.meta({
			description:
				'The Usage reserve: the percent of each usage limit window Nightjar leaves for your own use of Claude.'
		}),
	useOverage: z.boolean('true or false').optional().meta({
		description: 'Whether Nightjar may spend past your plan into paid overage, which is billed.'
	}),
	pauseMinutes: z
		.number('a number of minutes above 0')
		.positive('a number of minutes above 0')
		.optional()
		.meta({
			description:
				'How long, in minutes, `--watch` waits after a Pause that gave no reset time before it looks again.'
		}),
	backoffSeconds: z
		.number('a number of seconds above 0')
		.positive('a number of seconds above 0')
		.optional()
		.meta({
			description:
				'How long, in seconds, the first Rate limit with no reset time pauses a run; each later one doubles it.'
		})
});

// The fault is the whole file's, and names both keys: a save says it beside the one of `params.keys` it changed.
const PersonConfigSchema = PersonKeysSchema.refine(
	(config) => ONE_LOGIN_KEY.some((key) => config[key] === undefined),
	{
		error: 'profile or profiles, not both: take one of the two out',
		params: { keys: ONE_LOGIN_KEY }
	}
);

// A key config.json may set.
export type PersonKey = keyof z.infer<typeof PersonConfigSchema>;

// The one value a key takes, where a field of a form can hold it: `list` is one text on each line; `other` is one no field can, such as `app`'s two parts.
export type PersonKind = 'number' | 'boolean' | 'string' | 'list' | 'other';

function kindOf(key: PersonKey): PersonKind {
	const inner = PersonConfigSchema.shape[key].unwrap();
	if (inner instanceof z.ZodNumber) return 'number';
	if (inner instanceof z.ZodBoolean) return 'boolean';
	if (inner instanceof z.ZodArray) return 'list';
	return inner instanceof z.ZodString ? 'string' : 'other';
}

// Every key config.json may set, in the schema's order, each with the schema's one line on it and the kind of value it takes.
export const PERSON_KEYS: readonly {
	readonly key: PersonKey;
	readonly description: string;
	readonly kind: PersonKind;
}[] = PersonConfigSchema.keyof().options.map((key) => ({
	key,
	description: PersonConfigSchema.shape[key].description ?? '',
	kind: kindOf(key)
}));

export interface PersonConfig {
	// the Nightjar App Nightjar acts on GitHub through, as config.json names it; NIGHTJAR_APP_ID and NIGHTJAR_APP_KEY_FILE win over it (appSetting)
	readonly app?: { readonly id: number; readonly keyFile: string };
	// the estimated spend per local day at which a run pauses
	readonly dailyUsd: number;
	// how often --watch looks again when idle, in seconds
	readonly pollSeconds: number;
	// how many Slots a run holds: Features built at once, 1 to 8
	readonly parallel: number;
	// how many Turns a run has: checks that run at once over all its Slots and repos, 1 to 8
	readonly parallelChecks: number;
	// the minutes a Building Build may go with no Logbook entry and no Transcript line before the Fleet shows it as Stuck
	readonly stuckMinutes: number;
	// the share of its cap a running Session may pass before the Fleet shows its Build as Costly, above 0 up to 1
	readonly costlyShare: number;
	// whose Features to build; left out, the person signed in to the Tracker
	readonly assignee?: string;
	// the Claude login of the sessions: a name, a path, or `default`; left out, the terminal's own
	readonly profile?: string;
	// the Login pool: the Claude logins a run may use, the preferred one first, each as `profile` names one; never set beside `profile`
	readonly profiles?: readonly string[];
	// the Usage reserve: the percent of each usage limit window (five-hour and weekly) Nightjar leaves for the person's own use of Claude, 0 to 99; left out, none is kept
	readonly usageReserve?: number;
	// whether Nightjar may spend past the plan into paid overage, which is billed; left out or false, a run pauses where Claude moves the login into overage
	readonly useOverage?: boolean;
	// how long --watch waits after a pause that gave no reset time before it looks again, in minutes; left out, PAUSE_MS
	readonly pauseMinutes?: number;
	// how long the first Rate limit with no reset time pauses the run, in seconds, doubling on each after it up to the pause; left out, BACKOFF_MS
	readonly backoffSeconds?: number;
}

export function personConfigPath(env: Env): string {
	const base = env.XDG_CONFIG_HOME || join(env.HOME ?? homedir(), '.config');
	return join(base, 'nightjar', 'config.json');
}

// The variables a server's environment names the Nightjar App by, which win over config.json's `app`.
export const APP_ID_VARIABLE = 'NIGHTJAR_APP_ID';
export const APP_KEY_VARIABLE = 'NIGHTJAR_APP_KEY_FILE';

// The Nightjar App a run acts on GitHub through (docs/adr/0051), and where its setting came from.
export interface AppSetting {
	readonly id: number;
	// the absolute path of the App's private key file
	readonly keyFile: string;
	// where the setting was read, as doctor says it: the config.json path, or the two variables
	readonly from: string;
}

// The Nightjar App the environment or config.json names, null when neither does. The environment's pair is taken whole and wins over config.json; one of the two variables without the other, or a malformed value, is a ConfigError naming it. Only config.json's `app` is read here, so a fault in another of its keys is loadPersonConfig's to say.
export function appSetting(env: Env): AppSetting | null {
	const id = env[APP_ID_VARIABLE] || undefined;
	const keyFile = env[APP_KEY_VARIABLE] || undefined;
	if (id !== undefined || keyFile !== undefined) {
		if (id === undefined) {
			throw new ConfigError(
				`${APP_KEY_VARIABLE} is set but ${APP_ID_VARIABLE} is not: set it to the Nightjar App's ID`
			);
		}
		if (keyFile === undefined) {
			throw new ConfigError(
				`${APP_ID_VARIABLE} is set but ${APP_KEY_VARIABLE} is not: set it to the absolute path of the App's private key file`
			);
		}
		if (!/^\d+$/.test(id.trim()) || Number(id) <= 0) {
			throw new ConfigError(`${APP_ID_VARIABLE}: the App's ID, a whole number above 0`);
		}
		if (!isAbsolute(keyFile)) {
			throw new ConfigError(`${APP_KEY_VARIABLE}: the absolute path of the App's private key file`);
		}
		return { id: Number(id), keyFile, from: `${APP_ID_VARIABLE} and ${APP_KEY_VARIABLE}` };
	}
	const path = personConfigPath(env);
	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch {
		return null;
	}
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch (fault) {
		throw new ConfigError(`${path} is not JSON: ${why(fault)}`);
	}
	const raw = z.looseObject({ app: z.unknown() }).safeParse(value);
	if (!raw.success || raw.data.app === undefined) return null;
	const parsed = AppSchema.safeParse(raw.data.app);
	if (!parsed.success) {
		throw new ConfigError(
			parsed.error.issues.map((i) => `${path}: ${where(['app', ...i.path])}${i.message}`).join('\n')
		);
	}
	return { ...parsed.data, from: path };
}

// How many Slots a run holds: `--parallel` wins over the person's `parallel`.
export const slotsFor = (flag: number | undefined, person: PersonConfig): number =>
	flag ?? person.parallel;

// The keys the person's file sets and no other, none where it is missing, or a ConfigError naming each wrong field.
export function readPersonConfig(env: Env): z.infer<typeof PersonConfigSchema> {
	const path = personConfigPath(env);
	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch {
		return {};
	}
	return parsePersonConfig(path, text);
}

// The keys `text`, what the file at `path` holds, sets; or a ConfigError naming each wrong field.
function parsePersonConfig(path: string, text: string): z.infer<typeof PersonConfigSchema> {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch (fault) {
		throw new ConfigError(`${path} is not JSON: ${why(fault)}`);
	}
	const parsed = PersonConfigSchema.safeParse(value);
	if (!parsed.success) {
		throw new ConfigError(
			parsed.error.issues.map((i) => `${path}: ${where(i.path)}${i.message}`).join('\n')
		);
	}
	return parsed.data;
}

// What the file at `path` holds, null where there is none; a file that is there and cannot be read throws, so a write never takes it for a missing one.
const configText = (path: string): string | null =>
	existsSync(path) ? readFileSync(path, 'utf8') : null;

function objectIn(path: string, text: string | null): Record<string, unknown> {
	if (text === null) return {};
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch (fault) {
		throw new ConfigError(`${path} is not JSON: ${why(fault)}`);
	}
	if (typeof value !== 'object' || value === null || Array.isArray(value))
		throw new ConfigError(`${path} is not a JSON object`);
	return { ...value };
}

// The person's config.json as an object, its values not checked, {} when there is none; a file that is no JSON object is a ConfigError.
export const personConfigObject = (path: string): Record<string, unknown> =>
	objectIn(path, configText(path));

// Writes the person's config.json whole or not at all, making its folder where there is none. The new text is written beside the file and renamed over it, so a run never reads half of one. A link (as a dotfiles repo makes) stays a link: the file it names is written, and a file keeps its mode.
export function writePersonConfig(path: string, config: Readonly<Record<string, unknown>>): void {
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	const at = existsSync(path) ? realpathSync(path) : path;
	const written = `${at}.${String(process.pid)}.tmp`;
	try {
		writeFileSync(
			written,
			`${JSON.stringify(config, null, '\t')}\n`,
			existsSync(at) ? { mode: statSync(at).mode } : {}
		);
		renameSync(written, at);
	} catch (fault) {
		rmSync(written, { force: true });
		throw fault;
	}
}

const markOf = (text: string | null): string =>
	text === null ? 'none' : createHash('sha256').update(text).digest('hex');

// A mark of what the person's file holds now, which a save gives back to show it was made from that file and no later one.
export const personConfigMark = (env: Env): string => markOf(configText(personConfigPath(env)));

// The values a save gives, by key; null takes the key out of the file, so its default applies.
export type PersonChanges = Readonly<
	Partial<Record<PersonKey, string | number | boolean | readonly string[] | null>>
>;

// The key a fault is about: the first of its path, or for one that names the keys it is between, the one of them the save changed.
function faultyKey(issue: z.core.$ZodIssue, changed: ReadonlyMap<string, unknown>): string {
	const between: unknown = issue.code === 'custom' ? issue.params?.keys : undefined;
	const key: unknown = Array.isArray(between)
		? between.find((name) => changed.has(String(name)))
		: issue.path[0];
	return String(key);
}

export type PersonSave =
	// written: the file's new mark, and the values that put back what the changed keys held before
	| {
			readonly kind: 'saved';
			readonly held: string;
			readonly undo: Readonly<Record<string, unknown>>;
	  }
	// the file is no longer the one the save was made from
	| { readonly kind: 'moved' }
	// the schema's words for each changed key it refuses
	| { readonly kind: 'refused'; readonly faults: Readonly<Record<string, string>> };

// Saves `changes` to the person's config.json, its other keys as they are, when the file is still the one `held` marks and the whole of it would load; anything else writes nothing. A fault in a key the save does not change, or a file that is no JSON object, is a ConfigError.
export function savePersonConfig(env: Env, held: string, changes: PersonChanges): PersonSave {
	const path = personConfigPath(env);
	const text = configText(path);
	if (markOf(text) !== held) return { kind: 'moved' };
	const before = objectIn(path, text);
	const given = new Map<string, unknown>(Object.entries(changes));
	const next = Object.fromEntries(
		Object.entries({ ...before, ...changes }).filter(([key]) => given.get(key) !== null)
	);
	const parsed = PersonConfigSchema.safeParse(next);
	if (!parsed.success) {
		const faults: Record<string, string> = {};
		const elsewhere: string[] = [];
		for (const issue of parsed.error.issues) {
			const key = faultyKey(issue, given);
			if (given.has(key)) faults[key] ??= issue.message;
			else elsewhere.push(`${path}: ${where(issue.path)}${issue.message}`);
		}
		if (elsewhere.length > 0) throw new ConfigError(elsewhere.join('\n'));
		return { kind: 'refused', faults };
	}
	writePersonConfig(path, next);
	return {
		kind: 'saved',
		held: personConfigMark(env),
		undo: Object.fromEntries([...given.keys()].map((key) => [key, before[key] ?? null]))
	};
}

// The person's settings, the defaults where the file is missing or silent, or a ConfigError naming each wrong field.
export const loadPersonConfig = (env: Env): PersonConfig => withDefaults(readPersonConfig(env));

// loadPersonConfig for a run that is going (docs/adr/0067): null where there is no file, so a run can tell one that is gone from one that sets nothing, and a ConfigError for a file that is there and cannot be read.
export function rereadPersonConfig(env: Env): PersonConfig | null {
	const path = personConfigPath(env);
	let text: string | null;
	try {
		text = configText(path);
	} catch (fault) {
		throw new ConfigError(`${path} cannot be read: ${why(fault)}`);
	}
	return text === null ? null : withDefaults(parsePersonConfig(path, text));
}

function withDefaults({
	app,
	dailyUsd = DEFAULT_DAILY_USD,
	pollSeconds = DEFAULT_POLL_SECONDS,
	parallel = DEFAULT_PARALLEL,
	parallelChecks = DEFAULT_PARALLEL_CHECKS,
	stuckMinutes = DEFAULT_STUCK_MINUTES,
	costlyShare = DEFAULT_COSTLY_SHARE,
	assignee,
	profile,
	profiles,
	usageReserve,
	useOverage,
	pauseMinutes,
	backoffSeconds
}: z.infer<typeof PersonConfigSchema>): PersonConfig {
	return {
		dailyUsd,
		pollSeconds,
		parallel,
		parallelChecks,
		stuckMinutes,
		costlyShare,
		...(app === undefined ? {} : { app }),
		...(assignee === undefined ? {} : { assignee }),
		...(profile === undefined ? {} : { profile }),
		...(profiles === undefined ? {} : { profiles }),
		...(usageReserve === undefined ? {} : { usageReserve }),
		...(pauseMinutes === undefined ? {} : { pauseMinutes }),
		...(backoffSeconds === undefined ? {} : { backoffSeconds }),
		...(useOverage === undefined ? {} : { useOverage })
	};
}

// The settings of a person whose file is missing or sets nothing.
export const PERSON_DEFAULTS: PersonConfig = withDefaults({});
