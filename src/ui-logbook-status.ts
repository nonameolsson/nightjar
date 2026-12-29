// The status box of a Feature's Logbook page, over its tabs in every state: how the Feature stands, one sentence that says why, the person's next move as its one button, and what comes after it. It draws what `src/feature-status.ts` works out and decides nothing; what a page alone can give (where a link leads, the Fleet's own Give the Go) comes in beside it.
import type { FeatureStatus, Move } from './feature-status.js';
import { escape, html, withCode, type Html } from './html.js';
import { conflictLink } from './ui-drawer.js';
import { EXTERNAL, safeUrl } from './ui-links.js';
import { stateIcon } from './ui-logbook-map.js';
import { factChip } from './ui-pull-facts.js';
import { idText } from './view-text.js';

export interface StatusParts {
	// the build in flight: its Tickets' ring, which leads the headline in the mark's place, and the step it is on, after the sentence
	readonly ring?: Html | '';
	readonly doing?: Html;
	// when the pull request merged, which ends the sentence
	readonly mergedAt?: Html;
	// the Fleet's Give the Go, where the page can write it
	readonly go?: Html | '';
	// the Feature on the Tracker, where the Go is given on a page that cannot
	readonly tracker?: { readonly url: string; readonly name: string } | undefined;
	// the Feature or Ticket whose question waits on the Tracker
	readonly asks?: { readonly id: string; readonly url: string; readonly name: string } | undefined;
	// what folds under the move, where the status says it does (`reviewFoldsHtml`)
	readonly folds?: Html;
	// where what a press of the Go did shows
	readonly result?: Html | '';
}

// Filled, as the box has one button and it is the move to make now
const link = (url: string, words: string, place: 'pull' | 'tracker', label?: string): Html =>
	safeUrl(url)
		? html`<a class="act ext go" data-alone href="${escape(url)}" ${EXTERNAL} data-place="${place}"${label === undefined ? html`` : html` aria-label="${escape(label)}"`}>${escape(words)}${label === undefined ? html`<span class="sr"> (opens in a new tab)</span>` : ''}</a>`
		: html``;

function moveHtml(move: Move, parts: StatusParts): Html {
	const { go = '', tracker, asks } = parts;
	switch (move.kind) {
		case 'settle':
			return html`<button type="button" class="act go" data-alone data-opens-tab="settle">${withCode(move.words)}</button>`;
		case 'giveGo': {
			const given =
				go !== ''
					? go
					: tracker === undefined
						? html``
						: link(tracker.url, `Give the Go on ${tracker.name}`, 'tracker');
			// a fix comes first, so the Go is drawn outlined
			return move.alone ? given : html`<span class="lb-after">${given}</span>`;
		}
		case 'pull':
			return link(move.url, move.words, 'pull');
		case 'conflict': {
			const to = conflictLink(move.url);
			return to === null ? html`` : link(to.href, to.words, 'pull');
		}
		case 'answer':
			return asks === undefined
				? html``
				: link(asks.url, 'Answer', 'tracker', `Answer ${idText(asks.id)} on ${asks.name}`);
		case 'tracker':
			return asks === undefined ? html`` : link(asks.url, `Open on ${asks.name}`, 'tracker');
	}
}

export function statusHtml(status: FeatureStatus, parts: StatusParts = {}): Html {
	const { mark, headline, why, move, after, toSettle, settled } = status;
	const { ring = '', doing, mergedAt, folds, result = '' } = parts;
	const merged = mergedAt !== undefined;
	const said = merged ? html`${withCode(why.replace(/\.$/, ''))} ${mergedAt}.` : withCode(why);
	const button = move === null ? html`` : moveHtml(move, parts);
	// the To settle tab has the Go and its result while anything is open there
	const told = toSettle > 0 ? '' : result;
	const { fact, place } = status;
	// while it builds, the step it is on is the sentence, as the headline has said that it builds
	const sentence =
		mark === 'live' && doing !== undefined
			? html`<span>${doing}</span>${place === undefined ? '' : html` ${escape(place)}`}`
			: html`${fact === undefined ? '' : html`${factChip(fact)} `}${said}${doing === undefined ? '' : html` <span>${doing}</span>`}`;
	// while To settle is open its button would lead nowhere, so the stylesheet draws these words in its place
	const below =
		move?.kind === 'settle' ? html`<span class="lb-below">${escape(move.below)} </span>` : '';
	// the headline alone is announced as a live event changes it: the step line and its clocks change all the time
	return html`<section class="lb-standing lb-is-${mark}${merged ? ' lb-merged' : ''}" aria-labelledby="lb-status" data-settled="${escape(settled)}"><h2 class="lb-head" id="lb-status" aria-live="polite">${mark === 'live' && ring !== '' ? ring : stateIcon(mark)}${escape(headline)}</h2><p class="lb-why">${sentence}</p><div class="lb-do">${button}<p class="lb-then">${below}${withCode(after)}</p></div>${told}${folds ?? ''}</section>`;
}
