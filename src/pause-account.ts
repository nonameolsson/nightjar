// Whose limit a Pause is on, and how to go on with another Claude account: what the terminal and `nightjar ui` say beside the Pause's own words (`pauseWords`, which go to the Tracker and the Logbook too and so name no account). It names accounts and profiles, so it is for the person's own machine only. It asks no claude: the run found the profiles (src/profiles.ts) and wrote them to status.json.
import { claudeAccountWords } from './account.js';
import { localTime } from './limit.js';
import { isLoginLimit, ownerAccount } from './login-pause.js';
import { shellQuote } from './session-copy.js';
import type { ClaudeAccount, PauseAccount, PauseProfile } from './status-shape.js';
import type { FactoryView } from './status-reader.js';
import { pauseOf, running } from './view-text.js';

// A command to go on with, and what is said after it: the account it starts on, and when that account's own Pause ends. An empty note says nothing.
export interface PauseCommand {
	readonly command: string;
	readonly note: string;
}

// What is said beside a Pause: whose limit it is, then how to go on, and the commands for it. `lead` is null where there is no command to give.
export interface PauseAside {
	readonly whose: string;
	readonly lead: string | null;
	readonly commands: readonly PauseCommand[];
}

// How the person starts a run again: the command, and whether the run that is paused has to be stopped first, as one that ends on the Pause has not.
export interface HowToStart {
	readonly command: string;
	readonly stopFirst: boolean;
}

const WATCH: HowToStart = { command: 'nightjar --watch', stopFirst: true };

function whoseWords(account: ClaudeAccount): string {
	switch (account.kind) {
		case 'known': {
			const { email, organization } = account;
			return `This is ${email}'s limit${organization === null ? '' : ` (${organization})`}.`;
		}
		case 'token':
			return "This is a saved token's limit, and the token's account is not known.";
		case 'unknown':
			return 'Which Claude account this limit is on is not known.';
	}
}

const emailOf = (account: ClaudeAccount): string | null =>
	account.kind === 'known' ? account.email.toLowerCase() : null;

// An offered account by its email, with its organization only where the email alone would not tell it from the paused account or from another offered.
function offeredWords(
	account: ClaudeAccount,
	paused: ClaudeAccount,
	offered: readonly PauseProfile[]
): string {
	if (account.kind !== 'known' || account.organization === null) return claudeAccountWords(account);
	const email = emailOf(account);
	const alike = [paused, ...offered.map((p) => p.account)].some(
		(other) =>
			other.kind === 'known' &&
			emailOf(other) === email &&
			other.organization !== account.organization
	);
	return alike ? `${account.email}, ${account.organization}` : account.email;
}

// What to say beside a Pause on `pause.account`'s limit. The profiles are those the run found on another account; those with no Pause of their own come first. While they are not known yet it says only whose limit it is.
export function pauseAside(
	pause: PauseAccount,
	now: Date,
	how: HowToStart = WATCH,
	zone?: string
): PauseAside {
	const { account, profiles } = pause;
	const whose =
		pause.pool === true
			? 'These are the limits of every login in your Login pool.'
			: whoseWords(account);
	if (profiles === undefined) return { whose, lead: null, commands: [] };
	const another = account.kind === 'known';
	const start = how.stopFirst ? 'stop this run and start it' : 'start it';
	const command = (name: string) => `${how.command} --profile ${name}`;
	// "other" always: the profiles leave out the run's own account too, which may be signed in while whose limit it is is not known
	if (profiles.length === 0) {
		return {
			whose,
			lead: `No other account is signed in on this machine. To go on now, sign one in to a profile, with a name you choose for NAME, then ${start} on that profile:`,
			commands: [
				{ command: 'CLAUDE_CONFIG_DIR=~/.claude-NAME claude auth login', note: '' },
				{ command: command('NAME'), note: '' }
			]
		};
	}
	const until = ({ pausedUntil }: PauseProfile): Date | null => {
		const at = pausedUntil === null ? null : new Date(pausedUntil);
		return at !== null && at.getTime() > now.getTime() ? at : null;
	};
	const free = profiles.filter((p) => until(p) === null);
	const held = profiles.filter((p) => until(p) !== null);
	let lead = `To go on now, ${start} on ${another ? 'another account' : 'a profile whose account is not at its limit'}:`;
	if (free.length === 0)
		lead = `Every other account signed in on this machine has a Pause of its own. Once one ends, ${start} there:`;
	return {
		whose,
		lead,
		commands: [...free, ...held].map((p) => {
			const at = until(p);
			const own = at === null ? '' : `, its own Pause ends ${localTime(at, now, zone)}`;
			return {
				command: command(shellQuote(p.name)),
				note: `${offeredWords(p.account, account, profiles)}${own}`
			};
		})
	};
}

// The same as the terminal's lines: whose limit and how to go on, then a line per command.
export const asideLines = ({ whose, lead, commands }: PauseAside): readonly string[] => [
	lead === null ? whose : `${whose} ${lead}`,
	...commands.map((c) => `  ${c.command}${c.note === '' ? '' : ` (${c.note})`}`)
];

// A Pause of the whole Login pool, before the run found the profiles outside it: the Pause's own words name each login by its entry
const POOL: PauseAccount = { account: { kind: 'unknown' }, pool: true };

// What to say beside the Pause of the run that is going, from its status.json; null while it is on no limit of a Claude login. A Pause the run has not yet said whose it is, as while a build that reached the limit still ends, is the run's own account's, but one on the Usage reserve is whose the stored one that holds the run is.
export function runPauseAside(view: FactoryView, now: Date, zone?: string): PauseAside | null {
	const { status, loginPause } = view;
	const paused = pauseOf(view);
	const limit = paused?.limit;
	if (status === null || !running(view) || !isLoginLimit(limit)) return null;
	if (status.pauseAccount !== undefined) return pauseAside(status.pauseAccount, now, WATCH, zone);
	if (paused?.logins != null && paused.logins.length > 0) return pauseAside(POOL, now, WATCH, zone);
	if (limit === 'reserve' && loginPause?.limit === 'reserve') return storedPauseAside(view, now);
	return status.claudeAccount === undefined
		? null
		: pauseAside({ account: status.claudeAccount }, now, WATCH, zone);
}

// The same for the Pause the Claude login's file holds, from whom the file says it is. No run found the profiles for it, so it gives no command.
export const storedPauseAside = (view: FactoryView, now: Date): PauseAside | null =>
	view.loginPause === undefined
		? null
		: pauseAside(
				view.loginPause.logins === undefined
					? { account: ownerAccount(view.loginPause.owner) }
					: POOL,
				now
			);
