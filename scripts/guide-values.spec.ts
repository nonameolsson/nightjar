import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_PORT } from '../src/app-command.js';
import { LIMITS } from '../src/build.js';
import { FIRST_TRY_MS } from '../src/capture.js';
import { SECTION_BYTES } from '../src/case-file.js';
import {
	DEFAULT_CONFLICTS,
	DEFAULT_EXPLORE,
	DEFAULT_PREFLIGHT,
	DEFAULT_PULL_CHECKS,
	DEFAULT_REACH,
	DEFAULT_REVIEW_FIX_ROUNDS,
	DEFAULT_VERIFIER
} from '../src/config.js';
import { MAX_REFERENCED } from '../src/explore.js';
import { RENEW_MS } from '../src/github/app-token.js';
import { CHANGES_LISTED } from '../src/measures-window.js';
import {
	DEFAULT_DAILY_USD,
	DEFAULT_PARALLEL,
	DEFAULT_POLL_SECONDS,
	MAX_PARALLEL
} from '../src/person-config.js';
import { PASSING_TRIES, waitAfter } from '../src/passing-retry.js';
import { RETRO_DAYS } from '../src/retro.js';
import { SHOWN_OUTPUT } from '../src/settings.js';
import { DEFAULT_MARK, DEFAULT_SIGNAL_NAMES, SIGNALS, type Signal } from '../src/signals.js';
import { MERGED_DAYS } from '../src/standing.js';
import { SHORTLIST_MINUTES, SHORTLIST_USD } from '../src/shortlist.js';
import { SURVEY_USD } from '../src/survey.js';
import { ITEMS_SHOWN } from '../src/ui-measures-tab.js';
import { WINDOWS_SHOWN } from '../src/ui-wall.js';
import { UI_PORT } from '../src/ui.js';

const ARTICLES = 'docs/articles';

// Runs of spaces and tabs read as one, so prettier re-padding a table row changes nothing.
const squeeze = (text: string) => text.replace(/[ \t]+/g, ' ');

const daily = String(DEFAULT_DAILY_USD);
const poll = String(DEFAULT_POLL_SECONDS);
const maxParallel = String(MAX_PARALLEL);
const ticket = `$${String(LIMITS.ticketUsd)} and ${String(LIMITS.ticketMinutes)} minutes`;
// A Signal's default name as the Articles write it: linked to its entry (scripts/docs-links.ts)
const label = (signal: Signal) =>
	`[\`${DEFAULT_SIGNAL_NAMES[signal]}\`](reference/signals.md#${DEFAULT_SIGNAL_NAMES[signal]})`;
// `label`, from an Article under learn/
const learnLabel = (signal: Signal) =>
	`[\`${DEFAULT_SIGNAL_NAMES[signal]}\`](../reference/signals.md#${DEFAULT_SIGNAL_NAMES[signal]})`;
// The Case file's cap: its sections' shares added up, in whole KB.
const caseFileKb = String(
	Math.round(Object.values(SECTION_BYTES).reduce((sum, bytes) => sum + bytes, 0) / 1024)
);
// The waits between a passing fault's tries, in minutes, as the Articles say them.
const retryWaits = Array.from({ length: PASSING_TRIES - 1 }, (_, i) =>
	String(waitAfter(i + 1) / 60_000)
).join(' and then ');
// The waits of a Retry, in minutes, and the try whose stop hands the Feature back, as limits.md says them.
const [firstWait, secondWait] = [waitAfter(1) / 60_000, waitAfter(2) / 60_000].map(String);
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];
const lastTry = ORDINALS[PASSING_TRIES - 1] ?? String(PASSING_TRIES);
// The Review's rounds on the default config, as logbook.md says them: one round, then one more after each fix round.
const reviewRounds = String(DEFAULT_REVIEW_FIX_ROUNDS + 1);
const allLabels = `${SIGNALS.slice(0, -1).map(label).join(', ')} and ${label('explore')}`;

