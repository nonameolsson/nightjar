import { describe, expect, it } from 'vitest';
import type { FeatureStatus, Move } from './feature-status.js';
import { html } from './html.js';
import { statusHtml, type StatusParts } from './ui-logbook-status.js';

// what the status says is feature-status.spec.ts's; this is how the box draws it
const waiting: FeatureStatus = {
	mark: 'handed',
	headline: 'Waiting on you',
	why: 'The branch changes `package.json`, <which> no Ticket named.',
	move: { kind: 'settle', words: 'Keep or undo `package.json`', below: 'Settle it below.' },
	after: 'Then give the Go.',
	toSettle: 1,
	answers: 1,
	settled: 'Everything here is settled.'
};
const box = (over: Partial<FeatureStatus> = {}, parts: StatusParts = {}) =>
	statusHtml({ ...waiting, ...over }, parts);
const GO = html`<button type="button" data-saction="giveGo">Give the Go</button>`;
const buttons = (move: Move | null, parts: StatusParts = {}) =>
	[...box({ move, toSettle: 0 }, parts).matchAll(/<(button|a) [^>]*>.*?<\/\1>/g)].map((m) => m[0]);

describe('the status box', () => {
	it('draws the headline behind its mark, the sentence, one button and what comes after it, escaped', () => {
		const drawn = box();
		expect(drawn).toMatch(
			/^<section class="lb-standing lb-is-handed" aria-labelledby="lb-status" data-settled="Everything here is settled\."><h2 class="lb-head" id="lb-status" aria-live="polite"><svg class="wf-mark"[^]*?<\/svg>Waiting on you<\/h2>/
		);
		expect(drawn).toContain(
			'<p class="lb-why">The branch changes <code>package.json</code>, &#60;which&#62; no Ticket named.</p>'
		);
		expect(drawn).toContain(
			'<div class="lb-do"><button type="button" class="act go" data-alone data-opens-tab="settle">Keep or undo <code>package.json</code></button><p class="lb-then"><span class="lb-below">Settle it below. </span>Then give the Go.</p></div>'
		);
	});

	it('draws the Go as the Fleet’s own button, outlined where a fix comes first, and as a link where the page cannot write', () => {
		expect(buttons({ kind: 'giveGo', alone: true }, { go: GO })).toEqual([String(GO)]);
		expect(box({ move: { kind: 'giveGo', alone: true } }, { go: GO })).not.toContain('lb-after');
		expect(box({ move: { kind: 'giveGo', alone: false } }, { go: GO })).toContain(
			`<span class="lb-after">${GO}</span>`
		);
		const tracker = { url: 'https://example.test/issues/9', name: 'GitHub' };
		const [link = ''] = buttons({ kind: 'giveGo', alone: true }, { tracker });
		expect(link).toContain('href="https://example.test/issues/9"');
		expect(link).toContain('>Give the Go on GitHub<span class="sr"> (opens in a new tab)</span>');
	});

	it('links the pull request, and the question on the Tracker by its id', () => {
		const pull = { kind: 'pull', words: 'Review pull request #9', url: 'https://example.test/9' };
		expect(buttons({ ...pull, kind: 'pull' })[0]).toContain('href="https://example.test/9"');
		const asks = { id: '12', url: 'https://example.test/issues/12', name: 'GitHub' };
		expect(buttons({ kind: 'answer' }, { asks })[0]).toContain('aria-label="Answer #12 on GitHub"');
		expect(buttons({ kind: 'tracker' }, { asks })[0]).toContain('>Open on GitHub<');
		// nothing to press where the page has nowhere to send, and never an address that is no web page
		expect(buttons({ kind: 'answer' })).toEqual([]);
		expect(buttons({ ...pull, kind: 'pull', url: 'javascript:alert(1)' })).toEqual([]);
		expect(buttons(null)).toEqual([]);
	});

	it('links a merge conflict to where it is resolved, and folds what it is given under the move', () => {
		const url = 'https://github.com/o/app/pull/9';
		const [link = ''] = buttons({ kind: 'conflict', url });
		expect(link).toContain(`href="${url}/conflicts"`);
		expect(link).toContain('>Resolve on GitHub<');
		expect(buttons({ kind: 'conflict', url: 'javascript:alert(1)' })).toEqual([]);
		const drawn = box({}, { folds: html`<div class="lb-folds"></div>` });
		expect(drawn).toMatch(/<\/p><\/div><div class="lb-folds"><\/div><\/section>$/);
		// only a move that opens To settle points below while that tab is open
		expect(box({ move: { kind: 'conflict', url } })).not.toContain('lb-below');
	});

	it('draws the Go outlined after what comes first, and the branch to copy', () => {
		const tracker = { url: 'https://example.test/issues/9', name: 'GitHub' };
		const [first, second] = [
			...box({ move: { kind: 'failed' }, thenGo: true, toSettle: 0 }, { tracker }).matchAll(
				/<a [^>]*>/g
			)
		].map((m) => m[0]);
		expect(first).toBe('<a class="act go" data-alone href="#red-check">');
		expect(second).toContain('class="act ext"');
		expect(second).not.toContain('data-alone');
		expect(box({ workOn: 'factory/9' }, { work: html`It is on <code>factory/9</code>` })).toContain(
			'<p class="lb-then">It is on <code>factory/9</code></p></div>'
		);
	});

	it('draws Take it back between the move and what comes after it, only while the Go can come off', () => {
		const back = html`<button type="button" data-saction="takeBack">Take it back</button>`;
		expect(box({ move: null, toSettle: 0 }, { takeBack: back })).toContain(
			`<div class="lb-do">${back}<p class="lb-then">Then give the Go.</p>`
		);
		expect(box({ move: null, toSettle: 0 })).not.toContain('takeBack');
	});

	it('says how to start Nightjar where that is the move', () => {
		expect(box({ move: { kind: 'start' } }, { start: html`Run <code>it</code>` })).toContain(
			'<div class="lb-do"><p class="lb-why">Run <code>it</code></p>'
		);
	});

	it('leads a sentence on the open pull request with the fact’s chip', () => {
		expect(box({ fact: 'conflict', why: 'It conflicts with its base branch.' })).toMatch(
			/<p class="lb-why"><span class="pf cf">.*?conflict<\/span> It conflicts with its base branch\.<\/p>/
		);
	});

	it('leads a build in flight with its Tickets’ ring, and says the step it is on', () => {
		const drawn = box(
			{ mark: 'live', headline: 'Building now', why: 'Nightjar is working on it.', move: null },
			{ ring: html`<svg class="ring"></svg>`, doing: html`Ticket #1, build` }
		);
		expect(drawn).toContain('<svg class="ring"></svg>Building now</h2>');
		// the step is the sentence: the headline has said that it builds
		expect(drawn).toContain('<p class="lb-why"><span>Ticket #1, build</span></p>');
	});

	it('says when it merged, on Paper with no wash', () => {
		const drawn = box(
			{ mark: 'done', headline: 'Merged', why: 'Its pull request merged.', move: null },
			{ mergedAt: html`<time>Oct 30</time>` }
		);
		expect(drawn).toContain('class="lb-standing lb-is-done lb-merged"');
		expect(drawn).toContain('<p class="lb-why">Its pull request merged <time>Oct 30</time>.</p>');
	});

	it('shows what a press of the Go did once To settle, which else shows it, is gone', () => {
		const result = html`<p data-sresult hidden></p>`;
		expect(box({}, { result })).not.toContain('data-sresult');
		expect(box({ toSettle: 0, move: null }, { result })).toContain('data-sresult');
	});
});
