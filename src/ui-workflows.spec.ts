import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ownLogin } from './fakes/login.js';
import { LIMITS } from './build.js';
import { STAGE_TEXT } from './build-cost.js';
import { neverRun, STAGES_IN_TIME } from './build-stages.js';
import {
	DEFAULT_CONFLICTS,
	DEFAULT_PREFLIGHT,
	DEFAULT_PULL_CHECKS,
	DEFAULT_REVIEW_FIX_ROUNDS,
	DEFAULT_ROUNDS,
	loadConfig
} from './config.js';
import { AUTOMATIC_ROUNDS } from './feedback-round.js';
import { startUi, type Ui } from './ui.js';
import { STYLE } from './ui-style.js';
import { templateMain, workflowMain, workflowsMain } from './ui-workflows.js';
import { escape } from './html.js';
import { shippedTemplates } from './workflow-templates.js';

// the machine's own Claude login and its Pause never reach a page
ownLogin();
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

// one Workflow's own page, by its map's anchor: what its <main> holds
const mapOf = async (id: string) => {
	const got = await get(`/workflows/${encodeURIComponent(id)}`);
	if (got.status !== 200) throw new Error(`no map ${id}: ${String(got.status)}`);
	const start = got.text.indexOf('<main');
	return got.text.slice(start, got.text.indexOf('</main>', start));
};
// what each match's first group says, in the order the page draws it
const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => (m[1] ?? '').trim());
// the anchor of each line of the ledger, which is its map's
const ids = (html: string) => all(html, /<li class="wf-row" id="([^"]+)">/g);
// the names in a map's boxes
// the names of a map's boxes, each whole in its box's <title>, as a name runs over two lines in the box
const boxes = (html: string) =>
	all(html, /<a href="#[^"]+" data-box="[^"]+" aria-controls="[^"]+"><title>([^<]*)<\/title>/g).map(
		(t) => t.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
	);
// the points written under a map's Steps
const notes = (html: string) => all(html, /<tspan class="wm-note"[^>]*>([^<]*)<\/tspan>/g);
// the stage names on a map's brackets
const brackets = (html: string) => all(html, /<text class="wm-stage"[^>]*>([^<]*)<\/text>/g);

