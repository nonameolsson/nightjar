// PROTOTYPE, throwaway (see the prototype skill): what a Survey tab in `nightjar ui` could look like (#684). Four variants on `/#survey`, switched by `?variant=A|B|C|D` (D, B's cards under A's scatter, is the pick) and the floating bar (← → keys).
// The rule all three keep: Nightjar draws every figure from the measures it took from git; the Session's words (titles, why, Tickets) are only ever text, escaped.
// Reads `.factory/survey.json`, which only `npm run ui:dev -- survey` writes; no file, no tab content.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { escape, html, joinHtml, type Html } from './html.js';

// What Nightjar measured, from git alone
export type SurveyFile = {
	readonly path: string;
	readonly lines: number;
	readonly changes: number; // commits that touched it in the window
	readonly features: number; // Features whose branches touched it
	readonly tested: boolean; // some test file names it
};
export type SurveyPair = { readonly a: string; readonly b: string; readonly together: number };
// What the Session wrote: untrusted words
export type SurveyCandidate = {
	readonly title: string;
	readonly kind: string;
	readonly files: readonly string[];
	readonly why: string;
	readonly keeps: string | null; // the ADR it keeps, or names as no longer holding
	readonly tickets: readonly string[];
};
export type Survey = {
	readonly at: string;
	readonly path: string | null;
	readonly days: number;
	readonly costUsd: number;
	readonly summary: string;
	readonly files: readonly SurveyFile[];
	readonly pairs: readonly SurveyPair[];
	readonly candidates: readonly SurveyCandidate[];
};

export function readSurvey(root: string): Survey | null {
	const file = join(root, '.factory', 'survey.json');
	if (!existsSync(file)) return null;
	const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
	// PROTOTYPE: a real reader goes through a zod schema
	return parsed as Survey;
}

const t = (s: string) => escape(s);
const fileOf = (s: Survey, path: string) => s.files.find((f) => f.path === path);
const pairsOf = (s: Survey, path: string) =>
	s.pairs.filter((p) => p.a === path || p.b === path).toSorted((x, y) => y.together - x.together);
const rankOf = (s: Survey, path: string) => s.candidates.findIndex((c) => c.files.includes(path));
const base = (path: string) => path.split('/').at(-1) ?? path;

// The Survey's head, shared by every variant: what was read, when, for how much
function head(s: Survey, title: Html): Html {
	const scope = s.path === null ? html`the whole repo` : html`<code>${t(s.path)}</code>`;
	return html`<div class="shead"><h2>${title}</h2><p class="smeta">Survey of ${scope}, last ${s.days} days of git · ${t(new Date(s.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }))} · $${t(s.costUsd.toFixed(2))} · ${s.files.length} files measured, ${s.candidates.length} candidates</p></div>`;
}

// The one action: the prototype makes nothing; the page script says what the real button would do
const make = (rank: number, primary = false) =>
	html`<button type="button" class="smake${primary ? ' primary' : ''}" data-proto-make="${rank + 1}">Make this the Feature</button>`;

const tested = (f: SurveyFile | undefined) =>
	f === undefined ? html`` : f.tested ? html`` : html`<span class="snotest">no tests</span>`;

