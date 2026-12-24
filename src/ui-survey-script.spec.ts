// The Survey tab's page script (src/browser/survey.ts) on a press of Make this the Feature, run over stand-in elements as the Fleet's is (src/ui-fleet-actions.spec.ts): what the press posts, how the button reads while it is in flight, what a refusal says on the card, and that the words stay across a live swap, which draws the card again.
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { FLEET_SCRIPT } from './ui-fleet.js';
import { unansweredWhy } from './ui-fleet-actions.js';
import { MAKE_WORDS, SURVEY_MAKE_PATH } from './ui-survey-make.js';
import { SURVEY_SCRIPT } from './ui-survey.js';

const SURVEY = 'survey-2026-12-09';
const KEY = `${SURVEY}#2`;
const ASK = 'Make 1 Feature and 2 Tickets?';

interface Reply {
	ok: boolean;
	status: number;
	json: () => Promise<unknown>;
}
const refused = (status: number, why: string): Reply => ({
	ok: false,
	status,
	json: () => Promise.resolve({ ok: false, why })
});
const made: Reply = { ok: true, status: 200, json: () => Promise.resolve({ ok: true }) };

// a card as the server draws it: its button and its result line
interface Card {
	button: {
		dataset: Record<string, string>;
		attrs: Map<string, string>;
		setAttribute: (name: string, to: string) => void;
		textContent: string;
	};
	out: { hidden: boolean; textContent: string; dataset: Record<string, string> };
}

// a card's button and result line, and the page's script run over them; the Survey script reads two helpers of the Fleet's (`fleetWhy`, `unansweredWhy`), so the page's scripts run in the order the page runs them
function stage(answer: () => Promise<unknown>) {
	const card = (): Card => {
		const attrs = new Map<string, string>();
		return {
			button: {
				dataset: { smake: '2', survey: SURVEY, smkey: KEY, smask: ASK },
				attrs,
				setAttribute: (name, to) => attrs.set(name, to),
				textContent: MAKE_WORDS.button
			},
			out: { hidden: true, textContent: '', dataset: { smresult: KEY } }
		};
	};
	let drawn = card();
	const posted: string[] = [];
	const context = createContext({
		document: {
			querySelectorAll: (sel: string) =>
				sel === 'button[data-smake]' ? [drawn.button] : sel === '[data-smresult]' ? [drawn.out] : []
		},
		setTimeout: () => 0,
		clearTimeout: () => undefined,
		localStorage: { getItem: () => null, setItem: () => undefined },
		fetch: (url: string, init: { method: string }) => {
			posted.push(`${init.method} ${url}`);
			return answer();
		}
	});
	runInContext(FLEET_SCRIPT.source, context);
	runInContext(SURVEY_SCRIPT.source, context);
	const settle = async () => {
		await new Promise((done) => setImmediate(done));
		await new Promise((done) => setImmediate(done));
	};
	// one click on the button
	const click = async () => {
		context['pressed'] = {
			closest: (sel: string) => (sel === 'button[data-smake]' ? drawn.button : null)
		};
		const taken: unknown = runInContext('surveyClick(pressed)', context);
		await settle();
		return taken;
	};
	// the two presses that make a Feature: the first asks, the second makes it
	const press = async () => {
		await click();
		return click();
	};
	// the page draws the card again, as a push morphs it in: a new button and result line, as the server draws them
	const swap = () => {
		drawn = card();
		runInContext('applySurvey()', context);
	};
	return {
		posted,
		click,
		press,
		swap,
		settle,
		button: () => drawn.button,
		out: () => drawn.out,
		context
	};
}

const busy = (s: ReturnType<typeof stage>) => s.button().attrs.get('aria-disabled') === 'true';