// Each default an Article quotes: the Article, the constant, and the words it quotes it in.
const QUOTED: readonly (readonly [string, string, string])[] = [
	['run.md', 'FIRST_WAIT_MS, WAIT_GROWTH', `again on its own, ${retryWaits} minutes later`],
	[
		'troubleshooting.md',
		'FIRST_WAIT_MS, WAIT_GROWTH',
		`again on its own, ${retryWaits} minutes later`
	],
	['joining.md', 'DEFAULT_DAILY_USD', `$${daily} a day`],
	['run.md', 'DEFAULT_DAILY_USD', `capped at $${daily}`],
	['settings.md', 'DEFAULT_DAILY_USD', `| \`dailyUsd\` | \`${daily}\` |`],
	['settings.md', 'DEFAULT_PARALLEL', `| \`parallel\` | \`${String(DEFAULT_PARALLEL)}\` |`],
	['settings.md', 'MAX_PARALLEL', `from \`1\` to \`${maxParallel}\``],
	['settings.md', 'DEFAULT_POLL_SECONDS', `| \`pollSeconds\` | \`${poll}\` |`],
	['run.md', 'DEFAULT_POLL_SECONDS', `every ${String(DEFAULT_POLL_SECONDS / 60)} minutes`],
	['run.md', 'LIMITS.ticketUsd, LIMITS.ticketMinutes', `up to ${ticket}`],
	['configure.md', 'LIMITS.ticketUsd', `\`ticketUsd\` (default ${String(LIMITS.ticketUsd)})`],
	[
		'configure.md',
		'LIMITS.ticketMinutes',
		`\`ticketMinutes\` (default ${String(LIMITS.ticketMinutes)})`
	],
	[
		'configure.md',
		'LIMITS.ticketUsd, LIMITS.ticketMinutes, LIMITS.fixRounds',
		`$${String(LIMITS.ticketUsd)}, ${String(LIMITS.ticketMinutes)} minutes and ${String(LIMITS.fixRounds)} fix rounds`
	],
	[
		'learn/talk-back.md',
		'LIMITS.feedbackRounds, DEFAULT_PULL_CHECKS, DEFAULT_CONFLICTS',
		`| ${String(LIMITS.feedbackRounds)} without a Go, any number with one | ${String(DEFAULT_PULL_CHECKS.fixRounds)} | ${String(DEFAULT_CONFLICTS.fixRounds)} that worked |`
	],
	['configure.md', 'LIMITS.fixRounds', `(0 to 10, default ${String(LIMITS.fixRounds)})`],
	[
		'configure.md',
		'LIMITS.reviewUsd, LIMITS.reviewMinutes',
		`\`usd\` (default ${String(LIMITS.reviewUsd)}) and \`minutes\` (default ${String(LIMITS.reviewMinutes)}) cap the review's Sessions`
	],
	[
		'configure.md',
		'DEFAULT_VERIFIER',
		`, and Nightjar runs them. \`usd\` (default ${String(DEFAULT_VERIFIER.usd)}) and \`minutes\` (default ${String(DEFAULT_VERIFIER.minutes)}) cap it`
	],
	['run.md', 'UI_PORT', `<http://127.0.0.1:${String(UI_PORT)}>`],
	['measures.md', 'CHANGES_LISTED', `The list shows up to ${String(CHANGES_LISTED)} changes`],
	['measures.md', 'ITEMS_SHOWN', `Each list shows up to ${String(ITEMS_SHOWN)}.`],
	['try-the-factory.md', 'WINDOWS_SHOWN', `Each shows at most ${String(WINDOWS_SHOWN)} windows`],
	['learn/one-build.md', 'UI_PORT', `The page links use port ${String(UI_PORT)}.`],
	[
		'learn/one-build.md',
		'SHOWN_OUTPUT',
		`up to ${SHOWN_OUTPUT.bashOutputMaxChars.toLocaleString('en-US')} characters of a command's output`
	],
	[
		'nightjar-app.md',
		'APP_PORT',
		`a page on your own machine, \`http://127.0.0.1:${String(APP_PORT)}\``
	],
	[
		'nightjar-app.md',
		'APP_PORT',
		`\`ssh -L ${String(APP_PORT)}:127.0.0.1:${String(APP_PORT)} server\`. Then open \`http://127.0.0.1:${String(APP_PORT)}\``
	],
	[
		'nightjar-app.md',
		'RENEW_MS',
		`renews it ${String(RENEW_MS / 60_000)} minutes before it expires`
	],
	[
		'preflight.md',
		'DEFAULT_PREFLIGHT',
		`By default it may spend $${String(DEFAULT_PREFLIGHT.usd)} and ${String(DEFAULT_PREFLIGHT.minutes)} minutes.`
	],
	[
		'running-app.md',
		'FIRST_TRY_MS',
		`It takes up to ${String(FIRST_TRY_MS / 1000)} seconds longer`
	],
	['retro.md', 'RETRO_DAYS', `the last ${String(RETRO_DAYS)} days`],
	['the-go.md', 'MERGED_DAYS', `with nothing kept it looks ${String(MERGED_DAYS)} days back`],
	[
		'limits.md',
		'LIMITS.ticketUsd',
		`| $${String(LIMITS.ticketUsd)} | [\`limits.ticketUsd\`](reference/factory-json.md#limitsticketusd) |`
	],
	['limits.md', 'DEFAULT_DAILY_USD', `| $${daily} | \`dailyUsd\` in config.json |`],
	[
		'limits.md',
		'PASSING_TRIES, FIRST_WAIT_MS, WAIT_GROWTH',
		`| Tries of a build a Passing fault stops (a Retry) | ${String(PASSING_TRIES)} (the next ${firstWait} min later, then ${secondWait} min) |`
	],
	[
		'troubleshooting.md',
		'FIRST_WAIT_MS, WAIT_GROWTH',
		`tries the Feature again on its own, ${firstWait} and then ${secondWait} minutes later`
	],
	['troubleshooting.md', 'PASSING_TRIES', `If the ${lastTry} try fails too`],
	[
		'limits.md',
		'DEFAULT_VERIFIER',
		`| Spend and minutes per Verifier | $${String(DEFAULT_VERIFIER.usd)}, ${String(DEFAULT_VERIFIER.minutes)} | [\`verifier.usd\`](reference/factory-json.md#verifierusd), [\`verifier.minutes\`](reference/factory-json.md#verifierminutes) |`
	],
	[
		'limits.md',
		'DEFAULT_CONFLICTS.fixUsd, DEFAULT_CONFLICTS.fixMinutes',
		`| Spend and minutes per Conflict fix | $${String(DEFAULT_CONFLICTS.fixUsd)}, ${String(DEFAULT_CONFLICTS.fixMinutes)} | [\`conflicts.fixUsd\`](reference/factory-json.md#conflictsfixusd), \`fixMinutes\` |`
	],
	[
		'limits.md',
		'DEFAULT_CONFLICTS.fixRounds',
		`| Conflict fixes that worked, per pull request | ${String(DEFAULT_CONFLICTS.fixRounds)} | [\`conflicts.fixRounds\`](reference/factory-json.md#conflictsfixrounds) |`
	],
	['survey.md', 'SURVEY_USD', `one session of at most $${String(SURVEY_USD)} and 10 minutes`],
	[
		'shortlist.md',
		'SHORTLIST_USD, SHORTLIST_MINUTES',
		`one session of at most $${String(SHORTLIST_USD)} and ${String(SHORTLIST_MINUTES)} minutes`
	],
	[
		'limits.md',
		'SHORTLIST_USD, SHORTLIST_MINUTES',
		`| Spend and minutes per Shortlist | $${String(SHORTLIST_USD)}, ${String(SHORTLIST_MINUTES)} | none: fixed |`
	],
	['explore.md', 'MAX_REFERENCED', `puts up to ${String(MAX_REFERENCED)} of them in the prompt`],
	[
		'explore.md',
		'DEFAULT_EXPLORE',
		`at most $${String(DEFAULT_EXPLORE.usd)} and ${String(DEFAULT_EXPLORE.minutes)} minutes`
	],
	['configure.md', 'DEFAULT_SIGNAL_NAMES', `The defaults are ${allLabels}.`],
	['configure.md', 'DEFAULT_MARK', `\`${DEFAULT_MARK}\` unless you rename it`],
	...SIGNALS.map(
		(signal) =>
			[
				'learn/signals-and-the-go.md',
				`DEFAULT_SIGNAL_NAMES.${signal}`,
				`| ${learnLabel(signal)} |`
			] as const
	),
	['first-feature.md', 'DEFAULT_SIGNAL_NAMES.go', `add the label ${label('go')}`],
	['run.md', 'DEFAULT_SIGNAL_NAMES.go', `add the label ${label('go')}`],
	['troubleshooting.md', 'DEFAULT_SIGNAL_NAMES.go', `the Go, ${label('go')}`],
	['write-a-feature.md', 'DEFAULT_SIGNAL_NAMES.ready', `the label ${label('ready')} on each`],
	['troubleshooting.md', 'DEFAULT_SIGNAL_NAMES.ready', `carry ${label('ready')}`],
	['run.md', 'DEFAULT_SIGNAL_NAMES.ready', `for ${label('ready')}, then take`],
	// a heading, which links nothing
	[
		'troubleshooting.md',
		'DEFAULT_SIGNAL_NAMES.needsInfo',
		`came back with \`${DEFAULT_SIGNAL_NAMES.needsInfo}\``
	],
	['run.md', 'DEFAULT_SIGNAL_NAMES.needsInfo', `swap its ${label('needsInfo')}`],
	['run.md', 'DEFAULT_SIGNAL_NAMES.human', `(or ${label('human')})`],
	['troubleshooting.md', 'SECTION_BYTES', `capped near ${caseFileKb} KB`],
	['many-repos.md', 'DEFAULT_REACH', `- \`"${DEFAULT_REACH}"\`, the default, is one run`],
	['logbook.md', 'DEFAULT_REVIEW_FIX_ROUNDS', `it is a dashed box: "up to ${reviewRounds} rounds"`],
	['logbook.md', 'DEFAULT_REVIEW_FIX_ROUNDS', `"Round 3 of ${reviewRounds}, only if round 2 asks"`],
	[
		'logbook.md',
		'DEFAULT_REVIEW_FIX_ROUNDS',
		`The "of ${reviewRounds}" in "Round 3 of ${reviewRounds}" is the limit`
	]
];

describe('docs/articles', () => {
	it.each(QUOTED)('%s quotes %s as the code has it', (page, _constant, text) => {
		expect(squeeze(readFileSync(join(ARTICLES, page), 'utf8'))).toContain(squeeze(text));
	});
});
