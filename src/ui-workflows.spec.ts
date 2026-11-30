import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STAGE_TEXT } from './build-cost.js';
import { STAGES_IN_TIME } from './build-stages.js';
import { startUi, type Ui } from './ui.js';
import { STYLE } from './ui-style.js';

let root: string;
let ui: Ui | null;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'nightjar-ui-workflows-'));
	ui = null;
});
afterEach(async () => {
	await ui?.close();
	rmSync(root, { recursive: true, force: true });
});

// placeholder repo names only: scripts/leak-check.ts rejects a real one
const BASE = {
	tracker: { type: 'github', repo: 'o/app' },
	codeHost: { type: 'github', repo: 'o/app' },
	check: 'npm test',
	allowedCommands: ['npm test']
};

// everything a build may do switched on, and Workflows with Steps at both points and a note
const ALL_ON = {
	...BASE,
	preflight: { enabled: true },
	review: { fixRounds: 2 },
	pullChecks: { enabled: true },
	conflicts: { enabled: true },
	publish: true,
	workflows: {
		design: {
			steps: [
				{ name: 'Polish', prompt: '/polish', point: 'afterAllTickets' },
				{ name: 'Lint', prompt: 'Lint it.', point: 'afterEachTicket', until: 'it is clean' }
			]
		},
		research: { output: 'note', prompt: 'Write a note.' }
	},
	defaultWorkflow: 'design'
};

const write = (config: unknown) => {
	writeFileSync(join(root, 'factory.json'), JSON.stringify(config));
};
const get = async (path: string, method = 'GET') => {
	ui ??= await startUi({ root, port: 0 });
	const got = await fetch(`http://127.0.0.1:${String(ui.port)}${path}`, { method });
	return { status: got.status, text: await got.text() };
};
const page = async () => (await get('/workflows')).text;

// one map's section, by its anchor
const section = (html: string, id: string) => {
	const start = html.indexOf(`<section class="wm" id="${id}">`);
	if (start < 0) return '';
	return html.slice(start, html.indexOf('</section>', start) + '</section>'.length);
};
// what each match's first group says, in the order the page draws it
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => (m[1] ?? '').trim());
// the anchor of each map
const ids = (html: string) => all(html, /<section class="wm" id="([^"]+)">/g);
// the names in a map's boxes
const boxes = (html: string) => all(html, /<tspan class="wm-name"[^>]*>([^<]*)<\/tspan>/g);
// the points written under a map's Steps
const notes = (html: string) => all(html, /<tspan class="wm-note"[^>]*>([^<]*)<\/tspan>/g);
// the stage names on a map's brackets
const brackets = (html: string) => all(html, /<text class="wm-stage"[^>]*>([^<]*)<\/text>/g);