// ---- The scatter: lines against changes, drawn here from the measures ----
function scatter(s: Survey, w = 760, h = 380): Html {
	const pad = { l: 52, r: 20, t: 16, b: 40 };
	const maxLines = Math.max(...s.files.map((f) => f.lines));
	const maxChanges = Math.max(...s.files.map((f) => f.changes));
	const lx = (n: number) =>
		pad.l +
		((Math.log10(Math.max(n, 10)) - 1) / (Math.log10(maxLines * 1.2) - 1)) * (w - pad.l - pad.r);
	const ly = (n: number) => h - pad.b - (n / (maxChanges * 1.1)) * (h - pad.t - pad.b);
	const medLines =
		s.files.map((f) => f.lines).toSorted((a, b) => a - b)[Math.floor(s.files.length / 2)] ?? 0;
	const medChanges =
		s.files.map((f) => f.changes).toSorted((a, b) => a - b)[Math.floor(s.files.length / 2)] ?? 0;
	const ticks = [10, 100, 1000].filter((n) => n < maxLines * 1.2);
	const axes = html`<line class="ax" x1="${pad.l}" y1="${h - pad.b}" x2="${w - pad.r}" y2="${h - pad.b}"/><line class="ax" x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${h - pad.b}"/>
${joinHtml(ticks.map((n) => html`<text class="tk" x="${lx(n)}" y="${h - pad.b + 16}" text-anchor="middle">${n}</text>`))}
${joinHtml([0, Math.round(maxChanges / 2), maxChanges].map((n) => html`<text class="tk" x="${pad.l - 8}" y="${ly(n) + 4}" text-anchor="end">${n}</text>`))}
<text class="al" x="${(w + pad.l) / 2}" y="${h - 6}" text-anchor="middle">Lines (log)</text>
<text class="al" x="14" y="${(h - pad.b + pad.t) / 2}" text-anchor="middle" transform="rotate(-90 14 ${(h - pad.b + pad.t) / 2})">Commits, last ${s.days} days</text>
<line class="med" x1="${lx(medLines)}" y1="${pad.t}" x2="${lx(medLines)}" y2="${h - pad.b}"/><line class="med" x1="${pad.l}" y1="${ly(medChanges)}" x2="${w - pad.r}" y2="${ly(medChanges)}"/>
<text class="ql" x="${w - pad.r - 4}" y="${pad.t + 12}" text-anchor="end">large and busy</text>`;
	const dots = joinHtml(
		s.files
			.toSorted((a, b) => rankOf(s, b.path) - rankOf(s, a.path))
			.map((f) => {
				const r = rankOf(s, f.path);
				const x = lx(f.lines);
				const y = ly(f.changes);
				const label =
					r < 0
						? html``
						: html`<text class="rk" x="${x + 8}" y="${y - 6}" data-proto-goto="${r + 1}">${r + 1}</text>`;
				return html`<g class="dot${r >= 0 ? ' cand' : ''}${f.tested ? '' : ' untested'}"><circle cx="${x}" cy="${y}" r="${r >= 0 ? 5.5 : 3.5}"><title>${t(f.path)}: ${f.lines} lines, ${f.changes} commits${f.tested ? '' : ', no tests'}</title></circle>${label}</g>`;
			})
	);
	return html`<figure class="sscatter"><svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Each file by its lines and its commits; the numbered dots are the candidates">${axes}${dots}</svg><figcaption><span class="lg"><i class="d"></i>tested</span><span class="lg"><i class="d u"></i>no test names it</span><span class="lg"><i class="d c"></i>candidate, by rank</span></figcaption></figure>`;
}

// A bar Nightjar draws for a measure, its share of the largest
const meter = (n: number, max: number, label: Html) =>
	html`<span class="smeter"><span class="track"><span class="fill" style="width:${Math.round((n / max) * 100)}%"></span></span><span class="v">${label}</span></span>`;

// ---- A: the map first. The scatter leads; the ranked candidates are a short list under it ----
function variantA(s: Survey): Html {
	const rows = joinHtml(
		s.candidates.map(
			(c, i) =>
				html`<li${i === 0 ? ' class="top"' : ''}><span class="n">${i + 1}</span><div><b>${t(c.title)}</b> <span class="kind">${t(c.kind)}</span><p>${t(c.why)}</p><p class="files">${joinHtml(
					c.files.map((f) => html`<code>${t(f)}</code>${tested(fileOf(s, f))}`),
					html` `
				)}</p></div>${make(i, i === 0)}</li>`
		)
	);
	return html`<section data-variant="A">${head(s, html`Survey`)}<p class="ssum">${t(s.summary)}</p>${scatter(s)}<h3>Candidates, ranked by the Session</h3><ol class="sa-list">${rows}</ol></section>`;
}

