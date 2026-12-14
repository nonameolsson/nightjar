// The Key's map from a Build's state to the Standings its Feature can stand in, each with the fact that decides it. A Build says how Nightjar's last piece of work ended; the Standing, from `standingOf()` (src/standing.ts), says where the Feature is now. `src/ui-build-key.spec.ts` runs every combination of what the rule reads through `standingOf()` and fails when this table claims a pair the rule never gives, or leaves out one it does.
import { html, joinHtml, type Html } from './html.js';
import { escapeHtml as escape } from './markdown.js';
import type { BuildState } from './builds.js';
import type { Standing } from './standing.js';

// One Standing a Build state can lead to, and the fact that decides it
export interface Lead {
	readonly standing: Standing;
	readonly when: string;
}

const SIGNAL = 'when a Signal asks for you';
const GO = 'when the Go is given';
const DRAFT = 'while its draft is open';
const MERGES = 'once it merges';
const NOTHING = 'when it has no Signal and no open draft';

export const BUILD_LEADS: Readonly<Record<BuildState, readonly Lead[]>> = {
	queued: [{ standing: 'queue', when: 'while it carries the Go' }],
	building: [{ standing: 'building', when: 'while a Slot holds it' }],
	handedBack: [
		{ standing: 'waiting', when: SIGNAL },
		{ standing: 'queue', when: GO },
		{ standing: 'pull', when: DRAFT },
		{ standing: 'merged', when: MERGES },
		{ standing: 'shelf', when: NOTHING }
	],
	draftOpened: [
		{ standing: 'pull', when: DRAFT },
		{ standing: 'merged', when: MERGES },
		{ standing: 'waiting', when: SIGNAL },
		{ standing: 'queue', when: GO },
		{ standing: 'shelf', when: 'once its draft closes unmerged' }
	],
	failed: [
		{ standing: 'waiting', when: 'while it has no Go' },
		{ standing: 'queue', when: GO },
		// a listed Feature with no Signal whose last Build failed waits on the person first, so only one the Tracker lists nowhere reaches Pull request
		{
			standing: 'pull',
			when: 'while its pull request is open, though its issue is closed or not yours'
		},
		{ standing: 'merged', when: MERGES }
	],
	paused: [
		{ standing: 'queue', when: GO },
		{ standing: 'pull', when: DRAFT },
		{ standing: 'merged', when: MERGES },
		{ standing: 'waiting', when: SIGNAL },
		{ standing: 'shelf', when: NOTHING }
	],
	// a Stop puts needs a person on the Feature, so Waiting on you is the usual lead
	stopped: [
		{ standing: 'waiting', when: SIGNAL },
		{ standing: 'queue', when: GO },
		{ standing: 'pull', when: DRAFT },
		{ standing: 'merged', when: MERGES },
		{ standing: 'shelf', when: NOTHING }
	]
};

// The Build states in the order the Key lists them; the spec holds it to every key of BUILD_LEADS
export const BUILD_KEY_STATES: readonly BuildState[] = [
	'queued',
	'building',
	'handedBack',
	'draftOpened',
	'failed',
	'paused',
	'stopped'
];

// The Key's table: a row for each Build state, its mark and word, and each Standing it can lead to with the fact that decides it
export function buildKeyHtml(
	buildWords: Readonly<Record<BuildState, string>>,
	standingWords: Readonly<Record<Standing, string>>
): Html {
	const rows = BUILD_KEY_STATES.map((s) => {
		const leads = BUILD_LEADS[s].map(
			(l) => html`<li>→ <b>${escape(standingWords[l.standing])}</b> ${escape(l.when)}</li>`
		);
		return html`<tr><th scope="row"><i class="bmark" data-bstate="${s}" aria-hidden="true"></i>${escape(buildWords[s])}</th><td><ul>${joinHtml(leads)}</ul></td></tr>`;
	});
	return html`<table class="legend buildkey"><caption>Where a Build can leave its Feature</caption><tbody>${joinHtml(rows)}</tbody></table>`;
}
