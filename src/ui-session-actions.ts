// The Fleet's own actions on a Session's Build, in the Session page's header (docs/adr/0021): Stop, Give the Go and Take over, offered on the Builds the Fleet's line offers them on (`buildActions`, src/ui-fleet-actions.ts) and posted to the same write the Fleet's lines post to, `POST /fleet/<action>?feature=<id>`, which checks each press again and refuses one from another site. The page adds no write of its own.
import { browserScript, joinScripts, serverValues } from './browser-script.js';
import { escape, html, joinHtml, type Html } from './html.js';
import { reviewChoices } from './review-choices.js';
import {
	ACTION_PATH,
	ACTION_WORDS,
	FLEET_ACTIONS,
	TAKE_BACK_WORDS,
	unansweredWhy,
	type FleetAction
} from './ui-fleet-actions.js';
import { idText } from './view-text.js';

// The buttons, one for each action offered on the Session's Build, Stop last; nothing where none is offered. On a Build handed back for its Review, Give the Go's title says what it starts, the Feature page's line for that choice (src/review-choices.ts).
export function sessionActionsHtml(
	feature: string,
	actions: readonly FleetAction[],
	reviewHanded = false,
	// what Give the Go says while it waits for its second press, in place of its usual ask
	goAsk?: string
): Html | '' {
	if (actions.length === 0) return '';
	const id = escape(idText(feature));
	const buttons = actions.map((a) => {
		const words = ACTION_WORDS[a];
		const hint =
			a === 'giveGo' && reviewHanded
				? (reviewChoices().find((c) => c.id === 'giveGo')?.line ?? words.hint)
				: words.hint;
		const ask =
			a === 'giveGo' && goAsk !== undefined ? html` data-sask="${escape(goAsk)}"` : html``;
		return html`<button type="button" class="fact${a === 'stop' ? ' stop' : a === 'giveGo' ? ' go' : ''}" data-saction="${a}" data-starget="${escape(feature)}"${ask} aria-label="${escape(words.button)} ${id}" title="${escape(hint)}">${escape(words.button)}</button>`;
	});
	return html`<div class="sactions" role="group" aria-label="Actions on the Build of ${id}">${joinHtml(buttons, html` `)}</div>`;
}

// Take it back, beside a Go this page gave while no run has taken the Feature: one press, as giving the Go again undoes it. It posts to the Fleet's own write (`TAKE_BACK_PATH`), through the same script.
export const takeBackAct = (feature: string): Html =>
	html`<div class="sactions" role="group" aria-label="The Go of ${escape(idText(feature))}"><button type="button" class="fact" data-saction="takeBack" data-starget="${escape(feature)}" aria-label="${escape(`${TAKE_BACK_WORDS.button} ${idText(feature)}`)}">${TAKE_BACK_WORDS.button}</button></div>`;

// Give the Go's second-press ask on a Review hand-back whose person's issue waits for its reply
export const GO_BEFORE_REPLY = 'Replied? Press again';

// Its second-press ask on the Feature's page otherwise, which says that a press is still to come
export const GO_AGAIN = 'Press again to give the Go';

// Where a press's result shows: outside the head, which a running Session's push draws again, so what a press said stays when its button goes; and where a screen reader hears that a press waits for its second
export const SESSION_ACTION_RESULT = html`<p class="fresult sresult" data-sresult role="status" hidden></p><p class="sr" data-sasked role="status"></p>`;

// The page script's half, src/browser/session-actions.ts, with the words of each action written ahead of it, for a page whose own script already has where a press posts (`FLEET_POST_SCRIPT` in src/ui-fleet.ts).
export const SESSION_ACTIONS_PART = joinScripts(
	serverValues({
		SACT_DONE: {
			...Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].done])),
			takeBack: TAKE_BACK_WORDS.done
		},
		SACT_FAILED: {
			...Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].failed])),
			takeBack: TAKE_BACK_WORDS.failed
		},
		SACT_BUTTON: {
			...Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].button])),
			takeBack: TAKE_BACK_WORDS.button
		},
		SACT_ASK: Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].ask])),
		SACT_AGAIN: Object.fromEntries(FLEET_ACTIONS.map((a) => [a, ACTION_WORDS[a].again])),
		idText
	}),
	browserScript('session-actions')
);

// The same on a page with no other press, the Session page and the Logbook page
export const SESSION_ACTIONS_SCRIPT = joinScripts(
	serverValues({ unansweredWhy, ACTION_PATH }),
	SESSION_ACTIONS_PART
);