// ---- B: the candidates first. Each is a row with its own evidence drawn beside it; the raw measures are tables at the end ----
function variantB(s: Survey, key: 'B' | 'D' = 'B'): Html {
	const maxLines = Math.max(...s.files.map((f) => f.lines));
	const maxChanges = Math.max(...s.files.map((f) => f.changes));
	const maxTogether = Math.max(...s.pairs.map((p) => p.together));
	const evidence = (c: SurveyCandidate) =>
		joinHtml(
			c.files.map((path) => {
				const f = fileOf(s, path);
				const p = pairsOf(s, path)[0];
				return f === undefined
					? html``
					: html`<tr><th><code>${t(path)}</code> ${tested(f)}</th><td>${meter(f.lines, maxLines, html`${f.lines} lines`)}</td><td>${meter(f.changes, maxChanges, html`${f.changes} commits`)}</td><td>${f.features} Features</td><td>${p === undefined ? html`` : html`with <code>${t(base(p.a === path ? p.b : p.a))}</code> ${p.together}×`}</td></tr>`;
			})
		);
	const rows = joinHtml(
		s.candidates.map(
			(c, i) =>
				html`<article class="sb-card${i === 0 ? ' top' : ''}" id="cand-${key}-${i + 1}"><header><span class="n">${i + 1}</span><h3>${t(c.title)}</h3><span class="kind">${t(c.kind)}</span>${make(i, i === 0)}</header><p>${t(c.why)}</p>${c.keeps === null ? html`` : html`<p class="keeps">${t(c.keeps)}</p>`}<table class="sev"><thead><tr><th>File</th><th>Size</th><th>Churn</th><th>Touched by</th><th>Changes most with</th></tr></thead><tbody>${evidence(c)}</tbody></table><details><summary>${c.tickets.length} ${c.tickets.length === 1 ? 'Ticket' : 'Tickets'} it would be sliced into</summary><ol>${joinHtml(c.tickets.map((x) => html`<li>${t(x)}</li>`))}</ol></details></article>`
		)
	);
	const hot = s.files.toSorted((a, b) => b.lines * b.changes - a.lines * a.changes).slice(0, 8);
	const pairs = s.pairs.toSorted((a, b) => b.together - a.together).slice(0, 6);
	const untested = s.files.filter((f) => !f.tested).toSorted((a, b) => b.changes - a.changes);
	const measures = html`<h3 class="sb-m">The measures</h3><div class="sb-grid">
<div><h4>Large and busy</h4><table class="sm"><tbody>${joinHtml(hot.map((f) => html`<tr><td><code>${t(f.path)}</code></td><td>${f.lines}</td><td>${f.changes}×</td></tr>`))}</tbody></table></div>
<div><h4>Change together</h4><table class="sm"><tbody>${joinHtml(pairs.map((p) => html`<tr><td><code>${t(base(p.a))}</code> + <code>${t(base(p.b))}</code></td><td>${meter(p.together, maxTogether, html`${p.together}×`)}</td></tr>`))}</tbody></table></div>
<div><h4>No test names them</h4><table class="sm"><tbody>${joinHtml(untested.map((f) => html`<tr><td><code>${t(f.path)}</code></td><td>${f.changes}×</td></tr>`))}</tbody></table></div>
</div>`;
	// D, the pick: A's scatter heads B's cards; a candidate's number on the scatter scrolls to its card
	return html`<section data-variant="${key}">${head(s, html`Survey`)}<p class="ssum">${t(s.summary)}</p>${key === 'D' ? scatter(s) : html``}${key === 'D' ? html`<h3>Candidates, ranked by the Session</h3>` : html``}${rows}${measures}</section>`;
}

