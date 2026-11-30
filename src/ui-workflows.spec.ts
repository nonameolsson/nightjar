import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIMITS } from './build.js';
import { STAGE_TEXT } from './build-cost.js';
import { neverRun, STAGES_IN_TIME } from './build-stages.js';
import {
	DEFAULT_CONFLICTS,
	DEFAULT_PULL_CHECKS,
	DEFAULT_REVIEW_FIX_ROUNDS,
	DEFAULT_ROUNDS,
	loadConfig
} from './config.js';
import { AUTOMATIC_ROUNDS } from './feedback-round.js';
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

	// what a box shows: its group, then the words of who does it, the states, and the mark's class
	const groupOf = (html: string, name: string) => {
		const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>'));
		const found = [...svg.matchAll(/<g[^>]*>.*?<\/g>/g)]
			.map((m) => m[0])
			.find((g) => new RegExp(`class="wm-name"[^>]*>${name} ?</tspan>`).test(g));
		if (found === undefined) throw new Error(`no box ${name}`);
		return found;
	};
	// the round caps a box shows: each one's label and its words, the lines of each read as one text
	const capsOf = (html: string, name: string) => {
		const lines = [
			...groupOf(html, name).matchAll(/<tspan class="wm-cap(-label)?"[^>]*>([^<]*)<\/tspan>/g)
		].map((m) => ({ label: m[1] !== undefined, text: m[2] ?? '' }));
		const caps: { label: string; text: string }[] = [];
		for (const { label, text } of lines) {
			const last = caps.at(-1);
			if (label && last?.text === '') last.label += text;
			else if (label) caps.push({ label: text, text: '' });
			else if (last !== undefined) last.text += text;
		}
		return caps.map((c) => ({ label: c.label.trim(), text: c.text.trim() }));
	};
	// how many dashed return lines a map draws, and how many of them are drawn as off
	const returnLines = (html: string) => ({
		all: (html.match(/<path class="wm-return(?: wm-return-off)?"/g) ?? []).length,
		off: (html.match(/<path class="wm-return wm-return-off"/g) ?? []).length,
		heads: (html.match(/<path class="wm-(?:return-head|head-off)"/g) ?? []).length
	});
	const boxOf = (html: string, name: string) => {
		const found = groupOf(html, name);
		return {
			off: found.startsWith('<g class="wm-off">'),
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
		const design = section(await page(), 'design');
		for (const name of ON) {
			const shown = boxOf(design, name);
			const nightjar = name === 'Draft pull request' || name === 'Publish';
			expect(shown.who, name).toEqual([nightjar ? 'Nightjar, no agent' : 'Coding agent']);
			expect(shown.mark, name).toEqual([nightjar ? 'wm-nightjar' : 'wm-agent']);
		}
		// no box is told by its hue: the two marks are different shapes
		expect(design).toMatch(/<circle class="wm-agent"/);
		expect(design).toMatch(/<rect class="wm-nightjar"/);
	});

	it('takes the amber only for the mark of a person, and fills no box with a hue', () => {
		const rules = STYLE.split('\n').filter((l) => l.startsWith('.wm'));
		const amber = rules.filter((l) => l.includes('var(--ask)'));
		expect(amber).toHaveLength(1);
		expect(amber[0]).toMatch(/^\.wm-person \{/);
		for (const rule of rules.filter((l) => !/^\.wm-(?:person|fault) /.test(l))) {
			expect(rule).not.toMatch(/var\(--(?:ask|built|fault|blue|blue-ink|purple|accent)\)/);
		}
		// a box stays on Paper with a Hairline edge
		expect(STYLE).toContain('.wm-box { fill: var(--bg); stroke: var(--line); }');
	});

	it('shows a stage the repo does not run as off, and a Workflow with no Steps as off in its Steps', async () => {
		// everything on: no box of a Workflow with Steps is off
		write(ALL_ON);
		const html = await page();
		const design = section(html, 'design');
		for (const name of ON) expect(boxOf(design, name).off, name).toBe(false);
		expect(design).not.toContain('off in factory.json');
		// a Workflow with no Steps has its Steps off, and the rest of its loop on
		const research = section(html, 'research');
		const noSteps = boxOf(research, 'No Steps');
		expect(noSteps.off).toBe(true);
		expect(noSteps.states).toEqual(['off in factory.json']);
		expect(boxOf(research, 'Review').off).toBe(false);
		// a repo that turns nothing on: the Preflight, the fixes of the draft and Publish are off
		write({ ...BASE, workflows: { design: { prompt: 'Design it.' } }, defaultWorkflow: 'design' });
		const bare = section(await page(), 'design');
		const off = ['Preflight', 'No Steps', 'Conflict fix', 'Pull-check fix', 'Publish'];
		for (const name of off) {
			expect(boxOf(bare, name).off, name).toBe(true);
			expect(boxOf(bare, name).states, name).toContain('off in factory.json');
		}
		for (const name of ['Build each Ticket', 'Feedback round', 'Review', 'Review rounds']) {
			expect(boxOf(bare, name).off, name).toBe(false);
		}
		expect(boxOf(bare, 'Draft pull request').off).toBe(false);
		// the "No Workflow" map has no Steps either
		write(BASE);
		expect(boxOf(section(await page(), 'no-workflow'), 'No Steps').off).toBe(true);
	});

	it('shows each of the Review, its rounds, the Pull-check fix, the Conflict fix and Publish off by its own setting', async () => {
		const steps = [{ name: 'Lint', prompt: 'Lint it.', point: 'afterAllTickets' }];
		const flow = { workflows: { design: { steps } }, defaultWorkflow: 'design' };
		const shown = ['Review', 'Review rounds', 'Pull-check fix', 'Conflict fix', 'Publish', 'Lint'];
		const offOf = async (extra: object) => {
			write({ ...BASE, ...flow, ...extra });
			const html = section(await page(), 'design');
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
				const map = section(html, id);
				for (const [name, stage] of byStage) {
					// a Workflow with Steps draws a box per Step, not "No Steps"
					if (name === 'No Steps' && !never.has(stage)) continue;
					const said = `${JSON.stringify(extra)} ${id} ${name}`;
					expect(boxOf(map, name).off, said).toBe(never.has(stage));
				}
			}
		}
	});

	it('marks the Conflict fix, the Pull-check fix and Publish "under --watch only", on or off, and no other box', async () => {
		const nothingOn = { ...ALL_ON, conflicts: undefined, pullChecks: undefined, publish: false };
		for (const config of [ALL_ON, nothingOn]) {
			write(config);
			const design = section(await page(), 'design');
			for (const name of ON) {
				expect(boxOf(design, name).states.includes('under --watch only'), name).toBe(
					WATCH.includes(name)
				);
			}
		}
		// off and under --watch: both states, off first
		write({ ...BASE, workflows: { design: { prompt: 'x' } }, defaultWorkflow: 'design' });
		const bare = section(await page(), 'design');
		expect(boxOf(bare, 'Publish').states).toEqual(['off in factory.json', 'under --watch only']);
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
		const design = section(await page(), 'design');
		// the build loop's own numbers, and the words a person reads
		expect(LIMITS.fixRounds).toBe(3);
		expect(CHECK.text).toBe(`up to ${String(LIMITS.fixRounds)}, within the budget`);
		const expected: Record<string, { label: string; text: string }[]> = {
			Preflight: [],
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
		expect(capsOf(design, 'Review rounds')[0]?.text).toBe('up to 2');
		expect(capsOf(design, 'Feedback round')[0]?.text).toBe(
			'up to 5 per pull request, then only a Go starts another'
		);
		// one dashed return line for each cap, none of them off
		const lines = returnLines(design);
		expect(lines).toEqual({ all: 12, off: 0, heads: 12 });
		expect(Object.values(expected).flat()).toHaveLength(lines.all);
	});

	it('draws the numbers factory.json sets: the Step’s maxRounds, the Review rounds, the Pull-check fix and the Conflict fix', async () => {
		write({
			...CAPS_LEFT_OUT,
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
		const design = section(await page(), 'design');
		expect(capsOf(design, 'Lint')).toEqual([roundsOf('Rounds of this Step', 9), CHECK]);
		expect(capsOf(design, 'Review rounds')).toEqual([roundsOf('Back to the Review', 4), CHECK]);
		expect(capsOf(design, 'Conflict fix')).toEqual([roundsOf('Fixes per pull request', 7), CHECK]);
		expect(capsOf(design, 'Pull-check fix')).toEqual([
			roundsOf('Fixes per pull request', 6),
			CHECK
		]);
		// a Step with no until has no round of its own, only the check's
		expect(capsOf(design, 'Polish')).toEqual([CHECK]);
		// the Feedback round's cap is not a setting
		expect(capsOf(design, 'Feedback round')[0]).toEqual(FEEDBACK(AUTOMATIC_ROUNDS));
	});

	it('draws a cap on a stage that is off as off, with the box', async () => {
		// a repo that turns nothing on: the Conflict fix and the Pull-check fix are off with their caps
		write({
			...BASE,
			review: { fixRounds: 0 },
			workflows: { design: { prompt: 'Design it.' } },
			defaultWorkflow: 'design'
		});
		const bare = section(await page(), 'design');
		for (const name of ['Conflict fix', 'Pull-check fix', 'Review rounds']) {
			expect(boxOf(bare, name).off, name).toBe(true);
			expect(capsOf(bare, name), name).toHaveLength(2);
		}
		expect(capsOf(bare, 'Review rounds')[0]).toEqual(roundsOf('Back to the Review', 0));
		for (const name of ['Build each Ticket', 'Feedback round']) {
			expect(boxOf(bare, name).off, name).toBe(false);
		}
		// the Ticket, the Feedback round (two), and the three boxes that are off (two each)
		expect(returnLines(bare)).toEqual({ all: 9, off: 6, heads: 9 });
		for (const c of ['wm-return-off', 'wm-head-off', 'wm-cap-label', 'wm-cap']) {
			expect(STYLE, c).toMatch(new RegExp(`\\.${c}(?![\\w-])`));
		}
		// with the Review switched off, its rounds are off with their line back to it
		write({ ...BASE, review: { enabled: false } });
		const none = section(await page(), 'no-workflow');
		expect(boxOf(none, 'Review rounds').off).toBe(true);
		expect(capsOf(none, 'Review rounds')[0]).toEqual(
			roundsOf('Back to the Review', DEFAULT_REVIEW_FIX_ROUNDS)
		);
	});

	it('draws no return line on a box with no round: the Preflight, the Review, the draft pull request, Publish and a missing Step', async () => {
		write({ ...BASE, preflight: { enabled: true }, publish: true });
		const none = section(await page(), 'no-workflow');
		for (const name of ['Preflight', 'Review', 'Draft pull request', 'Publish', 'No Steps']) {
			expect(capsOf(none, name), name).toEqual([]);
		}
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
