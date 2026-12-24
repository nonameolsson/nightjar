// The Survey tab of `nightjar ui` (`/#survey`): the newest Survey's file, `.factory/plans/survey-<date>.json`, drawn as a head of what was surveyed and the Session's summary, a scatter of every measured file by its lines and its commits, a card per candidate in the Session's order, and the measures as tables. Nightjar draws every figure, from the file's measures; the Session wrote only words, and each reaches the page through `escape` (docs/adr/0032). The scatter is SVG drawn here, so it shows without the page's script. Each card ends in Make this the Feature (src/ui-survey-make.ts), or the Feature it made, or why the page cannot make one.
import { browserScript, joinScripts, serverValues } from './browser-script.js';
import { readFeatureFile } from './feature-file.js';
import { escape, html, joinHtml, type Html } from './html.js';
import type { SurveyCandidate } from './prompt.js';
import { why } from './say.js';
import { madeOf, surveyFile, type SurveyFile, type SurveyRead } from './survey-file.js';
import { SURVEY_TOP } from './survey-measures.js';
import { idHtml, NO_LINKS, type Links } from './ui-links.js';
import {
	candidateKey,
	MAKE_WORDS,
	noPresses,
	SURVEY_MAKE_PATH,
	type MakePresses
} from './ui-survey-make.js';
import { dollars } from './view-text.js';

type Measure = SurveyFile['perFile'][number];
type Pair = SurveyFile['together'][number];

const code = (text: string) => html`<code>${escape(text)}</code>`;
const plural = (n: number, one: string, many = `${one}s`): Html =>
	html`${n} ${escape(n === 1 ? one : many)}`;
const percent = (share: number): Html => html`${Math.round(share * 100)}%`;

// A candidate's card's id, which its numbers on the scatter link to.
export const cardId = (rank: number): Html => html`survey-${rank}`;

