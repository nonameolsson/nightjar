// ~/.config/nightjar/config.json: one person's own settings, which no repo's factory.json may set.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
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

const PersonConfigSchema = z.strictObject({
	dailyUsd: z.number().positive('a dollar amount above 0').optional(),
	pollSeconds: z
		.number()
		.min(MIN_POLL_SECONDS, `at least ${String(MIN_POLL_SECONDS)} seconds`)
		.optional(),
	parallel: z
		.number()
		.int(`a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.min(1, `a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.max(MAX_PARALLEL, `a whole number from 1 to ${String(MAX_PARALLEL)}`)
		.optional(),
	stuckMinutes: z.number().positive('a number of minutes above 0').optional(),
	costlyShare: z
		.number()
		.gt(0, 'a share of the cap above 0 and at most 1, such as 0.8')
		.max(1, 'a share of the cap above 0 and at most 1, such as 0.8')
		.optional(),
	assignee: z.string().regex(/\S/, 'a login on the Tracker').optional(),
	profile: z.string().regex(/\S/, 'a Claude profile: a name, a path, or default').optional(),
	usageReserve: z
		.number()
		.int(`a whole percent from 0 to ${String(MAX_USAGE_RESERVE)}`)
		.min(0, `a whole percent from 0 to ${String(MAX_USAGE_RESERVE)}`)
		.max(MAX_USAGE_RESERVE, `a whole percent from 0 to ${String(MAX_USAGE_RESERVE)}`)
		.optional(),
	useOverage: z.boolean('true or false').optional(),
	pauseMinutes: z.number().positive('a number of minutes above 0').optional(),
	backoffSeconds: z.number().positive('a number of seconds above 0').optional()
});

export interface PersonConfig {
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

// How many Slots a run holds: `--parallel` wins over the person's `parallel`.
export const slotsFor = (flag: number | undefined, person: PersonConfig): number =>
	flag ?? person.parallel;

// The person's settings, the defaults where the file is missing or silent, or a ConfigError naming each wrong field.
export function loadPersonConfig(env: Env): PersonConfig {
	const path = personConfigPath(env);
	let text: string;
	try {
		text = readFileSync(path, 'utf8');
	} catch {
		return {
			dailyUsd: DEFAULT_DAILY_USD,
			pollSeconds: DEFAULT_POLL_SECONDS,
			parallel: DEFAULT_PARALLEL,
			stuckMinutes: DEFAULT_STUCK_MINUTES,
			costlyShare: DEFAULT_COSTLY_SHARE
		};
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
	const {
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
	} = parsed.data;
	return {
		dailyUsd,
		pollSeconds,
		parallel,
		stuckMinutes,
		costlyShare,
		...(assignee === undefined ? {} : { assignee }),
		...(profile === undefined ? {} : { profile }),
		...(usageReserve === undefined ? {} : { usageReserve }),
		...(pauseMinutes === undefined ? {} : { pauseMinutes }),
		...(backoffSeconds === undefined ? {} : { backoffSeconds }),
		...(useOverage === undefined ? {} : { useOverage })
	};
}
