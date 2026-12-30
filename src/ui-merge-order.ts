// The Merge order as `nightjar ui` draws it: over the cards of the Board's Pull request Mat, and each pull request's own place in its Feature's drawer. src/merge-order.ts works the order out; this module splits it into what the person can do with it and puts it into words. It also says which conflicts Nightjar resolves, and what each waits for. It reads no file.
import { escape, html, joinHtml, type Html } from './html.js';
import { conflictFixTurn, mergeOrder, type InLine, type Ordered } from './merge-order.js';
import type { TestMergeAnswer } from './test-merges.js';
import { EXTERNAL, safeUrl, UNTITLED } from './ui-links.js';
import { factMark } from './ui-pull-facts.js';

// An open pull request in line, as its card on the page knows it
export interface PullInLine extends InLine {
	readonly url: string;
	readonly feature: string;
	// absent while the page has not read its Feature's title
	readonly title?: string;
}

// Where a pull request stands in the order: it can go in any order, it is the one to merge next, it is the first to resolve as every one in line conflicts with the base, or it waits for those before it
export type Place = 'anyOrder' | 'next' | 'resolve' | 'then';

export interface PlacedPull extends PullInLine {
	readonly place: Place;
	// its place in the whole order, from 1, and how many are in line
	readonly at: number;
	readonly of: number;
	readonly ordered: Ordered;
	// false for one whose branch git could not read, so nothing is known of its clashes
	readonly tested: boolean;
	// for one the Code host says conflicts and that is not the first in the order: the pull request to merge first. Its conflict asks nothing of the person before then.
	readonly waitsFor?: number;
}

export type MergeOrderShown =
	| { readonly kind: 'order'; readonly pulls: readonly PlacedPull[] }
	// git could not answer
	| { readonly kind: 'unknown'; readonly reason: string };

// Nothing to show with fewer than two in line, or before the page has test merges to go by.
export function mergeOrderShown(
	inLine: readonly PullInLine[],
	answer: TestMergeAnswer | undefined
): MergeOrderShown | undefined {
	if (inLine.length < 2 || answer === undefined) return undefined;
	if (answer.kind === 'fault') return { kind: 'unknown', reason: answer.reason };
	const byNumber = new Map(inLine.map((p) => [p.number, p]));
	const tested = new Set(answer.pulls.map((p) => p.number));
	const order = mergeOrder(inLine, answer);
	const first = order.some((p) => p.clean)
		? order.find((p) => p.clean && p.clashes.length > 0)
		: order[0];
	const placeOf = (p: Ordered): Place =>
		p.anyOrder ? 'anyOrder' : p !== first ? 'then' : p.clean ? 'next' : 'resolve';
	const sorted = [
		...order.filter((p) => p.anyOrder),
		...(first === undefined ? [] : [first]),
		...order.filter((p) => !p.anyOrder && p !== first)
	];
	// the one Merge next names; where every clean one can go in any order, the first of those
	const mergeFirst = (first ?? sorted[0])?.number;
	const waitsFor = (number: number) =>
		byNumber.get(number)?.conflicting !== true || number === mergeFirst || mergeFirst === undefined
			? {}
			: { waitsFor: mergeFirst };
	return {
		kind: 'order',
		pulls: sorted.flatMap((ordered, i): PlacedPull[] => {
			const pull = byNumber.get(ordered.number);
			return pull === undefined
				? []
				: [
						{
							...pull,
							place: placeOf(ordered),
							at: i + 1,
							of: sorted.length,
							ordered,
							tested: tested.has(ordered.number),
							...waitsFor(ordered.number)
						}
					];
		})
	};
}

// The one line a pull request whose conflict waits says, on its card, its row and in its drawer
export const waitsWords = (first: number): string =>
	`Conflict waits its turn: merge pull request #${String(first)} first`;

// An open pull request as the Conflict fix pass counts it: where its Feature stands by the rule the pass goes by (`draftPlace`, src/handed-draft.ts), and whether a fix may take it as far as the draft itself says
export interface PullForTurn extends InLine {
	readonly url: string;
	readonly place: 'inLine' | 'handedBack';
	readonly fixable: boolean;
}

// A conflict Nightjar resolves: on a handed-back draft or on one in line, and what goes first while it waits
export interface ConflictTurn {
	readonly handedBack: boolean;
	// the pull request to be merged first, or the handed-back draft whose Conflict fix comes first
	readonly waitsFor?: { readonly number: number; readonly until: 'merged' | 'fixed' };
}

// The conflicts of a repo Nightjar resolves, by url, in the turns the pass takes them (`turnOf`, src/queue.ts): those in line first (docs/adr/0079), then the handed-back ones, each group in its own Merge order. Before the first test merges it goes by the Code host's word, as the pass does without git's answer.
export function conflictTurns(
	pulls: readonly PullForTurn[],
	answer: TestMergeAnswer | undefined
): ReadonlyMap<string, ConflictTurn> {
	const merges = answer ?? { kind: 'fault' as const, reason: 'no test merges yet' };
	const inLine = pulls.filter((p) => p.place === 'inLine');
	const handed = pulls.filter((p) => p.place === 'handedBack' && p.fixable);
	const takeable = inLine.filter((p) => p.fixable);
	const turn = conflictFixTurn(mergeOrder(inLine, merges), new Set(takeable.map((p) => p.number)));
	const firstHanded = mergeOrder(handed, merges)[0]?.number;
	const first =
		turn.kind !== 'none'
			? { number: turn.number, until: 'merged' as const }
			: firstHanded === undefined
				? undefined
				: { number: firstHanded, until: 'fixed' as const };
	return new Map(
		[...takeable, ...handed].map((p) => [
			p.url,
			{
				handedBack: p.place === 'handedBack',
				...(first === undefined || first.number === p.number ? {} : { waitsFor: first })
			}
		])
	);
}

