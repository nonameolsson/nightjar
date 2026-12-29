import { fromPartial } from '@total-typescript/shoehorn';
import { describe, expect, it } from 'vitest';
import { html } from './html.js';
import type { LoggedSession, LogbookItem, LogbookView, ReviewAxisRun } from './logbook-reader.js';
import type { Decision, Place } from './logbook.js';
import type { ReviewAxis } from './prompt.js';
import type { Building } from './status.js';
import type { OpenIssue } from './status-shape.js';
import { partsOf, runCard, withMerge, type Part } from './ui-logbook-map.js';
import { STYLE } from './ui-style.js';
import { textWidth } from './ui-map.js';

let minute = 0;
const at = () => new Date(Date.UTC(2026, 0, 1, 9, (minute += 1))).toISOString();
const decision = (entry: Decision & Place): LogbookItem => ({
	kind: 'decision',
	entry: { at: at(), feature: '9', ...entry }
});
const session = (over: Partial<LoggedSession> = {}): LogbookItem => ({
	kind: 'session',
	session: {
		id: `s${String(minute)}`,
		at: at(),
		kind: 'build',
		ticket: '1',
		outcome: 'built',
		costUsd: 1,
		durationMs: 60_000,
		transcript: '/dev/null',
		...over
	}
});
const book = (...items: LogbookItem[]): LogbookView => ({ feature: '9', recorded: true, items });
interface Issue {
	readonly file: string;
	readonly problem: string;
	readonly fix: 'agent' | 'person';
}
const issue = (problem: string, fix: 'agent' | 'person' = 'agent'): Issue => ({
	file: 'src/a.ts',
	problem,
	fix
});
const axis = (a: ReviewAxis, issues: Issue[]): ReviewAxisRun => {
	const verdict = issues.length === 0 ? 'approve' : 'changes';
	return {
		axis: a,
		sessions: [
			{
				id: `${a}-${String(minute)}`,
				at: at(),
				kind: 'review',
				ticket: null,
				outcome: verdict,
				costUsd: 0.5,
				durationMs: 60_000,
				transcript: '/dev/null',
				axis: a
			}
		],
		skipped: false,
		entry: {
			at: at(),
			feature: '9',
			kind: 'review',
			axis: a,
			verdict,
			summary: null,
			issues: issues.map((i) => ({ ...i, axis: a }))
		}
	};
};
const pass = (standards: Issue[], spec: Issue[]): LogbookItem => ({
	kind: 'review',
	review: { at: at(), axes: [axis('standards', standards), axis('spec', spec)] }
});
const fix = (round: number, end: 'fixed' | 'thrownAway' = 'fixed'): LogbookItem[] => [
	session({ kind: 'reviewRound', ticket: null, outcome: 'fixed', costUsd: 2 }),
	decision({
		kind: 'reviewRound',
		round,
		end,
		declined: [],
		...(end === 'fixed' ? { commit: `c${String(round)}` } : { why: 'the check stayed red.' })
	})
];
const built = (ticket = '1') => [
	decision({ kind: 'ticketStarted', ticket }),
	session({ ticket }),
	decision({ kind: 'ticketBuilt', commit: 'abc', ticket })
];
// the run's `review.fixRounds` as its `buildStarted` records it (2, so three rounds); null for an older Logbook that records none
const started = (rounds: number | null = 2) =>
	decision({
		kind: 'buildStarted',
		by: 'go',
		branch: 'nightjar/9',
		workflow: null,
		...(rounds === null ? {} : { reviewFixRounds: rounds })
	});
const opened = () =>
	decision({ kind: 'pullOpened', url: 'https://example.test/pull/9', created: true });
const OPEN: readonly OpenIssue[] = [
	{ axis: 'standards', text: 'It escapes twice.', path: 'src/a.ts', fix: 'agent' },
	{ axis: 'spec', text: 'Pick a cache size.', path: 'src/a.ts', fix: 'person' }
];
const handed = (rounds: { used: number; limit: number }, open: number) =>
	decision({
		kind: 'handed',
		to: 'human',
		why: 'its Review still asks for changes',
		cause: 'review',
		rounds,
		open: OPEN.slice(0, open)
	});
const card = (parts: readonly Part[]) => runCard(parts, () => html``);

// The Review approved in round 2: the first round asked for one change, fix 1 took it on
const approvedIn2 = () =>
	book(
		started(),
		...built(),
		pass([issue('It escapes twice.')], []),
		...fix(1),
		pass([], []),
		opened()
	);