// ---- C: the report as a document. The top candidate is the Feature it would write, in full; a co-change grid; the rest one line each ----
function variantC(s: Survey): Html {
	const [top, ...rest] = s.candidates;
	if (top === undefined)
		return html`<section data-variant="C">${head(s, html`Survey`)}<p>Nothing worth a Feature.</p></section>`;
	// the grid: the files of the most pairs, each cell shaded by how often the two changed together
	const counted = new Map<string, number>();
	for (const p of s.pairs) {
		counted.set(p.a, (counted.get(p.a) ?? 0) + p.together);
		counted.set(p.b, (counted.get(p.b) ?? 0) + p.together);
	}
	const axis = [...counted.entries()]
		.toSorted((a, b) => b[1] - a[1])
		.slice(0, 7)
		.map(([f]) => f);
	const maxTogether = Math.max(...s.pairs.map((p) => p.together));
	const cell = (a: string, b: string) => {
		if (a === b) return html`<td class="self"></td>`;
		const p = s.pairs.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
		const n = p?.together ?? 0;
		return html`<td style="--k:${Math.round((n / maxTogether) * 100)}%" title="${t(base(a))} and ${t(base(b))}: ${n} commits together">${n === 0 ? html`` : html`${n}`}</td>`;
	};
	const grid = html`<table class="sgrid"><thead><tr><th></th>${joinHtml(axis.map((f) => html`<th scope="col"><span>${t(base(f))}</span></th>`))}</tr></thead><tbody>${joinHtml(axis.map((a) => html`<tr><th scope="row"><code>${t(base(a))}</code>${tested(fileOf(s, a))}</th>${joinHtml(axis.map((b) => cell(a, b)))}</tr>`))}</tbody></table>`;
	const facts = joinHtml(
		top.files.map((path) => {
			const f = fileOf(s, path);
			return f === undefined
				? html``
				: html`<li><code>${t(path)}</code>: ${f.lines} lines, ${f.changes} commits, touched by ${f.features} Features${f.tested ? html`` : html`, <span class="snotest">no test names it</span>`}</li>`;
		})
	);
	return html`<section data-variant="C"><article class="sc-doc">${head(s, html`Survey report`)}
<p class="ssum">${t(s.summary)}</p>
<div class="sc-top"><p class="eyebrow">The Feature it proposes</p><h3>${t(top.title)}</h3><p>${t(top.why)}</p>
<h4>Evidence (measured by Nightjar)</h4><ul>${facts}</ul>
${top.keeps === null ? html`` : html`<h4>Decisions</h4><p>${t(top.keeps)}</p>`}
<h4>Tickets</h4><ol>${joinHtml(top.tickets.map((x) => html`<li>${t(x)}</li>`))}</ol>
<div class="sc-acts">${make(0, true)}<span class="hint">Made with no Signal: you read it and give the Go.</span></div></div>
<h4>Files that change together</h4><p class="hint">Commits in the last ${s.days} days that touched both files.</p>${grid}
<h4>The other candidates</h4><ol class="sc-rest" start="2">${joinHtml(rest.map((c, i) => html`<li><b>${t(c.title)}</b>: ${t(c.why.split('. ')[0] ?? c.why)}. ${make(i + 1)}</li>`))}</ol>
</article></section>`;
}

export function surveyPrototypeTab(root: string): Html {
	const s = readSurvey(root);
	if (s === null)
		return html`<div class="survey"><p class="hint">No Survey yet. Run <code>npm run ui:dev -- survey</code>.</p></div>`;
	return html`<div class="survey">${variantA(s)}${variantB(s)}${variantC(s)}${variantB(s, 'D')}<div class="proto-bar" aria-label="Prototype variants"><button type="button" data-proto-step="-1" aria-label="Previous variant">←</button><span data-proto-label>A</span><button type="button" data-proto-step="1" aria-label="Next variant">→</button></div><p class="proto-note" role="status" hidden></p></div>`;
}
// its CSS sits in src/ui-style.ts, the page's one stylesheet, under PROTOTYPE