describe('the Survey tab’s page script on a press', () => {
	it('asks on the first press, saying what it makes, and posts only on the second', async () => {
		const s = stage(() => Promise.resolve(made));
		await s.click();
		expect(s.posted).toEqual([]);
		expect(s.button().textContent).toBe(ASK);
		expect(s.button().dataset['armed']).toBe('true');
		expect(s.button().attrs.get('aria-label')).toBe(`${ASK} ${MAKE_WORDS.again}`);
		// a press anywhere else calls the ask off
		runInContext('surveyClick(null)', s.context);
		expect(s.button().textContent).toBe(MAKE_WORDS.button);
		await s.click();
		expect(s.posted).toEqual([]);
	});

	it('posts the Survey and the rank to the page, never a file, and leaves the card to the push that follows', async () => {
		const s = stage(() => Promise.resolve(made));
		expect(await s.press()).toBe(true);
		expect(s.posted).toEqual([`POST ${SURVEY_MAKE_PATH}?survey=${SURVEY}&rank=2`]);
		expect(busy(s)).toBe(false);
		expect(s.button().textContent).toBe(MAKE_WORDS.button);
		// nothing refused: the result line stays hidden, and the server draws the Feature made
		expect(s.out().hidden).toBe(true);
	});

	it('encodes a Survey name it posts', async () => {
		const s = stage(() => Promise.resolve(made));
		s.button().dataset['survey'] = 'survey 1&x';
		await s.press();
		expect(s.posted).toEqual([`POST ${SURVEY_MAKE_PATH}?survey=survey%201%26x&rank=2`]);
	});

	it('holds the button, focus and all, and says it is making while the press is in flight, and a second press posts nothing', async () => {
		const gate: { open: (reply: unknown) => void } = { open: () => undefined };
		const s = stage(
			() =>
				new Promise((done) => {
					gate.open = done;
				})
		);
		await s.press();
		expect(busy(s)).toBe(true);
		expect(s.button().textContent).toBe(MAKE_WORDS.making);
		// a second press, as a double click sends it
		await s.press();
		expect(s.posted).toHaveLength(1);
		// a push draws the card again meanwhile: the new button is held too
		s.swap();
		expect(busy(s)).toBe(true);
		expect(s.button().textContent).toBe(MAKE_WORDS.making);
		gate.open(made);
		await s.settle();
		expect(busy(s)).toBe(false);
		expect(s.button().textContent).toBe(MAKE_WORDS.button);
	});

	it('shows a refusal in words on the card, with the reason it gave, and gives the button back', async () => {
		const s = stage(() => Promise.resolve(refused(502, '403 Forbidden: no write access')));
		await s.press();
		expect(s.out().hidden).toBe(false);
		expect(s.out().textContent).toBe(`${MAKE_WORDS.failed}: 403 Forbidden: no write access`);
		expect(s.out().dataset['ok']).toBe('false');
		expect(busy(s)).toBe(false);
		expect(s.button().textContent).toBe(MAKE_WORDS.button);
	});

	it('says what to do next where the page answered with no reason, never the bare status', async () => {
		for (const status of [403, 404, 500]) {
			const s = stage(() =>
				Promise.resolve({ ok: false, status, json: () => Promise.reject(new Error('no body')) })
			);
			await s.press();
			expect(s.out().textContent).toBe(`${MAKE_WORDS.failed}: ${unansweredWhy(status)}`);
			expect(s.out().textContent).not.toContain(String(status));
		}
	});

	it('shows a page that does not answer as a refusal too', async () => {
		const s = stage(() => Promise.reject(new Error('offline')));
		await s.press();
		expect(s.out().textContent).toBe(`${MAKE_WORDS.failed}: ${unansweredWhy(0)}`);
		expect(s.out().dataset['ok']).toBe('false');
		expect(busy(s)).toBe(false);
	});

	it('keeps what a refusal said across a live swap, which draws the card with no words', async () => {
		const s = stage(() => Promise.resolve(refused(409, 'already made')));
		await s.press();
		s.swap();
		expect(s.out().hidden).toBe(false);
		expect(s.out().textContent).toBe(`${MAKE_WORDS.failed}: already made`);
		expect(s.out().dataset['ok']).toBe('false');
	});

	it('forgets a refusal once the press that follows it is made, so a swap shows no stale words', async () => {
		let reply: Reply = refused(502, 'the Tracker is down');
		const s = stage(() => Promise.resolve(reply));
		await s.press();
		reply = made;
		await s.press();
		s.swap();
		expect(s.out().hidden).toBe(true);
		expect(s.out().textContent).toBe('');
	});

	it('leaves the words the server drew when none was said here', () => {
		const s = stage(() => Promise.resolve(made));
		s.out().textContent = 'drawn by the server';
		s.out().hidden = false;
		runInContext('applySurvey()', s.context);
		expect(s.out().textContent).toBe('drawn by the server');
	});

	it('takes no click that is not on the button', async () => {
		const s = stage(() => Promise.resolve(made));
		s.context['pressed'] = { closest: () => null };
		expect(runInContext('surveyClick(pressed)', s.context)).toBe(false);
		expect(runInContext('surveyClick(null)', s.context)).toBe(false);
		await s.settle();
		expect(s.posted).toEqual([]);
	});

	it('posts nothing for a button that names no Survey or rank', async () => {
		const s = stage(() => Promise.resolve(made));
		delete s.button().dataset['survey'];
		await s.press();
		expect(s.posted).toEqual([]);
	});
});