// The one line a conflict Nightjar resolves on a handed-back draft says, on its card, its row and in its drawer
export function resolvesWords({ waitsFor }: ConflictTurn): string {
	const words = 'Nightjar resolves the conflict';
	if (waitsFor === undefined) return words;
	const first = `pull request #${String(waitsFor.number)}`;
	return waitsFor.until === 'merged'
		? `${words} once ${first} is merged`
		: `${words} after that of ${first}`;
}

// The files the Board names of one conflict or clash; the drawer names them all
const FILES_SHOWN = 2;

function filesHtml(files: readonly string[], whole: boolean): Html {
	const shown = whole ? files : files.slice(0, FILES_SHOWN);
	const left = files.length - shown.length;
	const parts = [
		...shown.map((f) => html`<code>${escape(f)}</code>`),
		...(left === 0 ? [] : [html`${left} more`])
	];
	const last = parts.at(-1) ?? html``;
	return parts.length < 2 ? last : html`${joinHtml(parts.slice(0, -1), html`, `)} and ${last}`;
}

const inFiles = (files: readonly string[], whole: boolean): Html =>
	files.length === 0 ? html`` : html` in ${filesHtml(files, whole)}`;

const CONFLICT_MARK = html`<span class="cf">${factMark('conflict')}</span>`;

// Why a pull request is not free to go in any order, a line for each reason: the base first, then each one it clashes with
function reasons(p: PlacedPull, whole: boolean): Html[] {
	const { clean, conflicts, clashes } = p.ordered;
	const base = inFiles(conflicts, whole);
	return [
		...(clean
			? []
			: p.place === 'resolve' && !whole
				? [html`${CONFLICT_MARK} once its conflicts with the base${base} are resolved`]
				: [html`${CONFLICT_MARK} conflicts with the base${base}`]),
		...clashes.map((c) => html`clashes with #${c.number}${inFiles(c.files, whole)}`),
		...(p.tested ? [] : [html`its branch could not be read, so what it clashes with is not known`])
	];
}

function pullHtml(p: PlacedPull): Html {
	const title =
		p.title === undefined ? html`<span class="untitled">${UNTITLED}</span>` : escape(p.title);
	const number = html`<span class="sr">pull request </span>#${p.number}`;
	const link = safeUrl(p.url)
		? html`<a class="ext" href="${escape(p.url)}" ${EXTERNAL}>${number}</a>`
		: number;
	const why = reasons(p, false);
	const line = why.length === 0 ? html`` : html`<p class="mo-why">${joinHtml(why, html`; `)}</p>`;
	return html`<li><span class="mo-title">${title}</span> ${link}${line}</li>`;
}

const PARTS = [
	{ place: 'anyOrder', name: 'In any order' },
	{ place: 'next', name: 'Merge next' },
	{ place: 'resolve', name: 'Next in line' },
	{ place: 'then', name: 'Then' }
] as const satisfies readonly { readonly place: Place; readonly name: string }[];

// The block over the Pull request Mat's cards; nothing where there is no order to show
export function mergeOrderHtml(shown: MergeOrderShown | undefined): Html {
	if (shown === undefined) return html``;
	if (shown.kind === 'unknown')
		return html`<p class="mo-unknown">Merge order not known: ${escape(shown.reason)}</p>`;
	const parts = PARTS.flatMap(({ place, name }) => {
		const pulls = shown.pulls.filter((p) => p.place === place);
		const [first] = pulls;
		if (first === undefined) return [];
		const items = joinHtml(pulls.map(pullHtml));
		// only those that wait for others are numbered, each by its place in the whole order
		const list =
			place === 'then'
				? html`<ol class="mo-list" start="${first.at}">${items}</ol>`
				: html`<ul class="mo-list" role="list">${items}</ul>`;
		return [html`<li data-place-in-order="${place}"><p class="mo-part">${name}</p>${list}</li>`];
	});
	return html`<div class="morder"><h3>Merge order</h3><ul class="mo-parts" role="list">${joinHtml(parts)}</ul></div>`;
}

function placeSentence({ place, at, of }: PlacedPull): Html {
	switch (place) {
		case 'anyOrder':
			return html`Can be merged in any order, as it clashes with no other.`;
		case 'next':
			return html`Merge this one next.`;
		case 'resolve':
			return html`Next in line, once its conflicts with the base are resolved.`;
		case 'then':
			return html`Number ${at} of ${of} in the order.`;
	}
}

// What a Feature's drawer says of its own pull request's place, with every file; nothing for one that is not in line
export function mergePlaceHtml(p: PlacedPull | undefined): Html {
	if (p === undefined) return html``;
	const why = reasons(p, true).map((r) => html`<li>${r}</li>`);
	const list = why.length === 0 ? html`` : html`<ul>${joinHtml(why)}</ul>`;
	return html`<section class="dorder"><h3>Merge order</h3><p>${placeSentence(p)}</p>${list}</section>`;
}
