import { HTMLElement, Window } from 'happy-dom';
import { describe, expect, it, vi } from 'vitest';
import { browserScript } from './browser-script.js';
import type { LatestBuild } from './builds.js';
import { caller, TRIPWIRE_PATH, tripwireCallEntry, tripwireCallInput } from './ui-tripwire.js';

// a hand-back of the Review's question first, then a Tripwire on package.json at blob-1
const handed: Pick<LatestBuild, 'state' | 'handBackSteps'> = {
	state: 'handedBack',
	handBackSteps: [
		{ cause: 'review', issues: [0] },
		{ cause: 'tripwire', tripwires: [{ file: 'package.json', content: 'blob-1' }] }
	]
};
const AT = '2026-12-18T12:00:00.000Z';

describe('a call posted from the Feature page', () => {
	it('reads the file and the call from the JSON the press sends, and nothing else', () => {
		expect(tripwireCallInput('{"file":"package.json","call":"keep"}')).toEqual({
			file: 'package.json',
			call: 'keep'
		});
		expect(tripwireCallInput('{"file":"a b.json","call":"undo"}')).toEqual({
			file: 'a b.json',
			call: 'undo'
		});
		for (const raw of [
			'not json',
			'null',
			'{"file":"package.json"}',
			'{"file":"package.json","call":"delete"}',
			'{"file":"","call":"keep"}',
			'{"file":3,"call":"keep"}'
		])
			expect(tripwireCallInput(raw)).toBeNull();
	});

	it('is posted to the Feature’s own path', () => {
		expect(TRIPWIRE_PATH.exec('/features/12/tripwire')?.[1]).toBe('12');
		expect(TRIPWIRE_PATH.test('/features/12/reply')).toBe(false);
	});
});

describe('the Logbook entry of a call', () => {
	it('records the file, the content id the hand-back recorded, the call, who made it and when', () => {
		expect(
			tripwireCallEntry('8', handed, { file: 'package.json', call: 'keep' }, 'ann', AT)
		).toEqual({
			entry: {
				kind: 'tripwireCall',
				file: 'package.json',
				content: 'blob-1',
				call: 'keep',
				by: 'ann',
				at: AT,
				feature: '8'
			}
		});
	});

	it('refuses a file no Tripwire step of the latest hand-back names, and a Feature not handed back', () => {
		const refused = {
			status: 409,
			body: { ok: false, why: 'the last build asks nothing of this file; open the page again' }
		};
		expect(
			tripwireCallEntry('8', handed, { file: 'factory.json', call: 'keep' }, 'ann', AT)
		).toEqual(refused);
		expect(
			tripwireCallEntry(
				'8',
				{ ...handed, state: 'building' },
				{ file: 'package.json', call: 'undo' },
				'ann',
				AT
			)
		).toEqual(refused);
		expect(tripwireCallEntry('8', null, { file: 'package.json', call: 'undo' }, 'ann', AT)).toEqual(
			refused
		);
	});

	it('names the person by the machine’s user', () => {
		expect(caller({ USER: 'ann' })).toBe('ann');
		expect(caller({ USERNAME: 'bo' })).toBe('bo');
		expect(caller({})).toMatch(/\S/);
	});
});