// three rounds that kept asking, a person's issue among them, then the run handed it back
const ranOut = () => {
	const settle = issue('Pick a cache size.', 'person');
	const stays = issue('It escapes twice.');
	return book(
		started(),
		...built(),
		pass([stays], [settle]),
		...fix(1),
		pass([stays, issue('Name it once.')], [settle]),
		...fix(2),
		pass([stays], [settle]),
		opened(),
		handed({ used: 2, limit: 2 }, 2)
	);
};
// fix 1 was thrown away: its check stayed red
const fixFailed = () =>
	book(
		started(),
		...built(),
		pass([issue('It escapes twice.')], []),
		...fix(1, 'thrownAway'),
		opened(),
		decision({
			kind: 'handed',
			to: 'human',
			why: 'its Review round 1 was thrown away',
			cause: 'review',
			rounds: { used: 1, limit: 3 }
		})
	);
// an acceptance criterion the Spec axis found nothing to show, as src/prompt.ts makes it an issue
const UNVERIFIED: Issue = {
	file: '#1',
	problem:
		'Acceptance criterion of #1 is unverified, nothing in the diff or the specs shows it: "it saves". Add or change the test, or the code, that shows it, and name it.',
	fix: 'agent'
};
// round 1 asked about a criterion, fix 1 ran, and round 2 still finds it unverified, with a person's issue beside it
const criteria = () =>
	book(
		started(),
		...built(),
		pass([], [UNVERIFIED]),
		...fix(1),
		pass([], [issue('Pick a cache size.', 'person'), UNVERIFIED]),
		opened()
	);

