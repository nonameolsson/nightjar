import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
const boxes = (html: string) => all(html, /<tspan class="wm-name"[^>]*>([^<]*)<\/tspan>/g);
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

	it('opens with the deny-rules line and the doctor line, before the ledger', async () => {
		write(ALL_ON);
		const html = await page();
		const deny = html.indexOf('The deny rules are the same for every Workflow');
		const doctor = html.indexOf('checks each Step');
		const first = html.indexOf('<ol class="wf-ledger"');
		expect(deny).toBeGreaterThan(-1);
		expect(doctor).toBeGreaterThan(-1);
		expect(deny).toBeLessThan(first);
		expect(doctor).toBeLessThan(first);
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
		const part = own.slice(own.indexOf('<dl class="wf-sum">'), own.indexOf('</dl>'));
		expect(fields(part)).toEqual({
			'Prompt for each Ticket': '<span class="wf-prompt">Build the page.</span>',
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

	it("holds a Workflow's page in order: the other Workflows, its heading, what it adds, then the loop's drawing beside its boxes", async () => {
		write(ALL_ON);
		const html = await page();
		for (const id of ids(html)) {
			const own = await mapOf(id);
			const parts = [
				'<nav class="wf-nav" aria-label="Workflows">',
				'<h1>',
				'<h2 id="own">What it adds to the loop</h2>',
				'<h2 id="loop">The build loop</h2>',
				'<svg class="wm-svg"',
				'<ul class="wm-details" aria-label="The boxes of'
			].map((p) => own.indexOf(p));
			expect(
				parts.every((at) => at >= 0),
				id
			).toBe(true);
			expect([...parts].sort((a, b) => a - b)).toEqual(parts);
			// the open Workflow is marked as the page among the others
			expect(own).toContain(`<a href="/workflows/${id}" aria-current="page">`);
			expect(own.match(/aria-current/g) ?? []).toHaveLength(1);
			const list = /<ul class="wm-details"[^>]*><li><details [\s\S]*<\/details><\/li><\/ul>/;
			expect(own).toMatch(list);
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

	it('draws every word on the map as text, in a drawing that narrows to fit a phone', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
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
		const long = boxes(await mapOf('long')).join(' ');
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
		const design = await mapOf('design');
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
		await page();
		const design = await mapOf('design');
		for (const name of ON) expect(boxOf(design, name).off, name).toBe(false);
		expect(design).not.toContain('off in factory.json');
		// a Workflow with no Steps has its Steps off, and the rest of its loop on
		const research = await mapOf('research');
		const noSteps = boxOf(research, 'No Steps');
		expect(noSteps.off).toBe(true);
		expect(noSteps.states).toEqual(['off in factory.json']);
		expect(boxOf(research, 'Review').off).toBe(false);
		// a repo that turns nothing on: the Preflight, the fixes of the draft and Publish are off
		write({ ...BASE, workflows: { design: { prompt: 'Design it.' } }, defaultWorkflow: 'design' });
		const bare = await mapOf('design');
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
		expect(boxOf(await mapOf('no-workflow'), 'No Steps').off).toBe(true);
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
					expect(boxOf(map, name).off, said).toBe(never.has(stage));
				}
			}
		}
	});

	it('marks the Conflict fix, the Pull-check fix and Publish "under --watch only", on or off, and no other box', async () => {
		const nothingOn = { ...ALL_ON, conflicts: undefined, pullChecks: undefined, publish: false };
		for (const config of [ALL_ON, nothingOn]) {
			write(config);
			const design = await mapOf('design');
			for (const name of ON) {
				expect(boxOf(design, name).states.includes('under --watch only'), name).toBe(
					WATCH.includes(name)
				);
			}
		}
		// off and under --watch: both states, off first
		write({ ...BASE, workflows: { design: { prompt: 'x' } }, defaultWorkflow: 'design' });
		const bare = await mapOf('design');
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
		expect(capsOf(design, 'Review rounds')[0]?.text).toBe('up to 2');
		expect(capsOf(design, 'Feedback round')[0]?.text).toBe(
			'up to 5 per pull request, then only a Go starts another'
		);
		// one dashed return line for each cap, none of them off
		const lines = returnLines(design);
		expect(lines).toEqual({ all: 13, off: 0, heads: 13 });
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
		const design = await mapOf('design');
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
		const bare = await mapOf('design');
		for (const name of ['Conflict fix', 'Pull-check fix', 'Review rounds']) {
			expect(boxOf(bare, name).off, name).toBe(true);
			expect(capsOf(bare, name), name).toHaveLength(2);
		}
		expect(capsOf(bare, 'Review rounds')[0]).toEqual(roundsOf('Back to the Review', 0));
		for (const name of ['Build each Ticket', 'Feedback round']) {
			expect(boxOf(bare, name).off, name).toBe(false);
		}
		// the Ticket, the Feedback round (two), the three boxes that are off (two each), and the Preflight, off by default
		expect(returnLines(bare)).toEqual({ all: 10, off: 7, heads: 10 });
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

	// the person's boxes of a map, the ways in and the exits, in the order they are drawn: no box of the loop has a person's mark
	const decode = (text: string) =>
		text.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
	const personBoxes = (html: string) => {
		const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>'));
		const read = (g: string, cls: string) =>
			decode(all(g, new RegExp(`<tspan class="${cls}"[^>]*>([^<]*)</tspan>`, 'g')).join(' '));
		return [...svg.matchAll(/<g>.*?<\/g>/g)]
			.map((m) => m[0])
			.filter((g) => g.includes('class="wm-person"'))
			.map((g) => ({
				name: read(g, 'wm-way'),
				notes: read(g, 'wm-way-note'),
				causes: read(g, 'wm-way-cause'),
				offCauses: read(g, 'wm-way-cause-off'),
				who: read(g, 'wm-who'),
				marks: (g.match(/class="wm-person"/g) ?? []).length
			}));
	};
	// where a word first comes on the page
	const at = (html: string, word: string) => html.indexOf(word);

	it('draws the Go and a standing Go from a Source before the first stage, and a request for changes at the Feedback round', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		const ways = personBoxes(design);
		const start = ways[0];
		expect(start?.name).toBe('The Go A standing Go');
		expect(start?.notes).toBe(
			'a person puts it on a Feature, entering before the first stage a Source with "go": true gives it, entering before the first stage'
		);
		expect(at(design, 'The Go')).toBeLessThan(at(design, '>Preflight </tspan>'));
		// the request for changes: after the Steps, just before the Feedback round it enters at
		const request = ways[1];
		expect(request?.name).toBe('Request for changes');
		expect(request?.notes).toBe(
			'a trusted request on the draft pull request, entering at the Feedback round'
		);
		expect(at(design, 'Request for changes')).toBeGreaterThan(at(design, '>Polish'));
		expect(at(design, 'Request for changes')).toBeLessThan(at(design, '>Feedback round'));
		// every map has them, a Workflow with no Steps and the "No Workflow" map too
		write({ ...BASE, workflows: { bug: { prompt: 'Fix it.' } } });
		for (const id of ['no-workflow', 'bug']) {
			const own = personBoxes(await mapOf(id));
			const names = own.slice(0, 2).map((w) => w.name);
			expect(names, id).toEqual(['The Go A standing Go', 'Request for changes']);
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

	it('draws a needs info exit and a needs a person exit, each with what leads to it, below the loop', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		const [, , info, person, ...more] = personBoxes(design);
		expect(more).toEqual([]);
		expect(info?.name).toBe('needs info');
		expect(info?.causes).toBe(INFO.join(' '));
		expect(person?.name).toBe('needs a person');
		expect(person?.causes).toBe(PERSON.join(' '));
		// with everything on, no cause is off
		expect(info?.offCauses).toBe('');
		expect(person?.offCauses).toBe('');
		// the exits come after every box of the loop
		expect(at(design, 'needs info')).toBeGreaterThan(at(design, '>Publish'));
		expect(at(design, 'needs a person')).toBeGreaterThan(at(design, 'needs info'));
	});

	it('draws a cause on a stage that is off as off with it', async () => {
		// a repo that turns nothing on, and no Review rounds
		write({ ...BASE, review: { fixRounds: 0 } });
		const none = await mapOf('no-workflow');
		const [, , info, person] = personBoxes(none);
		expect(info?.causes).toBe(INFO.slice(0, 2).join(' '));
		expect(info?.offCauses).toBe(off('Preflight questions'));
		expect(person?.causes).toBe('blocked');
		expect(person?.offCauses).toBe(PERSON.slice(1).map(off).join(' '));
		// each cause is off by the setting of its own box
		write({ ...BASE, pullChecks: { enabled: true }, preflight: { enabled: true } });
		const some = personBoxes(await mapOf('no-workflow'));
		expect(some[2]?.offCauses).toBe('');
		expect(some[3]?.offCauses).toBe(off('out of Conflict fixes'));
		write({ ...BASE, review: { enabled: false } });
		const noReview = personBoxes(await mapOf('no-workflow'));
		expect(noReview[3]?.offCauses).toContain(off('out of Review rounds'));
	});

	it('draws the pause as a note on the loop and not as an exit', async () => {
		write(ALL_ON);
		const design = await mapOf('design');
		const pause = all(design, /<tspan class="wm-pause"[^>]*>([^<]*)<\/tspan>/g).join(' ');
		expect(pause).toMatch(/^Pause: the budget or minutes for the day ran out\./);
		expect(pause).toContain('The run comes back on its own.');
		// it is no person's box, and the exits are the two signals only
		expect(personBoxes(design).some((w) => w.name.includes('Pause'))).toBe(false);
		expect(personBoxes(design).filter((w) => w.name.startsWith('needs'))).toHaveLength(2);
		expect(design).toContain('class="wm-pause-mark"');
		// it comes after the loop and before the exits
		expect(at(design, 'Pause:')).toBeGreaterThan(at(design, '>Publish'));
		expect(at(design, 'Pause:')).toBeLessThan(at(design, 'needs info'));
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
		// the name wraps over two lines of the box, so look for its first
		const noteExit = at(research, 'needs a person: read the');
		expect(noteExit).toBeGreaterThan(at(research, '>Draft pull request'));
		const design = await mapOf('design');
		expect(design).not.toContain('read the note');
		expect(personBoxes(design).filter((w) => w.name.startsWith('needs'))).toHaveLength(2);
	});

	it('gives the ways in and the exits the person mark and words, and no box of the loop', async () => {
		write(ALL_ON);
		await page();
		// two ways in and two exits, and for a note Workflow its own exit too
		const counts = { design: 4, research: 5 };
		const inResearch = ['Preflight', 'Build each Ticket', 'No Steps', 'Review'];
		for (const [id, count] of Object.entries(counts)) {
			const own = await mapOf(id);
			const people = personBoxes(own);
			expect(people, id).toHaveLength(count);
			for (const w of people) {
				expect(w.marks).toBe(1);
				expect(w.who).toBe('A person');
			}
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

	// a box's detail under its map, by the box's name: its `<details>` id and what it says as label and value pairs
	const DETAILS = /<details id="[^"]+"><summary>([^<]*)<\/summary>(.*?)<\/details>/g;
	const MISSING = / ?<strong class="wm-missing">missing<\/strong>/;
	// a Step's settings, in what its Workflow adds, by the Step's name
	const STEP = /<li class="wf-step" id="[^"]+"><h3>([^<]*)<\/h3>(.*?)<\/li>/g;
	const detailOf = (html: string, name: string) => {
		const found = [...html.matchAll(DETAILS), ...html.matchAll(STEP)].find(
			(m) => decode(m[1] ?? '') === name
		);
		if (found === undefined) throw new Error(`no detail ${name}`);
		const pairs = [...(found[2] ?? '').matchAll(/<dt>([^<]*)<\/dt><dd>(.*?)<\/dd>/g)];
		const facts = pairs.map((m): [string, string] => [
			decode(m[1] ?? ''),
			decode((m[2] ?? '').replace(MISSING, ' [missing]'))
		]);
		return { facts: Object.fromEntries(facts) };
	};
	const NONE = 'none, no Session';

	it('opens one <details> per box of the loop beside the map, a Step’s box linking to the Step above, each box to its own', async () => {
		write(ALL_ON);
		const html = await page();
		for (const id of ['design', 'research']) {
			const own = await mapOf(id);
			const list = own.slice(own.indexOf('<ul class="wm-details"'));
			const names = all(list, /<summary>([^<]*)<\/summary>/g);
			const steps = all(own, /<li class="wf-step" id="[^"]+"><h3>([^<]*)<\/h3>/g);
			// the boxes of the loop, in the order the drawing reaches them: the Steps in what the Workflow adds, the others in the list
			expect([...steps, ...names].sort(), id).toEqual([...boxes(own)].sort());
			expect(names, id).toEqual(boxes(own).filter((b) => !steps.includes(b)));
			// a native <details> with a <summary>, so a keyboard opens it
			expect(list.match(/<details /g) ?? []).toHaveLength(names.length);
			expect(list).not.toMatch(/tabindex/);
			// each box's own link in the drawing, in the drawing's order
			const links = all(own, /<a href="#([^"]+)"><rect class="wm-box"/g);
			const opens = all(own, /<(?:details|li class="wf-step") id="([^"]+)"/g);
			expect([...links].sort(), id).toEqual([...opens].sort());
			expect(links).toHaveLength(boxes(own).length);
			expect(new Set(opens).size).toBe(opens.length);
			// a Step's box is drawn heavier, as the part this Workflow adds
			expect(own.match(/<g class="wm-own">/g) ?? []).toHaveLength(steps.length);
			// the ways in and the exits are no boxes of the loop, and link to nothing
			expect(all(own, /<a href="#([^"]+)"/g)).toHaveLength(links.length);
		}
		expect(await mapOf('design')).toContain('<h3>Lint</h3>');
		// following a box's link opens its details, not only shows them
		expect(await mapOf('design')).toMatch(/<script>const openTarget = [^<]*t\.open = true/);
		// no id is another map's anchor or the page's
		const everyId = all(html, /<details id="([^"]+)"/g);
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
			Skills: '/polish, /some-plugin:critique'
		});
		// what the Step leaves out shows as its default
		expect(detailOf(design, 'Polish').facts).toEqual({
			Runs: 'after all Tickets',
			Prompt: 'Tidy up.',
			Until: 'none, one round',
			'Max rounds': 'none, one round',
			Budget: `$${String(LIMITS.ticketUsd)}, a Ticket's`,
			Skills: 'none'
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
		expect(gone['Skills']).toBe('none');
		expect(design.match(/class="wm-missing"/g) ?? []).toHaveLength(1);
		// a file written after the first request shows on the next
		writeFileSync(join(root, 'factory/steps/gone.md'), 'Now here.');
		const written = detailOf(await mapOf('design'), 'Gone').facts;
		expect(written['Prompt']).toBe('@factory/steps/gone.md');
	});

	it('shows the Workflow’s own prompt in the Tickets box’s detail, when it has one', async () => {
		write(ALL_ON);
		await page();
		const research = detailOf(await mapOf('research'), 'Build each Ticket').facts;
		expect(research['Workflow prompt']).toBe('Write a note.');
		// a Workflow with no prompt, and the "No Workflow" map, have none to show
		const design = detailOf(await mapOf('design'), 'Build each Ticket').facts;
		expect(design).not.toHaveProperty('Workflow prompt');
		write(BASE);
		const none = detailOf(await mapOf('no-workflow'), 'Build each Ticket').facts;
		expect(none).not.toHaveProperty('Workflow prompt');
	});

	it('shows every other box’s dollars, minutes, model and effort, at the defaults when factory.json leaves them out', async () => {
		write(CAPS_LEFT_OUT);
		const design = await mapOf('design');
		const DEFAULT = "the Coding agent's own default";
		const session = (usd: number, minutes: number) => ({
			Dollars: `$${String(usd)}`,
			Minutes: `${String(minutes)} minutes`,
			Model: DEFAULT,
			Effort: DEFAULT
		});
		const nothing = {
			Dollars: NONE,
			Minutes: NONE,
			Model: 'none, no Coding agent',
			Effort: 'none, no Coding agent'
		};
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

	it('shows the dollars, minutes, model and effort factory.json sets, a Review’s own over the default', async () => {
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
			Dollars: '$2',
			Minutes: '1 minute',
			Model: 'haiku',
			Effort: 'high'
		});
		expect(of('Pull-check fix')).toMatchObject({ Dollars: '$7', Minutes: '40 minutes' });
		expect(of('Conflict fix')).toMatchObject({ Dollars: '$8', Minutes: '50 minutes' });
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