// The middle of the values, or the mean of the two middle ones; null for none.
export function median(values: readonly number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1
		? (sorted[mid] ?? 0)
		: ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

// A median as the page says it: whole where it is, else to one place.
const medianText = (n: number): Html => html`${Math.round(n * 10) / 10}`;

// When the Session answered, as the page says a time; the file's own words where they are not a time.
function when(at: string): Html {
	const t = Date.parse(at);
	if (Number.isNaN(t)) return escape(at);
	return escape(
		new Date(t).toLocaleString('en-US', {
			year: 'numeric',
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		})
	);
}

// The head: what was surveyed, over how many days, when, what it cost, how many files were measured and how many candidates there are, then the Session's summary.
function headHtml(name: string, s: SurveyFile): Html {
	const where = s.path === null ? html`the whole repo` : code(s.path);
	const facts = joinHtml([
		html`<li>commits of the last <b>${plural(s.days, 'day')}</b></li>`,
		html`<li>written <b><time datetime="${escape(s.at)}">${when(s.at)}</time></b></li>`,
		html`<li>cost <b>${escape(dollars(s.costUsd))}</b></li>`,
		html`<li><b>${plural(s.perFile.length, 'file')}</b> measured</li>`,
		html`<li><b>${plural(s.candidates.length, 'candidate')}</b></li>`,
		html`<li>from ${code(surveyFile(name))}</li>`
	]);
	return html`<div class="shead"><h2><span class="sr">Survey </span><small>of ${where}</small></h2><ul class="sfacts" aria-label="What was surveyed">${facts}</ul></div><p class="ssummary">${escape(s.summary)}</p><p class="meta slede">Every figure here is Nightjar's, measured from git; every word is the Session's. The Session ranked the candidates; you pick which one is built.</p>`;
}

// Each file's candidates, by rank from 1, in the Session's order; a file in two candidates has both.
function ranksOf(candidates: readonly SurveyCandidate[]): Map<string, number[]> {
	const ranks = new Map<string, number[]>();
	candidates.forEach((c, i) => {
		for (const file of new Set(c.files)) ranks.set(file, [...(ranks.get(file) ?? []), i + 1]);
	});
	return ranks;
}

// The scatter's size in its own units, and the room its axes take.
const W = 720;
const H = 320;
const LEFT = 48;
const RIGHT = 20;
const TOP = 24;
const BOTTOM = 40;
const PLOT_W = W - LEFT - RIGHT;
const PLOT_H = H - TOP - BOTTOM;
// how far apart two numbers on one file sit
const BESIDE = 20;
const at = (n: number) => Math.round(n * 10) / 10;

// A power of ten as an axis says it: 1, 10, 100, 1k, 10k.
const powerText = (e: number): Html =>
	e >= 3 ? html`${10 ** (e - 3)}k` : html`${10 ** Math.max(0, e)}`;

const maxOf = (values: readonly number[]) => values.reduce((a, b) => Math.max(a, b), 0);

// Every measured file by its lines across, on a log scale, and its commits in the window up, a dashed line at each median; a file no test names hollow, and each candidate's files solid and numbered by its rank, each number a link to its card. Its text alternative, under it, names what it shows.
function scatterHtml(s: SurveyFile): Html {
	const head = html`<h3 id="survey-plot">Where the code is large, busy and untested <small>every measured file</small></h3>`;
	const files = s.perFile;
	if (files.length === 0)
		return html`<section class="splot">${head}<p class="empty">No file was measured.</p></section>`;
	const lines = files.map((f) => Math.max(1, f.lines));
	const lo = Math.floor(Math.log10(lines.reduce((a, b) => Math.min(a, b), Infinity)));
	const hiRaw = Math.ceil(Math.log10(maxOf(lines)));
	const hi = hiRaw > lo ? hiRaw : lo + 1;
	const most = Math.max(1, maxOf(files.map((f) => f.commits)));
	const x = (n: number) => at(LEFT + ((Math.log10(Math.max(1, n)) - lo) / (hi - lo)) * PLOT_W);
	const y = (n: number) => at(TOP + PLOT_H - (n / most) * PLOT_H);
	const midLines = median(files.map((f) => f.lines)) ?? 0;
	const midCommits = median(files.map((f) => f.commits)) ?? 0;
	const ranks = ranksOf(s.candidates);
	const measureOf = new Map(files.map((f) => [f.file, f]));

	// the axes: a baseline and a left edge, a tick at each power of ten across and at none, half and the most commits up
	const xTicks: Html[] = [];
	for (let e = lo; e <= hi; e += 1) {
		const tx = x(10 ** e);
		xTicks.push(
			html`<line x1="${tx}" x2="${tx}" y1="${TOP + PLOT_H}" y2="${TOP + PLOT_H + 4}"/><text x="${tx}" y="${TOP + PLOT_H + 17}" text-anchor="middle">${powerText(e)}</text>`
		);
	}
	const yValues = [...new Set([0, Math.round(most / 2), most])];
	const yTicks = yValues.map(
		(v) =>
			html`<line x1="${LEFT - 4}" x2="${LEFT}" y1="${y(v)}" y2="${y(v)}"/><text x="${LEFT - 7}" y="${y(v)}" text-anchor="end" dominant-baseline="middle">${v}</text>`
	);
	const axes = html`<g class="axis" aria-hidden="true"><line x1="${LEFT}" x2="${LEFT + PLOT_W}" y1="${TOP + PLOT_H}" y2="${TOP + PLOT_H}"/><line x1="${LEFT}" x2="${LEFT}" y1="${TOP}" y2="${TOP + PLOT_H}"/>${joinHtml(xTicks)}${joinHtml(yTicks)}<text x="${LEFT + PLOT_W / 2}" y="${H - 4}" text-anchor="middle">lines, on a log scale</text><text x="${LEFT}" y="${TOP - 10}">commits in ${plural(s.days, 'day')}</text></g>`;

	// a dashed line at each median, named at its end
	const mx = x(midLines);
	const my = y(midCommits);
	const medians = html`<g class="medians" aria-hidden="true"><line x1="${mx}" x2="${mx}" y1="${TOP}" y2="${TOP + PLOT_H}"/><line x1="${LEFT}" x2="${LEFT + PLOT_W}" y1="${my}" y2="${my}"/><text x="${at(mx + 4)}" y="${TOP + 10}">median ${medianText(midLines)} lines</text><text x="${LEFT + PLOT_W}" y="${at(my - 5)}" text-anchor="end">median ${medianText(midCommits)} commits</text></g>`;

	// the files no candidate names, small: filled where a test names the file, hollow where none does
	const dot = (f: Measure) => html`<circle cx="${x(f.lines)}" cy="${y(f.commits)}" r="3"/>`;
	const rest = files.filter((f) => !ranks.has(f.file));
	const tested = joinHtml(rest.filter((f) => f.tested).map(dot));
	const untested = joinHtml(rest.filter((f) => !f.tested).map(dot));
	const background = html`<g class="tested" aria-hidden="true">${tested}</g><g class="untested" aria-hidden="true">${untested}</g>`;

	// each candidate's files on top, solid and numbered by its rank, a link to its card; a file in two candidates has a number for each, side by side
	const picks: Html[] = [];
	for (const [file, list] of ranks) {
		const m = measureOf.get(file);
		if (m === undefined) continue;
		list.forEach((rank, k) => {
			const c = s.candidates[rank - 1];
			if (c === undefined) return;
			const cx = at(x(m.lines) + k * BESIDE);
			const cy = y(m.commits);
			const id = cardId(rank);
			picks.push(
				html`<a href="#${id}" data-to="${id}" aria-label="Candidate ${rank}, ${escape(c.title)}: ${escape(file)}"><title>${rank}. ${escape(c.title)}: ${escape(file)}, ${plural(m.lines, 'line')}, ${plural(m.commits, 'commit')}</title><circle cx="${cx}" cy="${cy}" r="9"/><text x="${cx}" y="${cy}">${rank}</text></a>`
			);
		});
	}
	const svg = html`<svg viewBox="0 0 ${W} ${H}" role="group" aria-labelledby="survey-plot" aria-describedby="survey-plot-says">${axes}${medians}${background}<g class="pick">${joinHtml(picks)}</g></svg>`;

	const hollow = rest.filter((f) => !f.tested).length;
	const named = joinHtml(
		s.candidates.map((c, i) => {
			const own = c.files.filter((f) => measureOf.has(f));
			return html`${i + 1} on ${
				own.length === 0
					? html`no measured file`
					: joinHtml(
							own.map((f) => escape(f)),
							html`, `
						)
			}`;
		}),
		html`; `
	);
	const says = html`<p class="sr" id="survey-plot-says">Each of the ${plural(files.length, 'measured file')} as a dot: its lines across, on a log scale from ${powerText(lo)} to ${powerText(hi)}, and its commits in the last ${plural(s.days, 'day')} up, from 0 to ${most}. Dashed lines mark the medians, ${medianText(midLines)} lines and ${medianText(midCommits)} commits. Of the files no candidate names, the ${plural(hollow, 'file')} no test names are hollow.${s.candidates.length === 0 ? html`` : html` The candidates' files are numbered by rank: ${named}.`} The tables under the candidates list the same files.</p>`;
	return html`<section class="splot">${head}<figure class="plot"><div class="swide" data-scrolls="The scatter of measured files">${svg}</div><figcaption class="skey"><span aria-hidden="true"><i class="sdot"></i> a test names the file <i class="sdot hollow"></i> no test does <i class="srank">1</i> a candidate's file, by its rank</span>${says}</figcaption></figure></section>`;
}

// The pair a file changed with most, of the pairs the measures hold, with how many commits and the share of its own commits that changed the other too; null when it is in none.
function partnerOf(
	file: string,
	together: readonly Pair[]
): { other: string; count: number; share: number } | null {
	let best: { other: string; count: number; share: number } | null = null;
	for (const pair of together) {
		const i = pair.files.indexOf(file);
		if (i === -1) continue;
		if (best !== null && best.count >= pair.count) continue;
		best = {
			other: pair.files[i === 0 ? 1 : 0],
			count: pair.count,
			share: pair.shares[i === 0 ? 0 : 1]
		};
	}
	return best;
}

const testWords = (tested: boolean): Html => (tested ? html`yes` : html`none names it`);

// One of a card's files: its lines, its commits in the window, whether a test names it, and the file it changed with most and how often.
function fileRow(file: string, s: SurveyFile, measureOf: ReadonlyMap<string, Measure>): Html {
	const m = measureOf.get(file);
	if (m === undefined)
		return html`<tr><th scope="row">${code(file)}</th><td colspan="4" class="meta">not measured</td></tr>`;
	const partner = partnerOf(file, s.together);
	const changesWith =
		partner === null
			? html`<span class="meta">none in the pairs measured</span>`
			: html`${code(partner.other)} <small>in ${plural(partner.count, 'commit')}, ${percent(partner.share)} of this file's</small>`;
	return html`<tr><th scope="row">${code(file)}</th><td class="n">${m.lines}</td><td class="n">${m.commits}</td><td>${testWords(m.tested)}</td><td class="with">${changesWith}</td></tr>`;
}

// The candidate's Feature file's Ticket titles, or why it cannot be read
function ticketTitles(c: SurveyCandidate): string[] | { readonly fault: string } {
	try {
		return readFeatureFile(c.featureFile).tickets.map((t) => t.title);
	} catch (fault) {
		return { fault: why(fault) };
	}
}

// A candidate's Tickets, the titles its Feature file holds, folded away; why where the file cannot be read.
function ticketsHtml(titles: string[] | { readonly fault: string }, key: Html): Html {
	if (!Array.isArray(titles))
		return html`<p class="meta">Its Feature file cannot be read: ${escape(titles.fault)}</p>`;
	if (titles.length === 0) return html`<p class="meta">Its Feature file has no Tickets.</p>`;
	const items = joinHtml(titles.map((t) => html`<li>${escape(t)}</li>`));
	return html`<details class="stickets" data-key="${key}"><summary data-fold="${key}">${plural(titles.length, 'Ticket')}</summary><ol>${items}</ol></details>`;
}

// What the cards can do about making a Feature, as the page holds it now
export interface SurveyMaking {
	// true where the page can make a Feature on the Tracker, else why it cannot, which a card says in place of its button
	readonly can: true | string;
	readonly presses: MakePresses;
	// where a made Feature's id links to on the Tracker
	readonly links: Links;
}

// Why a page that holds no Tracker draws no button
export const NO_MAKER = 'this page holds no Tracker to make it on';

export const NO_MAKING: SurveyMaking = {
	can: NO_MAKER,
	presses: noPresses(),
	links: NO_LINKS
};

// The end of a card: the Feature the candidate made, linked to the Tracker; else Make this the Feature, and what its last failed press said; else why the page cannot make it. Nothing where its Feature file cannot be read, which the card says above.
function makeHtml(
	name: string,
	rank: number,
	s: SurveyFile,
	// how many Tickets its Feature file holds; null where the file cannot be read
	tickets: number | null,
	making: SurveyMaking
): Html {
	const made = madeOf(s, rank);
	if (made !== undefined) {
		const go = escape(making.links.signals.go);
		return html`<div class="smake"><p class="smade" data-smade="${escape(candidateKey(name, rank))}" tabindex="-1">Made the Feature ${idHtml(made.feature, making.links)} on <time datetime="${escape(made.at)}">${when(made.at)}</time>. It carries no Signal: give it the Go (<code>${go}</code>) to build it.</p></div>`;
	}
	if (tickets === null) return html``;
	if (making.can !== true)
		return html`<div class="smake"><p class="meta">The page cannot make this the Feature: ${escape(making.can)}.</p></div>`;
	const key = escape(candidateKey(name, rank));
	const busy = making.presses.making.has(candidateKey(name, rank));
	const failed = making.presses.failed.get(candidateKey(name, rank));
	const button = html`<button type="button" class="fact" data-smake="${rank}" data-survey="${escape(name)}" data-smkey="${key}" data-smask="Make 1 Feature and ${plural(tickets, 'Ticket')}?"${busy ? html` aria-disabled="true"` : html``} title="Make this candidate's Feature and its Tickets on the Tracker, with no Signal">${escape(busy ? MAKE_WORDS.making : MAKE_WORDS.button)}</button>`;
	const result =
		failed === undefined
			? html`<p class="fresult" data-smresult="${key}" role="status" hidden></p>`
			: html`<p class="fresult" data-smresult="${key}" data-ok="false" role="status">${escape(MAKE_WORDS.failed)}: ${escape(failed)}</p>`;
	return html`<div class="smake">${button}${result}</div>`;
}

// One candidate's card: its rank, title and kind, why it ranks there, the ADR it keeps or names as no longer holding, a row per file with Nightjar's measures, its Tickets folded away, and Make this the Feature or the Feature it made.
function cardHtml(
	name: string,
	c: SurveyCandidate,
	rank: number,
	s: SurveyFile,
	measureOf: ReadonlyMap<string, Measure>,
	making: SurveyMaking
): Html {
	const adr =
		c.adr === null
			? html`<p class="sadr">Keeps every decision; names no ADR.</p>`
			: html`<p class="sadr"><span>ADR</span> ${escape(c.adr)}</p>`;
	const rows = joinHtml(c.files.map((f) => fileRow(f, s, measureOf)));
	const files = html`<div class="swide" data-scrolls="The files of candidate ${rank}"><table><caption class="sr">The files of candidate ${rank}</caption><thead><tr><th scope="col">File</th><th scope="col" class="n">Lines</th><th scope="col" class="n">Commits</th><th scope="col">Named by a test</th><th scope="col">Changes most with</th></tr></thead><tbody>${rows}</tbody></table></div>`;
	const key = html`${escape(name)}-${rank}-tickets`;
	const titles = ticketTitles(c);
	return html`<li class="scard" id="${cardId(rank)}" tabindex="-1"><div class="schead"><span class="srank"><span class="sr">Rank </span>${rank}</span><h4>${escape(c.title)}</h4><span class="skind">${escape(c.kind)}</span></div><p class="swhy">${escape(c.why)}</p>${adr}${files}${ticketsHtml(titles, key)}${makeHtml(name, rank, s, Array.isArray(titles) ? titles.length : null, making)}</li>`;
}

function cardsHtml(
	name: string,
	s: SurveyFile,
	measureOf: ReadonlyMap<string, Measure>,
	making: SurveyMaking
): Html {
	const head = html`<h3>Candidates <small>in the Session's order, best first</small></h3>`;
	if (s.candidates.length === 0)
		return html`<section class="scands">${head}<p class="empty">The Session proposed no refactor; its summary above says why.</p></section>`;
	const cards = joinHtml(
		s.candidates.map((c, i) => cardHtml(name, c, i + 1, s, measureOf, making))
	);
	return html`<section class="scands">${head}<ol class="scards">${cards}</ol></section>`;
}

// One table of the measures, at most SURVEY_TOP rows, then how many more there are.
function tableHtml(
	title: Html,
	note: Html,
	cols: readonly Html[],
	rows: readonly Html[],
	total: number,
	empty: Html
): Html {
	const head = html`<h4>${title} <small>${note}</small></h4>`;
	if (rows.length === 0)
		return html`<div class="stable">${head}<p class="empty">${empty}</p></div>`;
	const more =
		total > rows.length ? html`<p class="meta">and ${total - rows.length} more</p>` : html``;
	return html`<div class="stable">${head}<div class="swide" data-scrolls="${title}"><table><thead><tr>${joinHtml(cols)}</tr></thead><tbody>${joinHtml(rows)}</tbody></table></div>${more}</div>`;
}

const col = (name: string, n = false) =>
	html`<th scope="col"${n ? html` class="n"` : html``}>${escape(name)}</th>`;

// The measures as tables: the files over both medians, most commits first; the pairs that change together; and the files no test names, largest first.
function measuresHtml(s: SurveyFile): Html {
	const midLines = median(s.perFile.map((f) => f.lines)) ?? 0;
	const midCommits = median(s.perFile.map((f) => f.commits)) ?? 0;
	const busy = s.perFile
		.filter((f) => f.commits > 0 && f.lines >= midLines && f.commits >= midCommits)
		.sort((a, b) => b.commits - a.commits || b.lines - a.lines || a.file.localeCompare(b.file));
	const untested = s.perFile
		.filter((f) => !f.tested)
		.sort((a, b) => b.lines - a.lines || a.file.localeCompare(b.file));
	const fileCells = (f: Measure) =>
		html`<th scope="row">${code(f.file)}</th><td class="n">${f.lines}</td><td class="n">${f.commits}</td>`;
	const large = tableHtml(
		html`Large and busy`,
		html`over both medians, most commits first`,
		[col('File'), col('Lines', true), col('Commits', true), col('Named by a test')],
		busy
			.slice(0, SURVEY_TOP)
			.map((f) => html`<tr>${fileCells(f)}<td>${testWords(f.tested)}</td></tr>`),
		busy.length,
		html`No file is over both medians.`
	);
	const together = tableHtml(
		html`Change together`,
		html`pairs in at least 3 of the same commits`,
		[col('File'), col('File'), col('Commits', true), col('Share of each')],
		s.together.map(
			(t) =>
				html`<tr><th scope="row">${code(t.files[0])}</th><td>${code(t.files[1])}</td><td class="n">${t.count}</td><td>${percent(t.shares[0])}, ${percent(t.shares[1])}</td></tr>`
		),
		s.together.length,
		html`No two files changed together in 3 commits.`
	);
	const none = tableHtml(
		html`No test names them`,
		html`largest first`,
		[col('File'), col('Lines', true), col('Commits', true)],
		untested.slice(0, SURVEY_TOP).map((f) => html`<tr>${fileCells(f)}</tr>`),
		untested.length,
		html`A test names every measured file.`
	);
	return html`<section class="smeasures"><h3>The measures <small>from git, over the last ${plural(s.days, 'day')}</small></h3>${large}${together}${none}</section>`;
}

// The page script's half of Make this the Feature, src/browser/survey.ts, with where a press posts and the button's words written ahead of it.
export const SURVEY_SCRIPT = joinScripts(
	serverValues({ SURVEY_MAKE_PATH, SURVEY_WORDS: MAKE_WORDS }),
	browserScript('survey')
);

// The Survey tab: the newest Survey, or that there is none yet and the command that makes one, or why the newest cannot be read. `making` is what its cards can do about making a Feature.
export function surveyTab(read: SurveyRead, making: SurveyMaking = NO_MAKING): Html {
	const run = code('nightjar survey');
	switch (read.kind) {
		case 'none':
			return html`<div class="survey"><div class="shead"><h2 class="sr">Survey</h2></div><p class="empty">No Survey yet. Run ${run} to measure the repo from git and have one read-only Session rank refactors of code that is hard to change; the newest shows here once it is written.</p></div>`;
		case 'unreadable': {
			const said = /[.!?]$/.test(read.why) ? read.why : `${read.why}.`;
			return html`<div class="survey"><div class="shead"><h2 class="sr">Survey</h2></div><p class="sfault"><span>The newest Survey cannot be read: ${escape(said)} Run ${run} again to write a new one.</span></p></div>`;
		}
		case 'survey': {
			const s = read.survey;
			const measureOf = new Map(s.perFile.map((f) => [f.file, f]));
			return html`<div class="survey">${headHtml(read.name, s)}${scatterHtml(s)}${cardsHtml(read.name, s, measureOf, making)}${measuresHtml(s)}</div>`;
		}
	}
}