// src/browser/tripwire.ts, run in a stand-in window over a Tripwire step's two buttons and its line
describe('a press of Keep this change or Undo it in the browser', () => {
	interface Sent {
		readonly url: string;
		readonly method: string;
		readonly headers: Readonly<Record<string, string>>;
		readonly body: string;
	}
	interface Answer {
		readonly ok: boolean;
		readonly status: number;
		readonly json: () => Promise<unknown>;
	}
	const answers = (status: number, body: unknown): Answer => ({
		ok: status < 400,
		status,
		json: () => Promise.resolve(body)
	});
	const STEP = ['keep', 'undo']
		.map(
			(call) =>
				`<button type="button" data-tripwire-call="${call}" data-file="package.json" data-post="/features/8/tripwire">${call}</button>`
		)
		.join('');

	// the page with the step drawn, where each post waits until `answer` or `fail` ends it
	function page() {
		const window = new Window({
			url: 'http://127.0.0.1/',
			settings: { enableJavaScriptEvaluation: true }
		});
		const doc = window.document;
		const draw = () =>
			`<div id="step">${STEP}<p role="status" data-call-said></p></div><button type="button" id="other">Other</button>`;
		doc.body.innerHTML = `<main id="panels">${draw()}</main>`;
		const sent: Sent[] = [];
		let ends: { answer: (a: Answer) => void; fail: (e: Error) => void } | null = null;
		const fetch = (url: string, init: Omit<Sent, 'url'>) => {
			sent.push({ url, method: init.method, headers: init.headers, body: init.body });
			return new Promise<Answer>((answer, fail) => {
				ends = { answer, fail };
			});
		};
		Object.assign(window, { fetch });
		window.eval(browserScript('tripwire').source);
		const find = (selector: string): HTMLElement => {
			const found = doc.querySelector(selector);
			if (found instanceof HTMLElement) return found;
			throw new Error(`no ${selector}`);
		};
		const press = (call: 'keep' | 'undo') => {
			find(`[data-tripwire-call="${call}"]`).click();
		};
		const disabled = () =>
			[...doc.querySelectorAll('[data-tripwire-call]')].map(
				(b) => b.getAttribute('aria-disabled') === 'true'
			);
		const said = () => {
			const line = find('[data-call-said]');
			return { text: line.textContent, ok: line.getAttribute('data-ok') };
		};
		const redraw = () => {
			const panels = find('#panels');
			panels.innerHTML = draw();
			panels.dispatchEvent(new window.Event('head-drawn'));
		};
		return {
			window,
			sent,
			find,
			press,
			disabled,
			said,
			redraw,
			answer: (a: Answer) => ends?.answer(a),
			fail: () => ends?.fail(new Error('offline'))
		};
	}

	it("says what a call did beside its own Feature's step alone, where the page holds several", async () => {
		const p = page();
		const line = (post: string) => `<p role="status" data-call-said="${post}"></p>`;
		p.find('#other').outerHTML = line('/features/8/tripwire') + line('/features/9/tripwire');
		p.press('keep');
		p.answer(answers(200, { ok: true, said: 'Kept.' }));
		const text = (id: string) => p.find(`[data-call-said="/features/${id}/tripwire"]`).textContent;
		await vi.waitFor(() => {
			expect(text('8')).toBe('package.json: Kept.');
		});
		expect(text('9')).toBe('');
		p.window.close();
	});

	it('says why a call was refused beside its own file alone, and keeps what an earlier press on another said', async () => {
		const p = page();
		const post = '/features/8/tripwire';
		const file = (name: string) =>
			`<div id="${name}"><button type="button" data-tripwire-call="keep" data-file="${name}" data-post="${post}">keep</button><p role="status" data-call-said="${post}" data-file="${name}"></p></div>`;
		p.find('#step').outerHTML = file('a') + file('b');
		const said = () => ['a', 'b'].map((name) => p.find(`#${name} > [role="status"]`).textContent);
		const why = (name: string) => `Could not save the call on ${name}: no ${name}`;
		const refuse = async (name: string) => {
			p.find(`#${name} > button`).click();
			p.answer(answers(409, { ok: false, why: `no ${name}` }));
			await vi.waitFor(() => {
				expect(p.disabled()).toEqual([false, false]);
			});
		};
		await refuse('b');
		expect(said()).toEqual(['', why('b')]);
		await refuse('a');
		expect(said()).toEqual([why('a'), why('b')]);
		// a new press on a file takes its own last word away, and no other's
		p.find('#b > button').click();
		expect(said()).toEqual([why('a'), 'Saving…']);
		p.window.close();
	});

	it('posts the file and the call as JSON, holds both buttons while it saves, then says what the call did', async () => {
		const p = page();
		p.find('[data-tripwire-call="keep"]').focus();
		p.press('keep');
		// the pressed button keeps the focus while it is held
		expect(p.window.document.activeElement.getAttribute('data-tripwire-call')).toBe('keep');

		expect(p.sent).toEqual([
			{
				url: '/features/8/tripwire',
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: '{"file":"package.json","call":"keep"}'
			}
		]);
		expect(p.disabled()).toEqual([true, true]);
		expect(p.said()).toEqual({ text: 'Saving…', ok: 'true' });
		// a redraw while it saves keeps the new buttons held, and a second press posts nothing
		p.redraw();
		expect(p.disabled()).toEqual([true, true]);
		p.press('undo');
		expect(p.sent).toHaveLength(1);

		p.answer(answers(200, { ok: true, said: 'Kept.' }));
		await vi.waitFor(() => {
			expect(p.said()).toEqual({ text: 'package.json: Kept.', ok: 'true' });
		});
		await vi.waitFor(() => {
			expect(p.disabled()).toEqual([false, false]);
		});
		// the push that follows draws the step afresh, and the line is put back
		p.redraw();
		expect(p.said()).toEqual({ text: 'package.json: Kept.', ok: 'true' });
		p.window.close();
	});

	it('says why the call was not saved, in the server’s words or by its status, and lets the person press again', async () => {
		const p = page();
		p.press('undo');
		p.answer(answers(409, { ok: false, why: 'open the page again' }));
		await vi.waitFor(() => {
			expect(p.said()).toEqual({
				text: 'Could not save the call on package.json: open the page again',
				ok: 'false'
			});
		});
		await vi.waitFor(() => {
			expect(p.disabled()).toEqual([false, false]);
		});

		p.press('undo');
		expect(p.sent).toHaveLength(2);
		p.answer({ ok: false, status: 502, json: () => Promise.reject(new Error('no JSON')) });
		await vi.waitFor(() => {
			expect(p.said().text).toBe('Could not save the call on package.json: the page answered 502');
		});
		p.window.close();
	});

	it('says the page did not answer when it cannot be reached', async () => {
		const p = page();
		p.press('keep');
		p.fail();
		await vi.waitFor(() => {
			expect(p.said()).toEqual({
				text: 'Could not save the call on package.json: the page did not answer. Is `nightjar ui` still running?',
				ok: 'false'
			});
		});
		await vi.waitFor(() => {
			expect(p.disabled()).toEqual([false, false]);
		});
		p.window.close();
	});

	it('leaves a press on anything else alone', () => {
		const p = page();
		p.find('#other').click();
		expect(p.sent).toEqual([]);
		p.window.close();
	});
});