describe('nightjar ui Workflows page', () => {
	it('lists one line per Workflow, each opening its own page, marks the defaultWorkflow, and lists no "No Workflow"', async () => {
		write(ALL_ON);
		const got = await get('/workflows');
		expect(got.status).toBe(200);
		expect(ids(got.text)).toEqual(['design', 'research']);
		expect(got.text).toContain(
			'<h2><a href="/workflows/design">design</a> <span class="wm-default">default</span></h2>'
		);
		expect(got.text).toContain('<h2><a href="/workflows/research">research</a></h2>');
		// the ledger draws no map: each is on its Workflow's own page
		expect(got.text).not.toContain('<svg');
		const design = await mapOf('design');
		expect(design).toContain('<h1>design</h1> <span class="wm-default">default</span>');
		expect(design).toContain('a Feature with no <code>**Workflow:**</code> line');
		const research = await mapOf('research');
		expect(research).toContain('<h1>research</h1> <span>');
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
		const none = await mapOf('no-workflow');
		expect(none).toContain('<h1>No Workflow</h1> <span>');
		expect(none).toContain('what a Feature with no <code>**Workflow:**</code> line gets');
		expect(boxes(none)).toContain('No Steps');
		expect(html).not.toContain('class="wm-default"');
		expect(html).not.toContain('This repo has no Workflows');
	});

	it('opens with the deny-rules line, before the ledger, and says no more', async () => {
		write(ALL_ON);
		const html = await page();
		const deny = html.indexOf("Every Workflow keeps the sandbox's deny rules.");
		const first = html.indexOf('<ol class="wf-ledger"');
		expect(deny).toBeGreaterThan(-1);
		expect(deny).toBeLessThan(first);
		expect(html).not.toContain('checks each Step');
	});

	it('says what each Workflow adds to the sandbox and its output, on its ledger line and its own page', async () => {
		write({
			...BASE,
			ports: { count: 1, env: ['PORT'] },
			workflows: {
				web: {
					prompt: 'Build the page.',
					serve: 'npm run dev',
					localNetwork: true,
					allowedCommands: ['npx playwright test']
				},
				plain: { prompt: 'Do it.' },
				research: { output: 'note', prompt: 'Write a note.' }
			}
		});
		const html = await page();
		const fields = (part: string): Record<string, string> =>
			Object.fromEntries(
				[...part.matchAll(/<dt>([^<]*)<\/dt><dd>(.*?)<\/dd>/g)].map((m) => [m[1] ?? '', m[2] ?? ''])
			);
		const row = (id: string) => {
			const start = html.indexOf(`<li class="wf-row" id="${id}">`);
			return fields(html.slice(start, html.indexOf('</li>', html.indexOf('</dl>', start))));
		};
		const nothing = '<span class="wf-none">nothing</span>';
		const web = 'serves on a port, local network, npx playwright test';
		expect(row('web')).toMatchObject({ Output: 'Draft pull request', 'Adds to the sandbox': web });
		expect(row('plain')).toMatchObject({ 'Adds to the sandbox': nothing });
		expect(row('research')).toMatchObject({ Output: 'Note under docs/research/' });
		expect(row('no-workflow')).toMatchObject({
			Output: 'Draft pull request',
			'Adds to the sandbox': nothing
		});
		// the Workflow's own page says the same, with its prompt
		const own = await mapOf('web');
		const sum = own.indexOf('<dl class="wf-sum">');
		const part = own.slice(sum, own.indexOf('</dl>', sum));
		expect(fields(part)).toEqual({
			Steps: '<span class="wf-none">No Steps</span>',
			'Prompt for each Ticket': '<span class="wf-prompt">Build the page.</span>',
			'Runs on': '<span class="wf-none">the repo\'s model and effort</span>',
			Output: 'Draft pull request',
			'Adds to the sandbox': web
		});
	});

	it('with no workflows, draws only the "No Workflow" map and says how to add Steps', async () => {
		write(BASE);
		const html = await page();
		expect(ids(html)).toEqual(['no-workflow']);
		expect(html).toContain(
			'<p class="wm-line">This repo has no Workflows: <code>workflows</code> in <code>factory.json</code> adds Steps to the build loop.</p>'
		);
		// the page-wide line comes before every map
		const line = html.indexOf('This repo has no Workflows');
		expect(line).toBeLessThan(html.indexOf('<ol class="wf-ledger"'));
	});

	it('gives every stage of the build loop a box under its Steps bar name, in the order a build reaches them', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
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

	it("holds a Workflow's page in order: its heading, the other Workflows, the build loop with its map, table and box details, then what it adds and where a person comes in", async () => {
		write(ALL_ON);
		const html = await page();
		for (const id of ids(html)) {
			const own = await mapOf(id);
			const parts = [
				'<h1>',
				'<nav class="wf-nav" aria-label="Workflows">',
				'<h2 id="loop">The build loop</h2>',
				'<button type="button" data-show="table" aria-pressed="false">Table</button>',
				'<svg class="wm-svg"',
				'<div class="scroll wf-table wf-stack"><table>',
				'<div class="wf-boxes"><p class="sr" aria-live="polite" data-said></p><section class="wf-box"',
				'<div class="wf-side">',
				'<h2 id="own">What it adds to the loop</h2>',
				'<h2 id="people">Where a person comes in</h2>'
			].map((p) => own.indexOf(p));
			expect(
				parts.every((at) => at >= 0),
				id
			).toBe(true);
			expect([...parts].sort((a, b) => a - b)).toEqual(parts);
			// the open Workflow is marked as the page among the others
			expect(own).toContain(`<a href="/workflows/${id}" aria-current="page">`);
			expect(own.match(/aria-current="page"/g) ?? []).toHaveLength(1);
			// the loop opens on the map, and the switch says which is shown
			expect(own).toContain(
				'<section class="wf-card wf-loop" aria-labelledby="loop" data-view="map"'
			);
			expect(own).toContain(
				'<button type="button" data-show="map" aria-pressed="true">Map</button>'
			);
			expect(STYLE).toContain(
				'.wf-loop[data-view="map"] .wf-table, .wf-loop[data-view="table"] .wf-map { display: none; }'
			);
		}
		// with one Workflow there is no other to go to
		write(BASE);
		expect(await mapOf('no-workflow')).not.toContain('wf-nav');
	});

	it('makes a Workflow name safe for an id, never the same as another map or the page', async () => {
		write({
			...BASE,
			workflows: {
				'Bug fix': { prompt: 'Fix the bug.' },
				'Bug-fix': { prompt: 'Fix it too.' },
				scroll: { prompt: 'Scroll.' },
				'"><b>': { prompt: 'Markup.' },
				'..': { prompt: 'Dots.' },
				café: { prompt: 'Accents.' }
			}
		});
		const html = await page();
		expect(ids(html)).toEqual([
			'no-workflow',
			'Bug-fix',
			'Bug-fix-2',
			'scroll-2',
			'b',
			'workflow',
			'café'
		]);
		// a name is text, never markup
		expect(html).toContain('<h2><a href="/workflows/b">&#34;&#62;&#60;b&#62;</a></h2>');
		expect(html).not.toContain('"><b>');
		expect(await mapOf('b')).toContain('<h1>&#34;&#62;&#60;b&#62;</h1>');
		// a name of dots alone is no path of its own; a letter outside ASCII is encoded in the link
		expect(html).toContain('<a href="/workflows/workflow">..</a>');
		expect(html).toContain('<a href="/workflows/caf%C3%A9">café</a>');
		expect(await mapOf('café')).toContain('<h1>café</h1>');
		// an anchor no Workflow has, or a path under one, is not found
		expect((await get('/workflows/nope')).status).toBe(404);
		expect((await get('/workflows/nope')).text).toContain('See every Workflow');
		expect((await get('/workflows/b/c')).status).toBe(404);
		expect((await get('/workflows/%E0%A4%A')).status).toBe(404);
	});

	it('draws every word on the map as text, left to right at its own size in a region that scrolls sideways', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		const svg = design.slice(design.indexOf('<svg'), design.indexOf('</svg>'));
		expect(svg).not.toMatch(/<(?:image|foreignObject|use)\b/);
		expect(svg).toMatch(/<svg class="wm-svg" role="group" aria-label="Workflow map of design"/);
		const width = Number(/ width="([\d.]+)"/.exec(svg)?.[1]);
		expect(svg).toContain(`viewBox="0 0 ${String(width)} `);
		// the boxes run left to right: each one's edge further right than the one before
		const xs = all(svg, /<rect class="wm-box" x="([\d.]+)"/g).map(Number);
		expect(xs).toHaveLength(boxes(design).length);
		expect([...xs].sort((a, b) => a - b)).toEqual(xs);
		// the page never scrolls sideways: the map's own region does, and a keyboard reaches it
		expect(design).toContain(
			'<div class="wf-map" tabindex="0" role="region" aria-label="The map, scrolls sideways"><svg'
		);
		expect(STYLE).toMatch(/\.wf-map \{[^}]*overflow-x: auto;/);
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
		const long = await mapOf('long');
		const name = 'Read every screen of the app against the design system and fix it';
		// the box shows two lines of it, and holds it whole as its title and in its detail
		expect(boxes(long)).toContain(name);
		const shown = all(groupOf(long, name), /<tspan class="wm-name"[^>]*>([^<]*)<\/tspan>/g);
		expect(shown).toHaveLength(2);
		expect(shown[1]).toMatch(/…$/);
		expect(panelOf(long, name)).toContain(`<h3>${name}</h3>`);
	});

	it('reads factory.json again on every request, so an edit shows on reload', async () => {
		write(BASE);
		expect(ids(await page())).toEqual(['no-workflow']);
		write({ ...BASE, workflows: { design: { prompt: 'Design it.' } }, defaultWorkflow: 'design' });
		expect(ids(await page())).toEqual(['design']);
	});

	it('shows why factory.json does not load in place of the maps, and the sidebar still renders', async () => {
		writeFileSync(join(root, 'factory.json'), '{ not json');
		const html = await page();
		expect(html).toContain(
			'<p class="wm-fault" role="alert">Nightjar cannot draw the Workflow maps: factory.json does not load.</p>'
		);
		expect(html).toContain('factory.json is not JSON');
		expect(html).not.toContain('<section class="wm"');
		expect(html).toContain('<a href="/#board" data-view="board">Board</a>');
		write({ ...BASE, defaultWorkflow: 'missing' });
		expect(await page()).toContain('defaultWorkflow: names no Workflow of workflows');
	});

	it('is linked from the page’s sidebar, which it keeps with Workflows marked, with no event stream', async () => {
		write(BASE);
		const board = (await get('/')).text;
		expect(board).toContain('<li><a href="/workflows">Workflows</a></li>');
		const html = await page();
		expect(html).toContain('<title>nightjar: Workflows</title>');
		expect(html).toContain('<li><a href="/workflows" aria-current="page">Workflows</a></li>');
		expect(html).toContain('<a href="/#board" data-view="board">Board</a>');
		expect(html).not.toContain('data-events');
		expect(html).not.toContain('EventSource');
		expect((await get('/workflows', 'HEAD')).status).toBe(200);
		expect((await get('/workflows', 'POST')).status).toBe(405);
		expect((await get('/workflows/x')).status).toBe(404);
	});

	// what a box shows: its group, then the words of who does it, the states, and the mark's class
	const groupOf = (html: string, name: string) => {
		// a box's group runs to its link's end, past a fact's mark, which is an svg and a group of its own
		const svg = html.slice(html.indexOf('<svg class="wm-svg"'));
		const found = [...svg.matchAll(/<g class="wm-by-[^>]*>.*?<\/a><\/g>/g)]
			.map((m) => m[0])
			.find((g) => g.includes(`<title>${name}</title>`));
		if (found === undefined) throw new Error(`no box ${name}`);
		return found;
	};
	// a box's detail panel, by the box's name
	const panelOf = (html: string, name: string) => {
		const start = html.indexOf(`<section class="wf-box" id="`);
		const found = [...html.slice(start).matchAll(/<section class="wf-box"[^>]*>.*?<\/section>/g)]
			.map((m) => m[0])
			.find((p) => p.includes(` aria-label="${name}"`));
		if (found === undefined) throw new Error(`no panel ${name}`);
		return found;
	};
	// the round caps a box's detail lists: each one's label and its words
	const capsOf = (html: string, name: string) =>
		[
			...panelOf(html, name).matchAll(
				/<span class="wm-cap-label">([^<]*)<\/span> <span class="wm-cap">([^<]*)<\/span>/g
			)
		].map((m) => ({ label: m[1] ?? '', text: m[2] ?? '' }));
	// how many dashed return lines a map draws, and how many of them are drawn as off
	const returnLines = (html: string) => ({
		all: (html.match(/<path class="wm-return(?: wm-return-off)?"/g) ?? []).length,
		off: (html.match(/<path class="wm-return wm-return-off"/g) ?? []).length,
		heads: (html.match(/<path class="wm-(?:return-head|head-off)"/g) ?? []).length
	});
	const boxOf = (html: string, name: string) => {
		const found = groupOf(html, name);
		return {
			off: /^<g class="[^"]*\bwm-off\b/.test(found),
			who: all(found, /<tspan class="wm-who"[^>]*>([^<]*)<\/tspan>/g),
			states: all(found, /<tspan class="wm-state"[^>]*>([^<]*)<\/tspan>/g),
			mark: all(found, /<(?:circle|rect|path) class="(wm-(?:agent|nightjar|person))"/g)
		};
	};
	const ON = [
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
	];
	const WATCH = ['Conflict fix', 'Pull-check fix', 'Publish'];

	it('shows who does each box as a mark and words: the Coding agent, or Nightjar with no agent', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		for (const name of ON) {
			const shown = boxOf(design, name);
			const nightjar = name === 'Draft pull request' || name === 'Publish';
			expect(shown.who, name).toEqual([nightjar ? 'Nightjar' : 'Coding agent']);
			// the detail says it in full
			expect(panelOf(design, name), name).toContain(
				nightjar ? 'Nightjar, no agent' : 'Coding agent'
			);
			expect(shown.mark, name).toEqual([nightjar ? 'wm-nightjar' : 'wm-agent']);
		}
		// no box is told by its hue: the two marks are different shapes
		expect(design).toMatch(/<circle class="wm-agent"/);
		expect(design).toMatch(/<rect class="wm-nightjar"/);
	});

	it('marks each box that answers a fact of the draft with that fact’s mark, as every view draws it, and says so in its detail and its row', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		const answers = { 'Conflict fix': 'conflict', 'Pull-check fix': 'red' };
		for (const [name, fact] of Object.entries(answers)) {
			// on the map, the mark before the box's name, which moves over to make room
			expect(groupOf(design, name), name).toMatch(
				new RegExp(
					`<g class="wm-fact wm-fact-${fact}" transform="translate\\([^)]*\\)"><(?:rect|circle) class="fm-`
				)
			);
			expect(panelOf(design, name), name).toMatch(/<p class="wf-answers">Answers <span class="pf /);
			// in the table, the mark before the box's link
			expect(design).toMatch(
				new RegExp(
					`<td data-label="Box"><span class="wm-fact wm-fact-${fact}"><svg class="fm"[^]*?<\\/svg><\\/span> <a [^>]*>${name}<\\/a>`
				)
			);
		}
		// a box that answers none wears none; nor does the Feedback round, though it answers changes requested, as a person's amber diamond stays the one amber mark on the map
		for (const name of ['Review', 'Feedback round'])
			expect(groupOf(design, name), name).not.toContain('wm-fact');
		expect(panelOf(design, 'Review')).not.toContain('wf-answers');
		// the mark wears its fact's hue, and Muted on a box that is off
		expect(STYLE).toContain('.wm-fact-conflict, .wm-fact-red { color: var(--fault); }');
		expect(STYLE).toContain('.wm-off .wm-fact, .wf-row-off .wm-fact { color: var(--muted); }');
	});

	it('washes each box in the hue of who runs it, a Step of the Workflow stronger, and a box that is off in none', async () => {
		write(ALL_ON);
		await page();
		const design = await mapOf('design');
		// who runs a box sets its hue, and its mark's shape says the same without the hue
		expect(design).toMatch(/<g class="wm-by-agent"><a [^>]*><title>Review<\/title>/);
		expect(design).toMatch(/<g class="wm-by-agent wm-own"><a [^>]*><title>Lint<\/title>/);
		expect(STYLE).toContain('.wm-by-agent { --h: var(--blue); }');
		expect(STYLE).toContain('.wm-by-nightjar { --h: var(--purple); }');
		expect(STYLE).toContain('.wm-by-person { --h: var(--ask); }');
		expect(STYLE).toMatch(
			/\.wm-svg g\.wm-own > a > \.wm-box \{ fill: color-mix\(in oklab, var\(--h\) var\(--wash-strong\)/
		);
		expect(STYLE).toMatch(
			/\.wm-svg g\.wm-off > a > \.wm-box \{ fill: var\(--bg\); stroke: var\(--pending\); \}/
		);
		// the amber of a person's mark stays the one amber mark on the map
		const amber = STYLE.split('\n').filter((l) => l.startsWith('.wm') && l.includes('var(--ask)'));
		expect(amber.map((l) => l.split(' {')[0])).toEqual(['.wm-person', '.wm-by-person']);
	});

	it('shows a stage the repo does not run as off, and a Workflow with no Steps as a box that turns nothing off', async () => {
		// everything on: no box of a Workflow with Steps is off
		write(ALL_ON);
		await page();
		const design = await mapOf('design');
		for (const name of ON) expect(boxOf(design, name).off, name).toBe(false);
		expect(design).not.toContain('off in factory.json');
		// a Workflow with no Steps turns nothing off: its box only says the build goes straight on, and names no one
		const research = await mapOf('research');
		const noSteps = boxOf(research, 'No Steps');
		expect(noSteps.off).toBe(false);
		expect(noSteps.states).toEqual([]);
		expect(panelOf(research, 'No Steps')).not.toContain('wf-box-who');
		expect(boxOf(research, 'Review').off).toBe(false);
		// a repo that turns nothing on: the Preflight, the fixes of the draft and Publish are off
		write({ ...BASE, workflows: { design: { prompt: 'Design it.' } }, defaultWorkflow: 'design' });
		const bare = await mapOf('design');
		const off = ['Preflight', 'Conflict fix', 'Pull-check fix', 'Publish'];
		for (const name of off) {
			expect(boxOf(bare, name).off, name).toBe(true);
			expect(boxOf(bare, name).states, name).toContain('off in factory.json');
		}
		for (const name of ['Build each Ticket', 'Feedback round', 'Review', 'Review rounds']) {
			expect(boxOf(bare, name).off, name).toBe(false);
		}
		expect(boxOf(bare, 'Draft pull request').off).toBe(false);
		// the "No Workflow" map has no Steps either, and turns nothing off for it
		write(BASE);
		expect(boxOf(await mapOf('no-workflow'), 'No Steps').off).toBe(false);
	});

	it('shows each of the Review, its rounds, the Pull-check fix, the Conflict fix and Publish off by its own setting', async () => {
		const steps = [{ name: 'Lint', prompt: 'Lint it.', point: 'afterAllTickets' }];
		const flow = { workflows: { design: { steps } }, defaultWorkflow: 'design' };
		const shown = ['Review', 'Review rounds', 'Pull-check fix', 'Conflict fix', 'Publish', 'Lint'];
		const offOf = async (extra: object) => {
			write({ ...BASE, ...flow, ...extra });
			const html = await mapOf('design');
			return shown.filter((name) => boxOf(html, name).off);
		};
		expect(await offOf({})).toEqual(['Pull-check fix', 'Conflict fix', 'Publish']);
		expect(await offOf({ review: { enabled: false } })).toEqual([
			'Review',
			'Review rounds',
			'Pull-check fix',
			'Conflict fix',
			'Publish'
		]);
		expect(await offOf({ review: { fixRounds: 0 } })).toEqual([
			'Review rounds',
			'Pull-check fix',
			'Conflict fix',
			'Publish'
		]);
		expect(await offOf({ pullChecks: { enabled: true } })).toEqual(['Conflict fix', 'Publish']);
		expect(await offOf({ conflicts: { enabled: true } })).toEqual(['Pull-check fix', 'Publish']);
		expect(await offOf({ publish: true })).toEqual(['Pull-check fix', 'Conflict fix']);
		// a switch set to false is off, as one left out is
		expect(await offOf({ pullChecks: { enabled: false }, publish: false })).toEqual([
			'Pull-check fix',
			'Conflict fix',
			'Publish'
		]);
	});

	it('reads what never runs from the same function as the Steps bar', async () => {
		const variants = [
			{},
			{ review: { enabled: false } },
			{ review: { fixRounds: 0 } },
			{ pullChecks: { enabled: true } },
			{ workflows: { design: { steps: [], prompt: 'Design.' }, bug: { prompt: 'Fix.' } } },
			{
				workflows: {
					design: { steps: [{ name: 'Lint', prompt: 'Lint.', point: 'afterAllTickets' }] },
					bug: { prompt: 'Fix.' }
				}
			}
		];
		const byStage = [
			['No Steps', 'steps'],
			['Review', 'review'],
			['Review rounds', 'reviewRounds'],
			['Pull-check fix', 'pullChecks']
		] as const;
		for (const extra of variants) {
			write({ ...BASE, ...extra });
			const config = loadConfig(root);
			const html = await page();
			for (const id of ids(html)) {
				const workflow = id === 'no-workflow' ? null : id;
				const never = neverRun(config, workflow);
				const map = await mapOf(id);
				for (const [name, stage] of byStage) {
					// a Workflow with Steps draws a box per Step, not "No Steps"
					if (name === 'No Steps' && !never.has(stage)) continue;
					const said = `${JSON.stringify(extra)} ${id} ${name}`;
					// "No Steps" is where the Steps would be, never a stage turned off
					expect(boxOf(map, name).off, said).toBe(name !== 'No Steps' && never.has(stage));
				}
			}
		}
	});

	it('marks the Conflict fix, the Pull-check fix and Publish "under --watch only", on or off, and no other box', async () => {
		const nothingOn = { ...ALL_ON, conflicts: undefined, pullChecks: undefined, publish: false };
		for (const config of [ALL_ON, nothingOn]) {
			write(config);
			const design = await mapOf('design');
			// a box that is off says only that on the map
			for (const name of ON) {
				const box = boxOf(design, name);
				expect(box.states.includes('under --watch only'), name).toBe(
					WATCH.includes(name) && !box.off
				);
			}
		}
		// off and under --watch: the box says only that it is off, and its panel says both
		write({ ...BASE, workflows: { design: { prompt: 'x' } }, defaultWorkflow: 'design' });
		const bare = await mapOf('design');
		expect(boxOf(bare, 'Publish').states).toEqual(['off in factory.json']);
		expect(panelOf(bare, 'Publish')).toContain('<span class="wf-pill">under --watch only</span>');
	});

	// everything on, every cap left out, and a Step with an until and one without
	const CAPS_LEFT_OUT = {
		...BASE,
		preflight: { enabled: true },
		pullChecks: { enabled: true },
		conflicts: { enabled: true },
		publish: true,
		workflows: {
			design: {
				steps: [
					{ name: 'Lint', prompt: 'Lint it.', point: 'afterEachTicket', until: 'it is clean' },
					{ name: 'Polish', prompt: '/polish', point: 'afterAllTickets' }
				]
			}
		},
		defaultWorkflow: 'design'
	};
	const CHECK = { label: 'Fix rounds on a red check', text: 'up to 3, within the budget' };
	const roundsOf = (label: string, rounds: number, text = `up to ${String(rounds)}`) => ({
		label,
		text
	});
	const FEEDBACK = (rounds: number) =>
		roundsOf(
			'Automatic rounds',
			rounds,
			`up to ${String(rounds)} per pull request, then only a Go starts another`
		);

	it('draws each cap at its default when factory.json leaves it out, and the check’s fix rounds on each Session that runs the check', async () => {
		write(CAPS_LEFT_OUT);
		const design = await mapOf('design');
		// the build loop's own numbers, and the words a person reads
		expect(LIMITS.fixRounds).toBe(3);
		expect(CHECK.text).toBe(`up to ${String(LIMITS.fixRounds)}, within the budget`);
		const expected: Record<string, { label: string; text: string }[]> = {
			Preflight: [{ label: 'Rounds of the Preflight', text: 'again on each Go until buildable' }],
			'Build each Ticket': [CHECK],
			Lint: [roundsOf('Rounds of this Step', DEFAULT_ROUNDS), CHECK],
			Polish: [CHECK],
			'Feedback round': [FEEDBACK(AUTOMATIC_ROUNDS), CHECK],
			Review: [],
			'Review rounds': [roundsOf('Back to the Review', DEFAULT_REVIEW_FIX_ROUNDS), CHECK],
			'Draft pull request': [],
			'Conflict fix': [roundsOf('Fixes per pull request', DEFAULT_CONFLICTS.fixRounds), CHECK],
			'Pull-check fix': [roundsOf('Fixes per pull request', DEFAULT_PULL_CHECKS.fixRounds), CHECK],
			Publish: []
		};
		for (const [name, caps] of Object.entries(expected)) {
			expect(capsOf(design, name), name).toEqual(caps);
		}
		// the defaults, in words
		expect(capsOf(design, 'Lint')[0]?.text).toBe('up to 3');
		expect(capsOf(design, 'Review rounds')[0]?.text).toBe('up to 3');
		expect(capsOf(design, 'Feedback round')[0]?.text).toBe(
			'up to 5 per pull request, then only a Go starts another'
		);
		// one dashed return line for each box's own round, none of them off; the check's fix rounds, which every box that runs the check has, the legend says once
		const lines = returnLines(design);
		expect(lines).toEqual({ all: 6, off: 0, heads: 6 });
		expect(
			Object.values(expected)
				.flat()
				.filter((c) => c !== CHECK)
		).toHaveLength(lines.all);
		expect(design).toContain(
			`a red check gets up to ${String(LIMITS.fixRounds)} fix rounds, within the box’s budget.`
		);
		// each line says its round over it
		const loops = all(design, /<text class="wm-loop"[^>]*>([^<]*)<\/text>/g);
		expect(loops).toEqual([
			'again on each Go',
			`up to ${String(DEFAULT_ROUNDS)} rounds`,
			`up to ${String(AUTOMATIC_ROUNDS)} per pull request`,
			`up to ${String(DEFAULT_REVIEW_FIX_ROUNDS)} rounds`,
			`up to ${String(DEFAULT_CONFLICTS.fixRounds)} fixes`,
			`up to ${String(DEFAULT_PULL_CHECKS.fixRounds)} fixes`
		]);
	});

	it('draws the numbers factory.json sets: the Step’s maxRounds, the Review rounds, the Pull-check fix, the Conflict fix, the Feedback rounds and the check’s fix rounds', async () => {
		write({
			...CAPS_LEFT_OUT,
			limits: { fixRounds: 5, feedbackRounds: 2 },
			review: { fixRounds: 4 },
			pullChecks: { enabled: true, fixRounds: 6 },
			conflicts: { enabled: true, fixRounds: 7 },
			workflows: {
				design: {
					steps: [
						{
							name: 'Lint',
							prompt: 'Lint it.',
							point: 'afterEachTicket',
							until: 'it is clean',
							maxRounds: 9
						},
						{ name: 'Polish', prompt: '/polish', point: 'afterAllTickets' }
					]
				}
			}
		});
		const design = await mapOf('design');
		const CHECK = { label: 'Fix rounds on a red check', text: 'up to 5, within the budget' };
		expect(capsOf(design, 'Lint')).toEqual([roundsOf('Rounds of this Step', 9), CHECK]);
		expect(capsOf(design, 'Review rounds')).toEqual([roundsOf('Back to the Review', 4), CHECK]);
		expect(capsOf(design, 'Conflict fix')).toEqual([roundsOf('Fixes per pull request', 7), CHECK]);
		expect(capsOf(design, 'Pull-check fix')).toEqual([
			roundsOf('Fixes per pull request', 6),
			CHECK
		]);
		// a Step with no until has no round of its own, only the check's
		expect(capsOf(design, 'Polish')).toEqual([CHECK]);
		expect(capsOf(design, 'Feedback round')[0]).toEqual(FEEDBACK(2));
		expect(design).toContain('a red check gets up to 5 fix rounds, within the box’s budget.');
	});

	it('draws a cap on a stage that is off as off, with the box', async () => {
		// a repo that turns nothing on: the Conflict fix and the Pull-check fix are off with their caps
		write({
			...BASE,
			review: { fixRounds: 0 },
			workflows: { design: { prompt: 'Design it.' } },
			defaultWorkflow: 'design'
		});
		const bare = await mapOf('design');
		for (const name of ['Conflict fix', 'Pull-check fix', 'Review rounds']) {
			expect(boxOf(bare, name).off, name).toBe(true);
			expect(capsOf(bare, name), name).toHaveLength(2);
		}
		expect(capsOf(bare, 'Review rounds')[0]).toEqual(roundsOf('Back to the Review', 0));
		for (const name of ['Build each Ticket', 'Feedback round']) {
			expect(boxOf(bare, name).off, name).toBe(false);
		}
		// the Feedback round's line, and the lines of the three boxes that are off and the Preflight, off by default
		expect(returnLines(bare)).toEqual({ all: 5, off: 4, heads: 5 });
		for (const c of ['wm-return-off', 'wm-head-off', 'wm-cap-label', 'wm-cap']) {
			expect(STYLE, c).toMatch(new RegExp(`\\.${c}(?![\\w-])`));
		}
		// with the Review switched off, its rounds are off with their line back to it
		write({ ...BASE, review: { enabled: false } });
		const none = await mapOf('no-workflow');
		expect(boxOf(none, 'Review rounds').off).toBe(true);
		expect(capsOf(none, 'Review rounds')[0]).toEqual(
			roundsOf('Back to the Review', DEFAULT_REVIEW_FIX_ROUNDS)
		);
	});

	it('draws the Preflight’s return line: again on each Go until buildable', async () => {
		write({ ...BASE, preflight: { enabled: true } });
		const on = await mapOf('no-workflow');
		expect(boxOf(on, 'Preflight').off).toBe(false);
		expect(capsOf(on, 'Preflight')).toEqual([
			{ label: 'Rounds of the Preflight', text: 'again on each Go until buildable' }
		]);
	});

	it('draws no return line on a box with no round: the Review, the draft pull request, Publish and a missing Step', async () => {
		write({ ...BASE, preflight: { enabled: true }, publish: true });
		const none = await mapOf('no-workflow');
		for (const name of ['Review', 'Draft pull request', 'Publish', 'No Steps']) {
			expect(capsOf(none, name), name).toEqual([]);
		}
	});

	// the people's entries of a map's page, the ways in and then the exits, in the order the page lists them: no box of the loop has a person's mark
	const decode = (text: string) =>
		text.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
	const personBoxes = (html: string) => {
		const read = (item: string, cls: string, tag = 'span') =>
			decode(all(item, new RegExp(`<${tag} class="${cls}">([^<]*)</${tag}>`, 'g')).join(' '));
		return html
			.split('<li class="wf-way">')
			.slice(1)
			.map((chunk) => chunk.slice(0, chunk.indexOf('</span></li>')))
			.map((item) => ({
				name: read(item, 'wm-way'),
				notes: read(item, 'wm-way-note'),
				causes: read(item, 'wm-way-cause', 'li'),
				offCauses: read(item, 'wm-way-cause-off', 'li'),
				marks: (item.match(/class="wm-person"/g) ?? []).length
			}));
	};
	// where a word first comes on the page
	const at = (html: string, word: string) => html.indexOf(word);

	it('draws the Go into the first box, and lists where a person comes in: the Go, a standing Go and a request for changes at the Feedback round', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		// on the map, the Go is a person's mark at the loop's left, before the first box
		expect(design).toMatch(
			/<g class="wm-go"><path class="wm-person"[^>]*\/><text class="wm-way"[^>]*>Go<\/text><\/g>/
		);
		expect(at(design, 'class="wm-go"')).toBeLessThan(at(design, '<title>Preflight'));
		const ways = personBoxes(design).slice(0, 3);
		expect(ways.map((w) => w.name)).toEqual(['The Go', 'A standing Go', 'Request for changes']);
		expect(ways.map((w) => w.notes)).toEqual([
			'a person puts it on a Feature, entering before the first stage',
			'a Source with "go": true gives it, entering before the first stage',
			'a trusted request on the draft pull request, entering at the Feedback round'
		]);
		// every map has them, a Workflow with no Steps and the "No Workflow" map too
		write({ ...BASE, workflows: { bug: { prompt: 'Fix it.' } } });
		for (const id of ['no-workflow', 'bug']) {
			const own = personBoxes(await mapOf(id));
			const names = own.slice(0, 3).map((w) => w.name);
			expect(names, id).toEqual(['The Go', 'A standing Go', 'Request for changes']);
		}
	});

	const INFO = ['questions on a Ticket', 'a Feedback round that failed', 'Preflight questions'];
	const PERSON = [
		'blocked',
		'out of Review rounds',
		'out of Pull-check fixes',
		'out of Conflict fixes',
		'Preflight out of reach'
	];
	const off = (cause: string) => `${cause}, off in factory.json`;

	it('lists a needs info exit and a needs a person exit, each with what leads to it, after the loop', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		const [, , , info, person, ...more] = personBoxes(design);
		expect(more).toEqual([]);
		expect(info?.name).toBe('needs info');
		expect(info?.causes).toBe(INFO.join(' '));
		expect(person?.name).toBe('needs a person');
		expect(person?.causes).toBe(PERSON.join(' '));
		// with everything on, no cause is off
		expect(info?.offCauses).toBe('');
		expect(person?.offCauses).toBe('');
		// the exits come after every box of the loop
		expect(at(design, '>needs info<')).toBeGreaterThan(at(design, '<title>Publish'));
		expect(at(design, '>needs a person<')).toBeGreaterThan(at(design, '>needs info<'));
	});

	it('draws a cause on a stage that is off as off with it', async () => {
		// a repo that turns nothing on, and no Review rounds
		write({ ...BASE, review: { fixRounds: 0 } });
		const none = await mapOf('no-workflow');
		const [, , , info, person] = personBoxes(none);
		expect(info?.causes).toBe(INFO.slice(0, 2).join(' '));
		expect(info?.offCauses).toBe(off('Preflight questions'));
		expect(person?.causes).toBe('blocked');
		expect(person?.offCauses).toBe(PERSON.slice(1).map(off).join(' '));
		// each cause is off by the setting of its own box
		write({ ...BASE, pullChecks: { enabled: true }, preflight: { enabled: true } });
		const some = personBoxes(await mapOf('no-workflow'));
		expect(some[3]?.offCauses).toBe('');
		expect(some[4]?.offCauses).toBe(off('out of Conflict fixes'));
		write({ ...BASE, review: { enabled: false } });
		const noReview = personBoxes(await mapOf('no-workflow'));
		expect(noReview[4]?.offCauses).toContain(off('out of Review rounds'));
	});

	it('says the pause as a note on the loop and not as an exit', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		const pause = all(
			design,
			/<p class="wf-pause"><span class="wm-pause-mark"[^>]*><\/span>([^<]*)<\/p>/g
		).join(' ');
		expect(pause).toBe(
			'Pause: the day&#39;s budget or minutes ran out; the run resumes on its own.'
		);
		// it is no person's box, and the exits are the two signals only
		expect(personBoxes(design).some((w) => w.name.includes('Pause'))).toBe(false);
		expect(personBoxes(design).filter((w) => w.name.startsWith('needs'))).toHaveLength(2);
		expect(design).toContain('class="wm-pause-mark"');
		// it comes after the loop and after the exits, so it never reads as one
		expect(at(design, 'Pause:')).toBeGreaterThan(at(design, '<title>Publish'));
		expect(at(design, 'Pause:')).toBeGreaterThan(at(design, '>needs a person<'));
	});

	it('gives a Workflow with output "note" a "needs a person: read the note" exit after the draft pull request, and no other Workflow', async () => {
		write(ALL_ON);
		await page();
		const research = await mapOf('research');
		const exits = personBoxes(research).filter((w) => w.name.startsWith('needs'));
		expect(exits.map((w) => w.name)).toEqual([
			'needs info',
			'needs a person',
			'needs a person: read the note'
		]);
		expect(exits[2]?.causes).toBe('always, after the draft pull request');
		const noteExit = at(research, '>needs a person: read the note<');
		expect(noteExit).toBeGreaterThan(at(research, '>needs a person<'));
		const design = await mapOf('design');
		expect(design).not.toContain('read the note');
		expect(personBoxes(design).filter((w) => w.name.startsWith('needs'))).toHaveLength(2);
	});

	it('gives the ways in and the exits the person mark and words, and no box of the loop', async () => {
		write(ALL_ON);
		await page();
		// three ways in and two exits, and for a note Workflow its own exit too
		const counts = { design: 5, research: 6 };
		const inResearch = ['Preflight', 'Build each Ticket', 'No Steps', 'Review'];
		for (const [id, count] of Object.entries(counts)) {
			const own = await mapOf(id);
			const people = personBoxes(own);
			expect(people, id).toHaveLength(count);
			for (const w of people) expect(w.marks).toBe(1);
			expect(own).toContain('<h2 id="people">Where a person comes in</h2>');
			// the loop's own boxes keep the agent's ring or Nightjar's square
			for (const name of id === 'design' ? ON : inResearch) {
				expect(boxOf(own, name).mark, name).not.toContain('wm-person');
			}
		}
	});

	it('draws nothing that merges the draft pull request', async () => {
		write(ALL_ON);
		await page();
		for (const id of ['design', 'research']) {
			const own = await mapOf(id);
			expect(own.slice(own.indexOf('<svg'), own.indexOf('</svg>')), id).not.toMatch(/merg/i);
			expect(boxes(own), id).toContain('Draft pull request');
		}
	});

	// a box's detail, by the box's name: what it says as label and value pairs
	const MISSING = / ?<strong class="wm-missing">missing<\/strong>/;
	const detailOf = (html: string, name: string) => {
		const panel = panelOf(html, name);
		const list = panel.slice(panel.indexOf('<dl class="wf-facts">'));
		const pairs = [...list.matchAll(/<dt>([^<]*)<\/dt><dd>(.*?)<\/dd>/g)];
		const facts = pairs.map((m): [string, string] => [
			decode(m[1] ?? ''),
			decode((m[2] ?? '').replace(MISSING, ' [missing]'))
		]);
		return { facts: Object.fromEntries(facts) };
	};

	it('gives every box a detail under the map, which its box, its row of the table and a Step’s name in what the Workflow adds open, the first Step’s at first', async () => {
		write(ALL_ON);
		const html = await page();
		for (const id of ['design', 'research']) {
			const own = await mapOf(id);
			const panels = all(own, /<section class="wf-box" id="([^"]+)"/g);
			const named = all(own, /<section class="wf-box" id="[^"]+" aria-label="([^"]+)"/g);
			// one detail per box of the loop, in the order the drawing reaches them
			expect(named, id).toEqual(boxes(own));
			expect(new Set(panels).size).toBe(panels.length);
			// each box in the drawing and each row of the table links to its own
			const drawn = all(own, /<a href="#([^"]+)" data-box="[^"]+" aria-controls="[^"]+"><title>/g);
			const rows = all(
				own,
				/<td data-label="Box">(?:<span class="wm-fact[^]*?<\/span> )?<a href="#([^"]+)" data-box=/g
			);
			expect(drawn, id).toEqual(panels);
			expect(rows, id).toEqual(panels);
			// only one shows: the Workflow's first Step, else the first box
			const shown = all(own, /<section class="wf-box" id="([^"]+)" aria-label="[^"]+">/g);
			expect(shown, id).toHaveLength(1);
			const first = id === 'design' ? 'Lint' : 'Preflight';
			expect(own).toContain(
				`<section class="wf-box" id="${shown[0] ?? ''}" aria-label="${first}">`
			);
			expect(own).toContain(`data-first="${shown[0] ?? ''}"`);
			// a Step's box is drawn as the part this Workflow adds
			const steps = own.match(/<g class="wm-by-\w+ wm-own">/g) ?? [];
			expect(steps).toHaveLength(id === 'design' ? 2 : 0);
		}
		// a Step's name in what the Workflow adds opens its box too
		const design = await mapOf('design');
		expect(design).toMatch(
			/<ol class="wf-steps"><li><a href="#design:3" data-box="design:3" aria-controls="design:3">Lint<\/a>/
		);
		// the page's script opens the detail a link names, and switches the map and the table
		expect(design).toMatch(
			/<script>[^<]*querySelectorAll\('\.wf-box'\)[^<]*p\.hidden = p !== panel/
		);
		expect(design).toMatch(/<script>[^<]*loop\.dataset\.view = view/);
		// no id is another map's anchor or the page's
		const everyId = all(design, /<section class="wf-box" id="([^"]+)"/g);
		expect(everyId.some((i) => ids(html).includes(i))).toBe(false);
	});

	it('shows a Step’s point, prompt text, until, maxRounds, budgetUsd and the skills it names', async () => {
		write({
			...BASE,
			workflows: {
				design: {
					steps: [
						{
							name: 'Lint',
							prompt: 'Run /polish then /some-plugin:critique on the page.',
							point: 'afterEachTicket',
							until: 'it is clean',
							maxRounds: 4,
							budgetUsd: 2.5
						},
						{ name: 'Polish', prompt: 'Tidy up.', point: 'afterAllTickets' }
					]
				}
			},
			defaultWorkflow: 'design'
		});
		const design = await mapOf('design');
		expect(detailOf(design, 'Lint').facts).toEqual({
			Runs: 'after each Ticket',
			Prompt: 'Run /polish then /some-plugin:critique on the page.',
			Until: 'it is clean',
			'Max rounds': '4',
			Budget: '$2.5',
			'Time limit': `${String(LIMITS.ticketMinutes)} minutes, a Ticket's`,
			Skills: '/polish, /some-plugin:critique'
		});
		// what the Step leaves out shows as its default
		expect(detailOf(design, 'Polish').facts).toEqual({
			Runs: 'after all Tickets',
			Prompt: 'Tidy up.',
			// what is not set goes unsaid: no Until, no Max rounds, no Skills
			Budget: `$${String(LIMITS.ticketUsd)}, a Ticket's`,
			'Time limit': `${String(LIMITS.ticketMinutes)} minutes, a Ticket's`
		});
		// an until with no maxRounds runs the default
		write({
			...BASE,
			workflows: {
				design: {
					steps: [{ name: 'Lint', prompt: 'Lint.', point: 'afterAllTickets', until: 'clean' }]
				}
			}
		});
		const lint = detailOf(await mapOf('design'), 'Lint').facts;
		expect(lint['Max rounds']).toBe(`${String(DEFAULT_ROUNDS)}, the default`);
	});

	it('shows a Step’s @file as its path and never its contents, and marks it missing when the checkout has none', async () => {
		mkdirSync(join(root, 'factory/steps'), { recursive: true });
		writeFileSync(join(root, 'factory/steps/here.md'), 'SECRET CONTENTS: run /from-the-file now.');
		write({
			...BASE,
			workflows: {
				design: {
					steps: [
						{ name: 'Here', prompt: '@factory/steps/here.md', point: 'afterAllTickets' },
						{ name: 'Gone', prompt: '@factory/steps/gone.md', point: 'afterAllTickets' }
					]
				}
			},
			defaultWorkflow: 'design'
		});
		const html = await page();
		expect(html).not.toContain('SECRET CONTENTS');
		const design = await mapOf('design');
		const here = detailOf(design, 'Here').facts;
		expect(here['Prompt']).toBe('@factory/steps/here.md');
		// the skills the file names are read, as doctor reads them
		expect(here['Skills']).toBe('/from-the-file');
		const gone = detailOf(design, 'Gone').facts;
		expect(gone['Prompt']).toBe('@factory/steps/gone.md [missing]');
		expect(gone['Skills']).toBeUndefined();
		expect(design.match(/class="wm-missing"/g) ?? []).toHaveLength(1);
		// the box, its line in what the Workflow adds, its row of the table and the ledger say it too, and the panel says how to fix it
		expect(groupOf(design, 'Gone')).toContain('✕ prompt file missing');
		expect(groupOf(design, 'Here')).not.toContain('missing');
		expect(design).toMatch(
			/data-box="design:\d+" aria-controls="design:\d+">Gone<\/a> <span>after all Tickets<\/span> <strong class="wm-fault">✕ prompt file missing<\/strong>/
		);
		expect(design).toMatch(/<td data-label="State">✕ prompt file missing<\/td>/);
		expect(html).toMatch(
			/Gone <span>after all Tickets<\/span> <strong class="wm-fault">✕ prompt file missing/
		);
		expect(panelOf(design, 'Gone')).toContain(
			'<p class="wf-fix">Add <code>factory/steps/gone.md</code> to the repo'
		);
		expect(panelOf(design, 'Here')).not.toContain('wf-fix');
		// a file written after the first request shows on the next
		writeFileSync(join(root, 'factory/steps/gone.md'), 'Now here.');
		const written = detailOf(await mapOf('design'), 'Gone').facts;
		expect(written['Prompt']).toBe('@factory/steps/gone.md');
	});

	// what a box's detail says it does, in the sentence under its name; null when it says nothing
	const aboutOf = (html: string, name: string) =>
		decode(
			(/<p class="wf-about">(.*?)<\/p>/.exec(panelOf(html, name))?.[1] ?? '').replace(
				/<[^>]+>/g,
				''
			)
		) || null;

	it('says what a Step does from its description, and what each box of the loop does in Nightjar’s own words', async () => {
		write({
			...BASE,
			workflows: {
				design: {
					steps: [
						{
							name: 'Lint',
							description: 'Holds the page to the design rules & lists what is off.',
							prompt: 'Lint.',
							point: 'afterAllTickets'
						},
						{ name: 'Polish', prompt: 'Tidy up.', point: 'afterAllTickets' }
					]
				}
			},
			defaultWorkflow: 'design'
		});
		const design = await mapOf('design');
		expect(aboutOf(design, 'Lint')).toBe('Holds the page to the design rules & lists what is off.');
		// a Step with no description says how to give it one, and the description is no fact of its own
		expect(aboutOf(design, 'Polish')).toBeNull();
		expect(panelOf(design, 'Polish')).toContain('<p class="wf-about wf-none">No description.');
		expect(detailOf(design, 'Lint').facts).not.toHaveProperty('Description');
		// every box Nightjar draws says what it does
		for (const name of boxes(design).filter((b) => b !== 'Lint' && b !== 'Polish')) {
			expect(aboutOf(design, name), name).toMatch(/\S/);
		}
		expect(aboutOf(design, 'Review')).toMatch(/Standards and Spec/);
		// a box that is off says so before what it would do, so it never reads as if it runs
		expect(aboutOf(design, 'Preflight')).toMatch(
			/^Off in factory\.json, so a build skips it\. When on: Reads/
		);
		expect(aboutOf(design, 'Review')).not.toMatch(/^Off/);
	});

	it('shows the Workflow’s own prompt in the Tickets box’s detail, when it has one', async () => {
		write(ALL_ON);
		await page();
		const research = detailOf(await mapOf('research'), 'Build each Ticket').facts;
		expect(research['Prompt for each Ticket']).toBe('Write a note.');
		// a Workflow with no prompt, and the "No Workflow" map, have none to show
		const design = detailOf(await mapOf('design'), 'Build each Ticket').facts;
		expect(design).not.toHaveProperty('Prompt for each Ticket');
		write(BASE);
		const none = detailOf(await mapOf('no-workflow'), 'Build each Ticket').facts;
		expect(none).not.toHaveProperty('Prompt for each Ticket');
	});

	it('shows every other box’s budget, time limit, model and effort, at the defaults when factory.json leaves them out', async () => {
		write(CAPS_LEFT_OUT);
		const design = await mapOf('design');
		// a model and an effort both left to the Coding agent are said once
		const session = (usd: number, minutes: number) => ({
			Budget: `$${String(usd)}`,
			'Time limit': `${String(minutes)} minutes`,
			'Model and effort': "the Coding agent's defaults"
		});
		// a box with no Session says nothing of its cost or its model
		const nothing = {};
		const sessions: [string, number, number][] = [
			['Preflight', DEFAULT_PREFLIGHT.usd, DEFAULT_PREFLIGHT.minutes],
			['Build each Ticket', LIMITS.ticketUsd, LIMITS.ticketMinutes],
			['Feedback round', LIMITS.ticketUsd, LIMITS.ticketMinutes],
			['Review', LIMITS.reviewUsd, LIMITS.reviewMinutes],
			['Review rounds', LIMITS.ticketUsd, LIMITS.ticketMinutes],
			['Conflict fix', DEFAULT_CONFLICTS.fixUsd, DEFAULT_CONFLICTS.fixMinutes],
			['Pull-check fix', DEFAULT_PULL_CHECKS.fixUsd, DEFAULT_PULL_CHECKS.fixMinutes]
		];
		for (const [name, usd, minutes] of sessions) {
			expect(detailOf(design, name).facts, name).toEqual(session(usd, minutes));
		}
		// no Session, no cost, for what Nightjar does with no agent
		expect(detailOf(design, 'Draft pull request').facts).toEqual(nothing);
		expect(detailOf(design, 'Publish').facts).toEqual(nothing);
		// a Workflow with no Steps says nothing runs there
		write(BASE);
		const none = await mapOf('no-workflow');
		expect(detailOf(none, 'No Steps').facts).toEqual(nothing);
	});

	it('shows the budget, time limit, model and effort factory.json sets, a Review’s own over the default', async () => {
		write({
			...CAPS_LEFT_OUT,
			model: 'sonnet',
			effort: 'high',
			review: { model: 'opus', effort: 'max' },
			preflight: { enabled: true, usd: 2, minutes: 1, model: 'haiku' },
			pullChecks: { enabled: true, fixUsd: 7, fixMinutes: 40 },
			conflicts: { enabled: true, fixUsd: 8, fixMinutes: 50 }
		});
		const design = await mapOf('design');
		const of = (name: string) => detailOf(design, name).facts;
		expect(of('Build each Ticket')).toMatchObject({ Model: 'sonnet', Effort: 'high' });
		expect(of('Feedback round')).toMatchObject({ Model: 'sonnet', Effort: 'high' });
		expect(of('Review')).toMatchObject({ Model: 'opus', Effort: 'max' });
		expect(of('Review rounds')).toMatchObject({ Model: 'opus', Effort: 'max' });
		expect(of('Preflight')).toEqual({
			Budget: '$2',
			'Time limit': '1 minute',
			Model: 'haiku',
			Effort: 'high'
		});
		expect(of('Pull-check fix')).toMatchObject({ Budget: '$7', 'Time limit': '40 minutes' });
		expect(of('Conflict fix')).toMatchObject({ Budget: '$8', 'Time limit': '50 minutes' });
		// a model set with the effort left out says each
		write({ ...CAPS_LEFT_OUT, model: 'sonnet' });
		const one = detailOf(await mapOf('design'), 'Build each Ticket').facts;
		expect(one).toMatchObject({ Model: 'sonnet', Effort: "the Coding agent's own default" });
	});

	it('shows a Workflow’s description under its name on the ledger and on its own page, escaped, and nothing for a Workflow without one', async () => {
		const design = CAPS_LEFT_OUT.workflows.design;
		write({
			...CAPS_LEFT_OUT,
			workflows: {
				design: { ...design, description: 'Pages & <forms>: pick it for a UI change.' },
				plain: { ...design }
			}
		});
		const line = '<p class="wf-desc">Pages &#38; &#60;forms&#62;: pick it for a UI change.</p>';
		const ledger = await page();
		expect(ledger).toContain(line);
		// one in the repo's own ledger; the Templates section under it gives each shipped template its own
		const own = ledger.slice(0, ledger.indexOf('<section class="wf-templates"'));
		expect(own.split('class="wf-desc"')).toHaveLength(2);
		// under the name, before how a Feature gets it
		const row = ledger.slice(ledger.indexOf('<li class="wf-row" id="design">'));
		expect(row.indexOf('wf-desc')).toBeGreaterThan(row.indexOf('<h2>'));
		expect(row.indexOf('wf-desc')).toBeLessThan(row.indexOf('wf-gets'));
		expect(await mapOf('design')).toContain(line);
		expect(await mapOf('plain')).not.toContain('wf-desc');
	});

	it('shows a Workflow’s own model on the boxes a Feature on it builds with, each key on its own, and never on the Review or the Preflight', async () => {
		const design = CAPS_LEFT_OUT.workflows.design;
		write({
			...CAPS_LEFT_OUT,
			model: 'sonnet',
			effort: 'high',
			review: { model: 'haiku' },
			workflows: { design: { ...design, model: 'opus' } }
		});
		const map = await mapOf('design');
		const of = (name: string) => detailOf(map, name).facts;
		for (const name of ['Build each Ticket', 'Feedback round', 'Pull-check fix', 'Conflict fix'])
			expect(of(name), name).toMatchObject({ Model: 'opus', Effort: 'high' });
		expect(of('Review')).toMatchObject({ Model: 'haiku', Effort: 'high' });
		expect(of('Review rounds')).toMatchObject({ Model: 'haiku', Effort: 'high' });
		expect(of('Preflight')).toMatchObject({ Model: 'sonnet', Effort: 'high' });
	});

	it('says what a Workflow runs on, on the ledger and on its own page, and the repo’s for one that sets neither', async () => {
		const design = CAPS_LEFT_OUT.workflows.design;
		write({
			...CAPS_LEFT_OUT,
			model: 'sonnet',
			workflows: {
				design: { ...design, model: 'opus', effort: 'high' },
				fast: { ...design, effort: 'low' },
				plain: { ...design }
			}
		});
		// drawn as the server draws them, with no port to open
		const runsOn = (html: string) => /<dt>Runs on<\/dt><dd>(.*?)<\/dd>/.exec(html)?.[1];
		const rowOf = (ledger: string, id: string) =>
			ledger.slice(ledger.indexOf(`<li class="wf-row" id="${id}">`));
		const ledger = await workflowsMain(root);
		expect(runsOn(rowOf(ledger, 'design'))).toBe('<code>opus</code> at <code>high</code>');
		expect(runsOn(rowOf(ledger, 'fast'))).toBe(
			'<span class="wf-none">the repo\'s model,</span> at <code>low</code>'
		);
		expect(runsOn(rowOf(ledger, 'plain'))).toBe(
			'<span class="wf-none">the repo\'s model and effort</span>'
		);
		expect(runsOn((await workflowMain(root, 'design'))?.main ?? '')).toBe(
			'<code>opus</code> at <code>high</code>'
		);
		expect(runsOn((await workflowMain(root, 'plain'))?.main ?? '')).toBe(
			'<span class="wf-none">the repo\'s model and effort</span>'
		);
	});

	it("is drawn in the Board's one stylesheet, with a rule for each class it draws", async () => {
		write(ALL_ON);
		const pages = [await page(), (await get('/workflows/design')).text];
		for (const html of pages) expect(html.split('<style>')[1]?.split('</style>')[0]).toBe(STYLE);
		const classes = new Set(
			pages.flatMap((html) =>
				[...(html.split('<body>')[1] ?? '').matchAll(/class="([^"]+)"/g)].flatMap((m) =>
					(m[1] ?? '').split(' ')
				)
			)
		);
		expect(classes).toContain('wm-box');
		for (const c of classes) expect(STYLE, c).toMatch(new RegExp(`\\.${c}(?![\\w-])`));
	});
});

