// ~/.config/nightjar/config.json: one person's own settings, which no repo's factory.json may set.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { ConfigError, where } from './config.js';
import type { Env } from './git.js';
import { why } from './say.js';

export const DEFAULT_DAILY_USD = 60;

export const DEFAULT_POLL_SECONDS = 120;
export const MIN_POLL_SECONDS = 30;

export const DEFAULT_PARALLEL = 1;
export const MAX_PARALLEL = 8;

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

// Each key's description is its one line on the Settings page of `nightjar ui`; its `meta` comes last, so the key's own schema carries it.
const PersonConfigSchema = z.strictObject({
	app: AppSchema.optional().meta({
		description:
			'The Nightjar App Nightjar acts on GitHub through: its ID and the absolute path of its private key file. Change it with `nightjar app`.'
	}),
	dailyUsd: z.number().positive('a dollar amount above 0').optional().meta({
		description:
			'The Daily limit: the estimated spend in dollars per local day at which a run pauses. It counts per repo.'
	}),
	pollSeconds: z
		.number()
		.min(MIN_POLL_SECONDS, `at least ${String(MIN_POLL_SECONDS)} seconds`)
		.optional()
		.meta({
			description: `How often, in seconds, \`--watch\` looks again when idle; at least ${String(MIN_POLL_SECONDS)}.`
		}),
	parallel: z
		.number()
		.int(`a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.min(1, `a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.max(MAX_PARALLEL, `a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.optional()
		.meta({
			description: `How many Slots a run holds: the Features built at once, 1 to ${String(MAX_PARALLEL)}.`
		}),
	stuckMinutes: z.number().positive('a number of minutes above 0').optional().meta({
		description:
			'The minutes a Building Build may write nothing before the Fleet shows it as Stuck.'
	}),
	costlyShare: z
		.number()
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
	profile: z.string().regex(/\S/, 'a Claude profile: a name, a path, or default').optional().meta({
		description: 'The Claude login the Sessions use: a name, a path, or `default`.'
	}),
	usageReserve: z
		.number()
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
	pauseMinutes: z.number().positive('a number of minutes above 0').optional().meta({
		description:
			'How long, in minutes, `--watch` waits after a Pause that gave no reset time before it looks again.'
	}),
	backoffSeconds: z.number().positive('a number of seconds above 0').optional().meta({
		description:
			'How long, in seconds, the first Rate limit with no reset time pauses a run; each later one doubles it.'
	})
});

// A key config.json may set.
export type PersonKey = keyof z.infer<typeof PersonConfigSchema>;

// Every key config.json may set, in the schema's order, each with the schema's one line on it.
export const PERSON_KEYS: readonly { readonly key: PersonKey; readonly description: string }[] =
	PersonConfigSchema.keyof().options.map((key) => ({
		key,
		description: PersonConfigSchema.shape[key].description ?? ''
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
	// the minutes a Building Build may go with no Logbook entry and no Transcript line before the Fleet shows it as Stuck
	readonly stuckMinutes: number;
	// the share of its cap a running Session may pass before the Fleet shows its Build as Costly, above 0 up to 1
	readonly costlyShare: number;
	// whose Features to build; left out, the person signed in to the Tracker
	readonly assignee?: string;
	// the Claude login of the sessions: a name, a path, or `default`; left out, the terminal's own
	readonly profile?: string;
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

// The person's settings, the defaults where the file is missing or silent, or a ConfigError naming each wrong field.
export function loadPersonConfig(env: Env): PersonConfig {
	const {
		app,
		dailyUsd = DEFAULT_DAILY_USD,
		pollSeconds = DEFAULT_POLL_SECONDS,
		parallel = DEFAULT_PARALLEL,
		stuckMinutes = DEFAULT_STUCK_MINUTES,
		costlyShare = DEFAULT_COSTLY_SHARE,
		assignee,
		profile,
		usageReserve,
		useOverage,
		pauseMinutes,
		backoffSeconds
	} = readPersonConfig(env);
	return {
		dailyUsd,
		pollSeconds,
		parallel,
		stuckMinutes,
		costlyShare,
		...(app === undefined ? {} : { app }),
		...(assignee === undefined ? {} : { assignee }),
		...(profile === undefined ? {} : { profile }),
		...(usageReserve === undefined ? {} : { usageReserve }),
		...(pauseMinutes === undefined ? {} : { pauseMinutes }),
		...(backoffSeconds === undefined ? {} : { backoffSeconds }),
		...(useOverage === undefined ? {} : { useOverage })
	};
}