describe('the Review drawn as one part with a column per round', () => {
	it('draws approved in round 2: two rounds, the fix between them, approved in the header, and the draft opened', () => {
		const c = card(partsOf(approvedIn2(), null, 2));
		expect(c).toContain(
			'<g class="lb-is-done lb-review"><a href="#part-3" data-box="part-3"><title>Review</title>'
		);
		expect(c.match(/<g class="wm-col[^"]*" data-round="\d+"/g)).toEqual([
			'<g class="wm-col" data-round="1"',
			'<g class="wm-col wm-latest" data-round="2"'
		]);
		expect(c).toContain('>Round 1 of 3</text>');
		expect(c).toContain('>approved in round 2</tspan>');
		expect(c).toMatch(
			/<g class="wm-fix wm-fix-done" data-fix="1"[^>]*>[^]*?>fix 1<\/text>[^]*?>took 1<\/text>/
		);
		// the chip never says fixed: the next round does
		expect(c).not.toMatch(/>fixed</);
		// the rounds after the end are not drawn
		expect(c).not.toContain('wm-slot');
		expect(c).toMatch(/<tspan class="wm-who" x="[\d.]+" y="[\d.]+">opened <\/tspan>/);
		// the Review's Sessions and cost: two rounds of two axes, and the fix
		expect(c).toContain('>5 Sessions · $4.00</text>');
	});

	it('draws three rounds handed back: amber, round 3 of 3 asked again, and the draft opened as the person’s move', () => {
		const parts = partsOf(ranOut(), null);
		const c = card(parts);
		expect(c).toContain('<g class="lb-is-handed lb-review">');
		expect(c.match(/data-round="\d+"/g)).toHaveLength(3);
		expect(c.match(/<g class="wm-fix wm-fix-done"/g)).toHaveLength(2);
		// the person's move leads the header, as the First Line Says What You Must Do Rule has it, and the reason follows
		expect(c.replace(/<\/tspan><tspan[^>]*>/g, ' ')).toContain(
			'Handed back: your move. Round 3 of 3 asked again.'
		);
		const draft = parts.find((p) => p.kind === 'pull');
		expect(draft).toMatchObject({
			state: 'handed',
			said: 'opened: your move',
			also: '2 issues Still open'
		});
		expect(c).toContain('>opened: your move </tspan>');
		expect(c).toContain('<tspan class="wm-who wm-also"');
		expect(c).toContain('>2 issues Still open </tspan>');
		// once the pull request merged, the draft is no longer the person's move
		const merged = withMerge(parts, { url: 'https://example.test/pull/9', at: at() });
		expect(merged.find((p) => p.kind === 'pull')).toMatchObject({ state: 'done', said: 'opened' });
		expect(merged.find((p) => p.kind === 'pull')?.also).toBeUndefined();
	});

	it('gives each round the height of its own rows, and the latest round, which shows its issues, the room for them', () => {
		const c = card(partsOf(ranOut(), null));
		const rounds = [
			...c.matchAll(/<rect class="wm-round" [^>]*width="([\d.]+)" height="([\d.]+)"/g)
		].map((m) => ({ w: Number(m[1]), h: Number(m[2]) }));
		expect(rounds).toHaveLength(3);
		// the earlier rounds show their two rows only: as tall and as wide as each other, and no taller than the latest
		expect(rounds[0]).toEqual(rounds[1]);
		expect(rounds[2]?.h).toBeGreaterThan(rounds[0]?.h ?? 0);
		expect(rounds[2]?.w).toBeGreaterThanOrEqual(rounds[0]?.w ?? 0);
		expect(rounds[2]?.w).toBeLessThanOrEqual(264);
	});

	it('draws a failed fix with Fault’s cross and failed, ends the Review handed back, and draws no round after it', () => {
		const c = card(partsOf(fixFailed(), null));
		expect(c).toContain('<g class="lb-is-handed lb-review">');
		expect(c).toMatch(
			/<g class="wm-fix wm-fix-failed" data-fix="1"[^>]*>[^]*?<circle class="lb-failed"[^]*?<path class="lb-cross"[^]*?>failed<\/text>/
		);
		expect(c.replace(/<\/tspan><tspan[^>]*>/g, ' ')).toContain(
			'Handed back: your move. Fix 1 failed: the check stayed red.'
		);
		expect(c.match(/data-round="\d+"/g)).toHaveLength(1);
		expect(c).not.toContain('wm-slot');
		expect(c).toContain('>opened: your move </tspan>');
	});

	it('never puts the amber diamond on an issue a Session can fix, and always on a person’s', () => {
		for (const c of [ranOut(), approvedIn2(), fixFailed()].map((b) => card(partsOf(b, null, 2)))) {
			for (const row of c.match(/<g class="wm-axis"[^]*?<\/g>/g) ?? []) {
				const diamond = row.includes('class="lb-yours"');
				expect(diamond, row).toBe(row.includes('data-mark="yours"'));
				if (diamond) expect(row).toMatch(/>(\d+ )?yours( \+ \d+ issues?)?<\/text>/);
			}
			for (const line of c.match(/<g class="wm-iss"[^]*?<\/g>/g) ?? []) {
				const person = line.includes('data-fix="person"');
				expect(line.includes('class="lb-yours"'), line).toBe(person);
				expect(line.includes('class="lb-loop"'), line).toBe(!person);
			}
		}
		const c = card(partsOf(ranOut(), null));
		// the latest round shows its issues, each by who clears it; an earlier round shows only its rows
		expect(c.match(/<g class="wm-iss" data-fix="person">/g)).toHaveLength(1);
		expect(c.match(/<g class="wm-iss" data-fix="agent">/g)).toHaveLength(1);
		expect(c).toMatch(/data-axis="standards" data-mark="loop">[^]*?>1 issue<\/text>/);
		expect(c).toMatch(/data-axis="spec" data-mark="yours">[^]*?>yours<\/text>/);
	});

	it('shows a criterion that is not met as an issue of its own, not counted as unverified', () => {
		const unmet: Issue = {
			file: '#1',
			problem: 'Acceptance criterion of #1 is not met: "it saves".',
			fix: 'agent'
		};
		const c = card(partsOf(book(started(), ...built(), pass([], [unmet])), null, 2));
		expect(c).not.toContain('criterion unverified');
		expect(c).toContain('is not met');
	});

	it('counts Spec’s unverified criteria in one line under its row in the latest round, not as issues of their own', () => {
		const c = card(partsOf(criteria(), null, 2));
		const latest = c.slice(c.indexOf('<g class="wm-col wm-latest"'), c.indexOf('</svg>'));
		const spec = latest.slice(latest.indexOf('data-axis="spec"'));
		// the line under Spec, with the grey loop a fix takes it on with; a person's issue stays one of its own
		expect(spec).toMatch(
			/<g class="wm-iss wm-crit" data-fix="agent"><g class="lb-loopmark">[^]*?>1 criterion unverified<\/text><\/g>/
		);
		expect(spec).toContain('>Pick a cache size.</tspan>');
		expect(spec).not.toContain('Acceptance criterion of');
		// the row's word still counts every issue the axis asked about
		expect(spec).toMatch(/data-axis="spec" data-mark="yours">[^]*?>yours \+ 1 issue<\/text>/);
		// two criteria read as a plural; an earlier round shows none of its issues, criteria included
		expect(
			card(partsOf(book(started(), ...built(), pass([], [UNVERIFIED, UNVERIFIED])), null, 2))
		).toContain('>2 criteria unverified</text>');
		const earlier = c.slice(
			c.indexOf('<g class="wm-col"'),
			c.indexOf('<g class="wm-col wm-latest"')
		);
		expect(earlier).not.toContain('unverified');
	});

	it('rings the Review in flight, turns its Building mark once, and draws the rounds still to run as dashed slots', () => {
		const reading = fromPartial<Building>({
			kind: 'building',
			ticket: null,
			step: 'review',
			round: null,
			rounds: null,
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const second = book(started(), ...built(), pass([issue('It escapes twice.')], []), ...fix(1));
		const c = card(partsOf(second, reading, 2));
		expect(c).toContain('<g class="lb-is-live lb-now lb-review">');
		expect(c).toMatch(
			/<g class="lb-is-live lb-now lb-review"><a [^>]*><title>Review<\/title><rect class="wm-run"/
		);
		expect(c).toContain('>reading round 2 of 3</tspan>');
		// only the header's Building mark turns: the reading axes show it still, so one part in flight says "reading" with one motion
		expect(c.match(/<circle class="lb-turn"/g)).toHaveLength(1);
		expect(c.match(/<path class="lb-live-half"/g)?.length).toBeGreaterThanOrEqual(2);
		expect(c).toContain('>Round 3 of 3</text>');
		expect(c).toContain('>only if round 2 asks</text>');
		expect(c).toMatch(/so far, 1 running<\/text>/);
		// a fix running: its chip says so, and the round after it runs after it
		const fixing = fromPartial<Building>({
			kind: 'building',
			ticket: null,
			step: 'reviewRound',
			round: 1,
			rounds: 2,
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const f = card(partsOf(book(started(), ...built(), pass([issue('x')], [])), fixing));
		expect(f).toMatch(/<g class="wm-fix wm-fix-running" data-fix="1"[^>]*>[^]*?>running<\/text>/);
		expect(f).toContain('>runs after fix 1</text>');
		expect(f).toContain('>fix 1 running</tspan>');
	});

	it('draws the Review ahead, dashed, with the rounds it may run, while the Tickets build', () => {
		const ticket = fromPartial<Building>({
			kind: 'building',
			ticket: '2',
			step: 'build',
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const parts = partsOf(book(started(), ...built()), ticket, 2);
		expect(parts.map((p) => [p.name, p.state, p.said])).toEqual([
			['Start', 'neutral', 'started'],
			['Ticket #1', 'done', 'built'],
			['Ticket #2', 'live', 'building now'],
			['Review', 'neutral', 'up to 3 rounds']
		]);
		const c = card(parts);
		expect(c).toContain('<g class="lb-is-neutral lb-ahead"><a href="#part-4"');
		expect(c).toContain('>not run yet</tspan>');
		expect(c).toContain('The Review has not run yet.');
		// the Tickets do not fold while one builds
		expect(c).not.toContain('lb-fold');
		// the run's own record wins over factory.json's now
		expect(
			partsOf(book(started(4), ...built()), ticket, 2).find((p) => p.kind === 'review')?.said
		).toBe('up to 5 rounds');
		// with no limit known (none recorded, none from factory.json) the map forecasts nothing
		expect(partsOf(book(started(null), ...built()), ticket).map((p) => p.name)).not.toContain(
			'Review'
		);
	});

	it('keeps every word inside its box and its round’s column', () => {
		const reading = fromPartial<Building>({
			kind: 'building',
			ticket: null,
			step: 'review',
			round: null,
			rounds: null,
			startedAt: '2026-01-01T10:00:00.000Z'
		});
		const long = issue(
			'The callback writes the access token to the log on every sign-in, which a support person can read',
			'person'
		);
		const cards = [
			card(partsOf(approvedIn2(), null, 2)),
			card(partsOf(criteria(), null, 2)),
			card(partsOf(ranOut(), null)),
			card(partsOf(fixFailed(), null)),
			card(
				partsOf(
					book(started(), ...built(), ...built('2'), pass([long, issue('x'), issue('y')], [long])),
					reading,
					4
				)
			),
			card(
				partsOf(
					book(
						decision({ kind: 'review', verdict: 'changes', summary: null, issues: [] }),
						handed({ used: 3, limit: 3 }, 2)
					),
					null
				)
			)
		];
		for (const c of cards) {
			const svg = c.slice(c.indexOf('<svg class="wm-svg"'), c.indexOf('</svg>'));
			// each part's group: its box, and the words in it
			for (const group of svg.split(/<g class="lb-is-/).slice(1)) {
				const box =
					/<rect class="wm-box" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(
						group
					);
				expect(box, group).not.toBeNull();
				const [x, y, w, h] = (box?.slice(1) ?? []).map(Number);
				for (const t of words(group)) {
					expect(t.left, `${t.text} in ${group.slice(0, 80)}`).toBeGreaterThanOrEqual(
						(x ?? 0) - 0.5
					);
					expect(t.right, t.text).toBeLessThanOrEqual((x ?? 0) + (w ?? 0) + 0.5);
					expect(t.y, t.text).toBeLessThanOrEqual((y ?? 0) + (h ?? 0));
				}
				// each round's words inside its column
				for (const col of group.split('<g class="wm-col').slice(1)) {
					const own = col.split('<g class="wm-fix')[0] ?? '';
					const rect =
						/<rect class="wm-(?:round|slot-box)" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(
							own
						);
					const [cx, cy, cw, ch] = (rect?.slice(1) ?? []).map(Number);
					for (const t of words(own)) {
						expect(t.left, t.text).toBeGreaterThanOrEqual((cx ?? 0) - 0.5);
						expect(t.right, t.text).toBeLessThanOrEqual((cx ?? 0) + (cw ?? 0) + 0.5);
						expect(t.y, t.text).toBeLessThanOrEqual((cy ?? 0) + (ch ?? 0));
					}
				}
			}
		}
	});

	it('keeps the map’s words at 12px or more, and turns the Building mark only without reduced motion', () => {
		const sizes = [
			...STYLE.matchAll(/^\.wm-[\w-]+[^{]*\{[^}]*font: (?:\d+ )?var\(--text-(\w+)\)/gm)
		].map((m) => m[1]);
		expect(sizes.length).toBeGreaterThan(0);
		for (const size of sizes) expect(['xs', 'base']).toContain(size);
		const turn = STYLE.split('\n').find((l) => l.startsWith('.wm-svg .lb-turn {')) ?? '';
		expect(turn).toContain('animation: lb-turn 1.6s linear infinite');
		const still = STYLE.split('@media (prefers-reduced-motion: reduce)')[1] ?? '';
		expect(still).toContain('.wm-svg .lb-turn { animation: none; }');
	});
});

// Each word drawn in a piece of the map: where it starts and ends, measured as the map measures it (13px for a name, 12px for the rest, bold where the stylesheet may set it in weight)
function words(svg: string): { text: string; left: number; right: number; y: number }[] {
	const found: { text: string; left: number; right: number; y: number }[] = [];
	const boldClass = /wm-name|wm-who|wm-rnd|lb-w-ok|lb-w-ask|wm-pill-t/;
	for (const m of svg.matchAll(/<text([^>]*)>([^]*?)<\/text>/g)) {
		const attrs = m[1] ?? '';
		const body = m[2] ?? '';
		const spans = [...body.matchAll(/<tspan([^>]*)>([^<]*)<\/tspan>/g)].map((s) => ({
			attrs: `${attrs} ${s[1] ?? ''}`,
			text: s[2] ?? ''
		}));
		for (const { attrs: a, text } of spans.length > 0 ? spans : [{ attrs, text: body }]) {
			const cls = /class="([^"]*)"/.exec(a)?.[1] ?? '';
			const x = Number(/ x="([\d.]+)"/.exec(a)?.[1]);
			const y = Number(/ y="([\d.]+)"/.exec(a)?.[1]);
			const shown = text.replace(/&#39;/g, "'").replace(/&#38;/g, '&').trim();
			const width = textWidth(shown, cls.includes('wm-name') ? 13 : 12, boldClass.test(cls));
			const anchor = /text-anchor="(\w+)"/.exec(a)?.[1];
			const left = anchor === 'end' ? x - width : anchor === 'middle' ? x - width / 2 : x;
			found.push({ text: shown, left, right: left + width, y });
		}
	}
	return found;
}