describe('nightjar ui Workflows page', () => {
	it('draws one map per Workflow at its own anchor, marks the defaultWorkflow, and draws no "No Workflow" map', async () => {
		write(ALL_ON);
		const got = await get('/workflows');
		expect(got.status).toBe(200);
		expect(ids(got.text)).toEqual(['design', 'research']);
		const design = section(got.text, 'design');
		expect(design).toContain('<h2>design <span class="wm-default">default</span>');
		expect(design).toContain('a Feature with no <code>**Workflow:**</code> line');
		const research = section(got.text, 'research');
		expect(research).toContain('<h2>research <small>');
		expect(research).not.toContain('wm-default');
		expect(got.text).not.toContain('No Workflow');
		// a Workflow with no Steps says so in its Steps box
		expect(boxes(research)).toContain('No Steps');
	});

	it('draws a "No Workflow" map first when no defaultWorkflow is set', async () => {
		const { defaultWorkflow: _default, ...noDefault } = ALL_ON;
		write(noDefault);
		const html = await page();
		expect(ids(html)).toEqual(['no-workflow', 'design', 'research']);
		const none = section(html, 'no-workflow');
		expect(none).toContain('<h2>No Workflow <small>');
		expect(none).toContain('what a Feature with no <code>**Workflow:**</code> line gets');
		expect(boxes(none)).toContain('No Steps');
		expect(html).not.toContain('class="wm-default"');
		expect(html).not.toContain('class="wm-line"');
	});

	it('with no workflows, draws only the "No Workflow" map and says how to add Steps', async () => {
		write(BASE);
		const html = await page();
		expect(ids(html)).toEqual(['no-workflow']);
		expect(html).toContain(
			'<p class="wm-line">This repo has no Workflows: <code>workflows</code> in <code>factory.json</code> adds Steps to the build loop.</p>'
		);
		// the page-wide line comes before every map
		expect(html.indexOf('class="wm-line"')).toBeLessThan(html.indexOf('<section class="wm"'));
	});

	it('gives every stage of the build loop a box under its Steps bar name, in the order a build reaches them', async () => {
		write(ALL_ON);
		const design = section(await page(), 'design');
		expect(brackets(design)).toEqual(STAGES_IN_TIME.map((s) => STAGE_TEXT[s]));
		expect(brackets(design)).toEqual([
			'Preflight',
			'Tickets',
			'Steps',
			'Feedback',
			'Review',
			'Review rounds',
			'Pull checks'
		]);
		// the Steps at their points, then the Feedback round, before the Review; the fixes of the draft after it opens
		expect(boxes(design)).toEqual([
			'Preflight',
			'Build each Ticket',
			'Lint',
			'Polish',
			'Feedback round',
			'Review',
			'Review rounds',
			'Draft pull request',
			'Conflict fix',
			'Pull-check fix',
			'Publish'
		]);
		expect(notes(design)).toEqual(['after each Ticket', 'after all Tickets']);
	});

	it("holds each map's heading, an empty tag row, its drawing and an empty details list, in that order", async () => {
		write(ALL_ON);
		const html = await page();
		for (const id of ids(html)) {
			const own = section(html, id);
			const parts = [
				'<h2>',
				'<ul class="wm-tags" aria-label="What',
				'<svg class="wm-svg"',
				'<ul class="wm-details" aria-label="The boxes of'
			].map((p) => own.indexOf(p));
			expect(parts.every((at) => at >= 0)).toBe(true);
			expect([...parts].sort((a, b) => a - b)).toEqual(parts);
			expect(own).toMatch(/<ul class="wm-tags"[^>]*><\/ul>/);
			expect(own).toMatch(/<ul class="wm-details"[^>]*><\/ul><\/section>$/);
		}
	});

	it('makes a Workflow name safe for an id, never the same as another map or the page', async () => {
		write({
			...BASE,
			workflows: {
				'Bug fix': { prompt: 'Fix the bug.' },
				'Bug-fix': { prompt: 'Fix it too.' },
				scroll: { prompt: 'Scroll.' },
				'"><b>': { prompt: 'Markup.' }
			}
		});
		const html = await page();
		expect(ids(html)).toEqual(['no-workflow', 'Bug-fix', 'Bug-fix-2', 'scroll-2', 'b']);
		// a name is text, never markup
		expect(html).toContain('<h2>&#34;&#62;&#60;b&#62; <small>');
		expect(html).not.toContain('"><b>');
	});

	it('draws every word on the map as text, in a drawing that narrows to fit a phone', async () => {
		write(ALL_ON);
		const design = section(await page(), 'design');
		const svg = design.slice(design.indexOf('<svg'), design.indexOf('</svg>'));
		expect(svg).not.toMatch(/<(?:image|foreignObject|use)\b/);
		expect(svg).toMatch(/<svg class="wm-svg" role="group" aria-label="Workflow map of design"/);
		const width = Number(/ width="(\d+)"/.exec(svg)?.[1]);
		expect(width).toBeLessThanOrEqual(360);
		expect(svg).toMatch(/viewBox="0 0 \d+ [\d.]+"/);
		expect(STYLE).toContain(
			'.wm-svg { display: block; height: auto; margin-top: 10px; max-width: 100%; }'
		);
		// a long Step name breaks over lines and keeps every word
		write({
			...BASE,
			workflows: {
				long: {
					steps: [
						{
							name: 'Read every screen of the app against the design system and fix it',
							prompt: 'Look.',
							point: 'afterAllTickets'
						}
					]
				}
			},
			defaultWorkflow: 'long'
		});
		const long = boxes(section(await page(), 'long')).join(' ');
		expect(long).toContain('Read every screen of the app against the design system and fix it');
	});

	it('reads factory.json again on every request, so an edit shows on reload', async () => {
		write(BASE);
		expect(ids(await page())).toEqual(['no-workflow']);
		write({ ...BASE, workflows: { design: { prompt: 'Design it.' } }, defaultWorkflow: 'design' });
		expect(ids(await page())).toEqual(['design']);
	});

	it('shows why factory.json does not load in place of the maps, and the bar still renders', async () => {
		writeFileSync(join(root, 'factory.json'), '{ not json');
		const html = await page();
		expect(html).toContain(
			'<p class="wm-fault" role="alert">Nightjar cannot draw the Workflow maps: factory.json does not load.</p>'
		);
		expect(html).toContain('factory.json is not JSON');
		expect(html).not.toContain('<section class="wm"');
		expect(html).toContain('<a class="open" href="/">Back to the Board</a>');
		write({ ...BASE, defaultWorkflow: 'missing' });
		expect(await page()).toContain('defaultWorkflow: names no Workflow of workflows');
	});

	it('is linked from the Board and links back to it, with no event stream', async () => {
		write(BASE);
		const board = (await get('/')).text;
		expect(board).toMatch(
			/<nav class="elsewhere" aria-label="Open elsewhere"><a class="open" href="\/workflows">Workflows<\/a>/
		);
		const html = await page();
		expect(html).toContain('<title>nightjar: Workflows</title>');
		expect(html).toContain(
			'<nav aria-label="Pages"><a class="open" href="/">Back to the Board</a></nav>'
		);
		expect(html).not.toContain('data-events');
		expect(html).not.toContain('EventSource');
		expect((await get('/workflows', 'HEAD')).status).toBe(200);
		expect((await get('/workflows', 'POST')).status).toBe(405);
		expect((await get('/workflows/x')).status).toBe(404);
	});

	it("is drawn in the Board's one stylesheet, with a rule for each class it draws", async () => {
		write(ALL_ON);
		const html = await page();
		expect(html.split('<style>')[1]?.split('</style>')[0]).toBe(STYLE);
		const body = html.split('<body>')[1] ?? '';
		const classes = new Set(
			[...body.matchAll(/class="([^"]+)"/g)].flatMap((m) => (m[1] ?? '').split(' '))
		);
		expect(classes).toContain('wm-box');
		for (const c of classes) expect(STYLE, c).toMatch(new RegExp(`\\.${c}(?![\\w-])`));
	});
});