describe('nightjar ui Workflows page: the Workflow templates Nightjar ships', () => {
	const shipped = shippedTemplates();
	// the shipped bug template, as a repo that copied it holds it
	const bugFile: unknown = JSON.parse(
		readFileSync(new URL('../templates/workflows/bug.json', import.meta.url), 'utf8')
	);
	// the Templates section of the page, after the ledger
	const section = (html: string) => {
		const start = html.indexOf('<section class="wf-templates"');
		if (start === -1) throw new Error('no Templates section');
		return html.slice(start, html.indexOf('</section>', start));
	};
	// a template's line in the section, by its name
	const rowOf = (html: string, name: string) => {
		const start = html.indexOf(`<li id="template:${name}" class="wf-row">`);
		if (start === -1) throw new Error(`no line for ${name}`);
		const next = html.indexOf('<li id="template:', start + 1);
		return html.slice(start, next === -1 ? undefined : next);
	};
	// the names in the section, in its order
	const names = (html: string) => all(html, /<li id="template:([^"]+)" class="wf-row">/g);
	const escapeText = (text: string) => String(escape(text));
	// the Workflows page's content and a template page's, as the server draws them, with no port to open
	const ledger = async () => String(await workflowsMain(root));
	const templateOf = async (name: string) => {
		const got = await templateMain(root, name);
		if (got === null) throw new Error(`no template ${name}`);
		return String(got.main);
	};
	const unescaped = (text: string) =>
		text.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
	// what a Copy JSON button puts on the clipboard
	const copied = (html: string) => {
		const got = /data-copy="([^"]*)"/.exec(html)?.[1];
		if (got === undefined) throw new Error('no Copy JSON button');
		return unescaped(got);
	};

	it('ships templates for the page to list, qa and security among them', () => {
		expect(shipped.map((t) => t.name)).toEqual(expect.arrayContaining(['bug', 'qa', 'security']));
		for (const t of shipped) expect(t.workflow.description, t.name).toMatch(/\S/);
	});

	it('lists each shipped template the repo lacks under the ledger, with its name, its description and a link to its map', async () => {
		write(ALL_ON);
		const html = await ledger();
		expect(html.indexOf('<section class="wf-templates"')).toBeGreaterThan(
			html.indexOf('<ol class="wf-ledger" aria-label="Workflows">')
		);
		const templates = section(html);
		expect(templates).toContain('<h2 id="templates">Templates</h2>');
		expect(names(templates)).toEqual(shipped.map((t) => t.name));
		for (const t of shipped) {
			const row = rowOf(templates, t.name);
			expect(row).toContain(`<h3><a href="/workflows/templates/${t.name}">${t.name}</a></h3>`);
			expect(row).toContain(`<p class="wf-desc">${escapeText(t.workflow.description ?? '')}</p>`);
			expect(row).toContain('>Copy JSON</button>');
		}
		// a line is a name, a sentence and a button: the facts of Steps, model and sandbox are on the template's page
		expect(rowOf(templates, 'security')).not.toContain('<dl');
		const qa = await templateOf('qa');
		expect(qa).toContain('cover-criteria');
		expect(await templateOf('security')).toContain('<dt>Runs on</dt><dd><code>opus</code></dd>');
		// the ledger's own lines are the repo's Workflows alone
		expect(ids(html)).toEqual(['design', 'research']);
	});

	it('copies a template as its entry keyed by its name, which loads when pasted under workflows, with the ports its line asks for', async () => {
		write(ALL_ON);
		const templates = section(await ledger());
		for (const t of shipped) {
			const row = rowOf(templates, t.name);
			const entry = copied(row);
			expect(entry.startsWith(`"${t.name}": {`), t.name).toBe(true);
			// a template that serves the app says what ports factory.json needs beside it
			const ports = /<code>(&#34;ports&#34;: [^<]*)<\/code>/.exec(row)?.[1];
			const base: object =
				ports === undefined
					? ALL_ON
					: {
							...ALL_ON,
							...z.record(z.string(), z.unknown()).parse(JSON.parse(`{${unescaped(ports)}}`))
						};
			const pasted = `{${JSON.stringify(base).slice(1, -1).replace('"workflows":{', `"workflows":{${entry},`)}}`;
			writeFileSync(join(root, 'factory.json'), pasted);
			expect(loadConfig(root).workflows?.[t.name], t.name).toEqual(t.workflow);
			write(ALL_ON);
		}
	});

	it('says a template that serves the app needs ports, naming the variables its serve reads, until the repo has them', async () => {
		write(ALL_ON);
		const row = rowOf(section(await ledger()), 'design-review');
		expect(row).toContain(
			'<p class="wf-gets">It serves the app, so <code>factory.json</code> needs <code>&#34;ports&#34;: {&#34;count&#34;:1,&#34;env&#34;:[&#34;APP_PORT&#34;]}</code> beside it, or it does not load. Check that its <code>serve</code>, <code>npm run dev -- --port $APP_PORT</code>, runs this repo\'s app.</p>'
		);
		expect(rowOf(section(await ledger()), 'qa')).not.toContain('serves the app');
		write({ ...ALL_ON, ports: { count: 1, env: ['APP_PORT'] } });
		const held = rowOf(section(await ledger()), 'design-review');
		expect(held).toContain('It serves the app. Check that its <code>serve</code>');
		expect(held).not.toContain('needs <code>');
		expect(await templateOf('design-review')).toContain(
			'<p class="wm-line">It serves the app. Check that its <code>serve</code>'
		);
	});

	it('marks a template the repo already has as added, linking to the repo’s map, after those it lacks', async () => {
		write({ ...ALL_ON, workflows: { ...ALL_ON.workflows, bug: bugFile } });
		const templates = section(await ledger());
		const row = rowOf(templates, 'bug');
		expect(row).toContain(
			'<h3><a href="/workflows/bug">bug</a> <span class="wf-pill">added</span></h3>'
		);
		expect(row).not.toContain('Copy JSON');
		expect(row).not.toContain('/workflows/templates/bug');
		expect(names(templates).at(-1)).toBe('bug');
		// the template's own map still says where the repo's is
		expect(await templateOf('bug')).toContain(
			'and added: <a href="/workflows/bug">this repo\'s bug</a>'
		);
	});

	it('draws a template’s map as a Workflow’s page does, on the repo’s factory.json, with its entry to copy beside it', async () => {
		write({ ...ALL_ON, review: { fixRounds: 2, model: 'haiku' } });
		const main = await templateOf('qa');
		expect(main).toContain(
			'<h1>qa</h1> <span class="wf-pill">template</span> <span>shipped with Nightjar, not in this repo\'s factory.json</span>'
		);
		const qa = shipped.find((t) => t.name === 'qa');
		expect(main).toContain(`<p class="wf-desc">${escapeText(qa?.workflow.description ?? '')}</p>`);
		expect(main).toContain('<svg class="wm-svg" role="group" aria-label="Workflow map of qa"');
		expect(boxes(main)).toEqual([
			'Preflight',
			'Build each Ticket',
			'cover-criteria',
			'Feedback round',
			'Review',
			'Review rounds',
			'Draft pull request',
			'Conflict fix',
			'Pull-check fix',
			'Publish'
		]);
		expect(main).toContain('<h2 id="own">What it adds to the loop</h2>');
		// the repo's own settings: its Review's model
		expect(main).toContain('<dt>Model</dt><dd>haiku</dd>');
		// the entry, readable and selectable with JavaScript off, beside its button
		expect(main).toContain(`<pre><code>${escapeText(qa?.entry ?? '')}</code></pre>`);
		expect(copied(main)).toBe(qa?.entry);
		expect(await templateMain(root, 'nope')).toBeNull();
	});

	it('serves a template’s map on its own route under /workflows, in the trail under Templates, and 404s a name no template has', async () => {
		write(ALL_ON);
		const got = await get('/workflows/templates/qa');
		expect(got.status).toBe(200);
		expect(got.text).toContain(
			'<li><a href="/workflows">Workflows</a></li><li><a href="/workflows#templates">Templates</a></li><li><span aria-current="page">qa</span></li>'
		);
		for (const path of ['/workflows/templates/nope', '/workflows/templates/qa.json']) {
			const missing = await get(path);
			expect(missing.status, path).toBe(404);
			expect(missing.text, path).toContain('See every template');
		}
		expect((await get('/workflows/templates/qa/x')).status).toBe(404);
		expect((await get('/workflows/templates/%E0%A4%A')).status).toBe(404);
	});

	it('names each Copy JSON button from its visible words, and sends a refused copy on a line of the list to the template’s entry', async () => {
		write(ALL_ON);
		const templates = section(await ledger());
		const row = rowOf(templates, 'qa');
		expect(row).toContain('aria-label="Copy JSON of the qa template"');
		expect(row).toContain('data-copy-else="/workflows/templates/qa#entry"');
		// on the template's page the entry is beside the button, so a refused copy selects it there
		const page = await templateOf('qa');
		expect(page).toContain('aria-label="Copy JSON of the qa template"');
		expect(page).not.toContain('data-copy-else');
		expect(page).toContain('<section class="wf-entry" aria-labelledby="entry">');
		expect(page).not.toContain('wf-card wf-entry');
	});

	it('keeps a repo’s Workflow named templates, or template:qa, off the ids of the Templates section and its lines', async () => {
		write({
			...ALL_ON,
			workflows: { ...ALL_ON.workflows, templates: bugFile, 'template:qa': bugFile }
		});
		const html = await ledger();
		const own = html.slice(0, html.indexOf('<section class="wf-templates"'));
		expect(all(own, /<li class="wf-row" id="([^"]+)">/g)).toEqual([
			'design',
			'research',
			'templates-2',
			'template-qa'
		]);
		expect(all(html, /id="templates"/g)).toHaveLength(1);
		expect(new Set(all(html, /<li [^>]*id="([^"]+)"/g)).size).toBe(
			all(html, /<li [^>]*id="([^"]+)"/g).length
		);
	});

	it('writes nothing: factory.json stays as it was, a write is refused, and the section needs no script', async () => {
		write(ALL_ON);
		const before = readFileSync(join(root, 'factory.json'), 'utf8');
		const templates = section(await ledger());
		await templateOf('security');
		expect(readFileSync(join(root, 'factory.json'), 'utf8')).toBe(before);
		expect(templates).not.toContain('<script');
		expect(templates).not.toContain('<form');
		// every name opens its map by a plain link, with no script
		expect(all(templates, /<h3><a href="([^"]+)"/g)).toEqual(
			shipped.map((t) => `/workflows/templates/${t.name}`)
		);
		// the server takes no write on a template's route
		await get('/workflows/templates/security');
		expect(readFileSync(join(root, 'factory.json'), 'utf8')).toBe(before);
		for (const method of ['POST', 'PUT', 'DELETE'])
			expect((await get('/workflows/templates/qa', method)).status, method).toBe(405);
	});

	it("draws a template's page in the Board's one stylesheet, with a rule for each class it draws", async () => {
		write(ALL_ON);
		const html = (await get('/workflows/templates/design-review')).text;
		expect(html.split('<style>')[1]?.split('</style>')[0]).toBe(STYLE);
		const classes = new Set(
			[...(html.split('<body>')[1] ?? '').matchAll(/class="([^"]+)"/g)].flatMap((m) =>
				(m[1] ?? '').split(' ')
			)
		);
		expect(classes).toContain('wf-paste');
		for (const c of classes) expect(STYLE, c).toMatch(new RegExp(`\\.${c}(?![\\w-])`));
	});
});
