// The parts of a Feature's drawer in `nightjar ui` that hold no card of the page's: the box that says whose move it is, as a short version of the Feature page's own (numbered steps, Give the Go last), the Open issues under it, the joined line of stages, and the facts of the build. src/ui.ts picks what each holds from the Feature's card.
import { causeMove, type Cause, type HandBackStep } from './cause.js';
import { escape, html, joinHtml, withCode, type Html } from './html.js';
import { inline } from './markdown.js';
import { HAND_BACK, handsBack, pageStepLine, SWAP_BACK } from './next-step.js';
import { AXIS_NAMES } from './prompt.js';
import type { GuardedChange } from './guarded-change.js';
import type { HandBack, OpenIssue, SteppedTripwire } from './status-shape.js';
import { shortCommit } from './status-note.js';
import { stepIssues, stepName, stepWhy, personsOf, stepFiles } from './step-words.js';
import { failureLog, reasonWhole } from './ui-log.js';
import { EXTERNAL, fileDiffHref, safeUrl } from './ui-links.js';
import { callHtml, CHECK_SVG, stepState, type GoAction } from './ui-logbook-map.js';
import { factChip } from './ui-pull-facts.js';
import type { OpenFact } from './ui-pulls.js';

// One step of the box: its name, what stands beside the name (a chip, how it stands), what is under it in Muted, and the buttons that act on it
export interface DrawerStep {
	readonly name: Html;
	readonly beside?: Html;
	readonly body?: Html;
	readonly acts?: Html;
	readonly state?: 'todo' | 'asked' | 'done';
}

// The box: whose move it is, in a headline; a line of facts; the steps, numbered; and the links elsewhere at its foot. `asks` draws it on Waiting on you's amber, for a Feature Today counts in Your move, so it stands apart from Nightjar's move and from a move nothing waits on.
export interface MoveBox {
	readonly who: 'you' | 'nightjar' | null;
	readonly asks?: boolean;
	readonly headline: string;
	readonly facts?: readonly Html[];
	readonly body?: Html;
	readonly steps?: readonly DrawerStep[];
	readonly foot?: readonly Html[];
	// the Open issues a step takes the answer to where it stands, which the list under the box leaves out, so each is read once
	readonly holds?: readonly OpenIssue[];
}

const line = (inner: Html): Html => html`<p class="dline">${inner}</p>`;

// A Next step's lines, one under the other
export const linesHtml = (lines: readonly string[]): Html =>
	joinHtml(lines.map((l) => line(inline(l))));

function stepHtml(step: DrawerStep, n: number): Html {
	const { state = 'todo', beside = html``, body = html``, acts = html`` } = step;
	const said =
		state === 'done'
			? html` <small class="dsaid">Done</small>`
			: state === 'asked'
				? html` <small class="dsaid">Undo on the next build</small>`
				: html``;
	const ring = html`<span class="dn" aria-hidden="true"><span>${n}</span>${CHECK_SVG}</span>`;
	const row = acts === '' ? html`` : html`<div class="dacts">${acts}</div>`;
	return html`<li data-step="${state}">${ring}<div class="dstep"><p class="dname">${step.name}${beside}${said}</p>${body}${row}</div></li>`;
}

export function moveBoxHtml(box: MoveBox): Html {
	const { who, asks = false, facts = [], body = html``, steps = [], foot = [] } = box;
	const head =
		who === null
			? html`<h3 class="mover done">${escape(box.headline)}</h3>`
			: html`<h3 class="mover ${who}"><i class="mv" aria-hidden="true"></i><span>${escape(box.headline)}</span></h3>`;
	const line = facts.length === 0 ? html`` : html`<p class="dfacts">${joinHtml(facts)}</p>`;
	const list =
		steps.length === 0
			? html``
			: html`<ol class="dsteps" aria-label="Your move, in order">${joinHtml(steps.map((s, i) => stepHtml(s, i + 1)))}</ol>`;
	const links = foot.filter((f) => f !== '');
	const end = links.length === 0 ? html`` : html`<div class="dfoot">${joinHtml(links)}</div>`;
	return html`<div class="move${asks ? ' asks' : ''}">${head}${line}${body}${list}${end}</div>`;
}

// What the box asks first: the first step still to do; null for one that asks nothing of the person
export const askedFirst = (box: MoveBox): Html | null =>
	box.asks !== true
		? null
		: ((box.steps ?? []).find((s) => (s.state ?? 'todo') === 'todo')?.name ?? escape(box.headline));

// "Your move: 2 steps, then the Go", counting what is still to do; the Go alone where nothing comes before it
export function moveHeadline(steps: readonly DrawerStep[], go: boolean): string {
	const left = steps.filter((s) => (s.state ?? 'todo') === 'todo').length;
	const then = go ? ', then the Go' : '';
	if (left > 0) return `Your move: ${left === 1 ? '1 step' : `${String(left)} steps`}${then}`;
	return go ? 'Your move: give the Go' : 'Your move';
}

// A sentence whose end sends the person to the Go, which the box gives as its last step
export const withoutGo = (text: string): string =>
	text.replace(/,? then give the Go again\.$/, '.');

// The recorded Next step's lines that the box does not say itself: the pointer at the pull request's own box goes, and so does the step that only gives the Go
export function nextLines(back: HandBack | undefined, shown: boolean): string[] {
	return (back?.next ?? [])
		.filter(
			(l) =>
				!handsBack(l) &&
				!l.startsWith('Your move is at the top of the pull request') &&
				!/^then give the go again\.$/i.test(l)
		)
		.map((l) => withoutGo(pageStepLine(l, { shown })));
}

// How the recorded Next step says to hand the Feature back by its Signals, for a page with no button to do it; null where it says nothing of it
export function handBackLine(back: HandBack | undefined): string | null {
	const said = (back?.next ?? []).find((l) => l.startsWith(SWAP_BACK) || l.includes(HAND_BACK));
	if (said === undefined) return null;
	return said.startsWith(SWAP_BACK) ? said : said.slice(said.indexOf(HAND_BACK));
}

// The line a Hand-back comment of several steps has for each of them, by its Cause, as the recorded Next step keeps them in the steps' order; empty where the Next step was not worded so.
export function stepLines(back: HandBack | undefined): ReadonlyMap<Cause, string> {
	const next = back?.next ?? [];
	const steps = back?.steps ?? [];
	const worded =
		steps.length > 1 &&
		next.length === steps.length + 1 &&
		next.at(-1)?.startsWith(SWAP_BACK) === true;
	return new Map(worded ? steps.map((step, i) => [step.cause, next[i] ?? '']) : []);
}

// The longest line of a recorded reason a step says whole
const REASON_MAX = 160;

// Why the build stopped, as it recorded it: the first line, and the whole, often a raw log, folded under it when that line does not hold it all. `open` is the factory's: the whole stands open instead, in a box that scrolls once it is long (factory.css), which the keyboard reaches.
export function reasonHtml(why: string, id: string, lead = '', open = false): Html {
	const raw = why.trim();
	if (raw === '') return html``;
	const first = raw.split('\n')[0] ?? '';
	const head = first.trim();
	const cut = head.length > REASON_MAX ? `${head.slice(0, REASON_MAX - 1).trimEnd()}…` : head;
	if (cut === raw) return html`<p class="cause">${escape(lead)}${withCode(raw)}</p>`;
	// the lines under the first are a log's, drawn as one (ui-log.ts), so a backtick in them is no mark of code
	const rest = raw.slice(first.length + 1);
	if (open)
		return html`<div class="cause whole" id="why-${escape(id)}" tabindex="0" role="region" aria-label="Why the build stopped">${escape(lead)}${withCode(first)}${rest === '' ? html`` : html`\n${failureLog(rest)}`}</div>`;
	return html`<p class="cause">${escape(lead)}${withCode(cut)}</p><details class="raw" data-key="drawer-why-${escape(id)}"><summary>Full reason</summary>${reasonWhole(raw)}</details>`;
}

// What a step's words are made from, besides the step: the hand-back's Open issues, its pull request, and what the person did since
export interface StepAt {
	readonly open: readonly OpenIssue[];
	readonly pull?: string;
	readonly go: GoAction;
	// where the Feature page takes a pick on its Choices
	readonly page: Html;
	// how a step is settled where it stands, on a page that sends the person nowhere else for it (the factory); left out in the drawer, whose Review step links the Feature page and whose Tripwire step links its change
	readonly inPlace?: InPlace;
}

export interface InPlace {
	// the person's Open issues as the Feature page's checklist: each one's Choices, picked and sent there, or linked to where the person can answer
	readonly answers: (issues: readonly OpenIssue[]) => Html;
	// the change to a guarded file itself; empty where it is not at hand
	readonly change: (tripwire: SteppedTripwire) => Html;
	// the Feature on the Tracker, where the person names a guarded file on a page that takes no call; empty for a Tracker the page cannot link to
	readonly tracker: Html;
}

const plural = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

// A Review's step: the person's Choices to pick on the Feature page, their issues to settle, or, where a Session can fix every one, how many there are; null where the hand-back recorded none, so its step says its Cause's move
function reviewStep(
	step: HandBackStep,
	at: StepAt,
	sentences: readonly string[]
): DrawerStep | null {
	const issues = stepIssues(step, at.open);
	if (issues.length === 0) return null;
	const person = personsOf(step, at.open);
	const state = stepState(step, at.open, at.go);
	if (person.length === 0)
		return {
			name: escape(`Settle ${plural(issues.length, 'Open issue', 'Open issues')}`),
			body:
				sentences.length > 0
					? linesHtml(sentences)
					: line(
							html`Fix ${issues.length === 1 ? 'it' : 'them'} on the branch, or leave ${issues.length === 1 ? 'it' : 'them'} to the next build.`
						),
			state
		};
	if (at.inPlace !== undefined)
		return {
			name: withCode(stepName(step, at.open)),
			body: html`${line(escape(stepWhy(step, at.open)))}${at.inPlace.answers(person)}`,
			state
		};
	const picks = person.some((i) => (i.choices?.length ?? 0) > 0);
	const [first] = person;
	const said = state === 'done' ? [] : sentences;
	const reply = picks || said.length > 0 ? '' : ' Reply in each Review thread.';
	const what = line(
		person.length === 1 && first !== undefined
			? issueText(first.text)
			: html`${escape(stepWhy(step, at.open))}${reply}`
	);
	return {
		name: withCode(stepName(step, at.open)),
		body: html`${what}${linesHtml(said)}`,
		acts: picks ? html`<a class="act" href="${at.page}">Pick a Choice</a>` : html``,
		state
	};
}

// A Tripwire's step: each guarded file with its change, and Keep this change and Undo it where the page takes the call
function tripwireStep(
	step: HandBackStep,
	at: StepAt,
	sentences: readonly string[]
): DrawerStep | null {
	const files = stepFiles(step);
	if (files.length === 0) return null;
	const many = files.length > 1;
	const state = stepState(step, at.open, at.go);
	// in the drawer a kept file needs no reason any more: its step says who kept it, so the step still open stands out
	const settled = state === 'done' && at.inPlace === undefined;
	const post = at.go.tripwire;
	// what a press on a file's buttons did, or why it was refused, which the page's script writes beside that file (src/browser/tripwire.ts)
	const told = (f: string) =>
		post === undefined
			? html``
			: html`<p class="lb-said" role="status" data-call-said="${escape(post)}" data-file="${escape(f)}"></p>`;
	const file = (f: string) => {
		const href = at.pull === undefined ? null : fileDiffHref(at.pull, f);
		const change =
			href === null
				? html``
				: html` <a class="ext" href="${escape(href)}" ${EXTERNAL} data-place="pull">See the change${many ? html` to <code>${escape(f)}</code>` : html`<span class="sr"> to ${escape(f)}</span>`}</a>`;
		const tripwire = (step.tripwires ?? []).find((t) => t.file === f);
		const shown = tripwire === undefined ? html`` : (at.inPlace?.change(tripwire) ?? html``);
		return html`<div class="dfile">${line(html`${many ? html`<code>${escape(f)}</code>` : settled ? '' : 'The branch changes a guarded file that neither the Feature nor any of its Tickets names.'}${change}`)}${shown}${callHtml(f, at.go)}${told(f)}</div>`;
	};
	// what the comment says, but for a page whose buttons settle the step where it stands, and for a step that is settled
	const settles = at.inPlace !== undefined && post !== undefined;
	const said = state === 'todo' && !settles ? sentences : [];
	const end =
		post !== undefined || said.length > 0
			? linesHtml(said)
			: line(
					html`Undo the change on the branch if you do not want it, or name the file in the Feature, which lifts its Tripwire.`
				);
	return {
		name: withCode(stepName(step, at.open)),
		body: joinHtml([
			many && !settled
				? line(
						html`The branch changes guarded files that neither the Feature nor any of its Tickets names.`
					)
				: html``,
			...files.map(file),
			end
		]),
		acts: post === undefined ? (at.inPlace?.tracker ?? html``) : html``,
		state
	};
}

const SIGNS = { add: '+', remove: '-', same: ' ' } as const;

// The change to a guarded file as its lines, each under its sign, so an added one is never told by its colour alone; `whole` leads to the rest of a change cut short. Its words say what the branch did with the file, and are all there is for one that holds no line.
export function changeHtml(file: string, change: GuardedChange, whole: boolean): Html {
	const { kind, added, removed, lines, more } = change;
	const words =
		kind === 'added'
			? `A new file, ${added === 0 ? 'empty' : plural(added, 'line', 'lines')}`
			: kind === 'deleted'
				? `The file is deleted, ${removed === 0 ? 'empty' : plural(removed, 'line', 'lines')}`
				: `${plural(added, 'line', 'lines')} added, ${String(removed)} removed`;
	const row = (l: GuardedChange['lines'][number]) =>
		l.op === 'skipped'
			? html`<span class="gskip">${escape(plural(l.n, 'line', 'lines'))} the same</span>`
			: html`<span${l.op === 'same' ? html`` : html` class="tx-${l.op}"`}>${escape(`${SIGNS[l.op]} ${l.text}`)}</span>`;
	const drawn =
		lines.length === 0
			? html``
			: html`<pre class="tx-diff" tabindex="0" role="region" aria-label="${escape(`The change to ${file}`)}">${joinHtml(lines.map(row))}</pre>`;
	const left =
		more === 0
			? html``
			: line(
					html`and ${escape(plural(more, 'more changed line', 'more changed lines'))}${whole ? ', which See the change shows' : ''}.`
				);
	return html`<div class="gchange"><p class="dline">${escape(words)}</p>${drawn}${left}</div>`;
}

// One Hand-back step in the words the row behind the drawer says it. `said` is what the page knows of this step alone (the recorded reason, the Next step's own lines), which takes the place of its Cause's move; a step that points at Open issues or guarded files says those, then the `sentences` of its Hand-back comment.
export function causeStep(
	step: HandBackStep,
	at: StepAt,
	said: {
		readonly name?: string;
		readonly reason?: Html;
		readonly lines?: readonly string[];
		readonly sentences?: readonly string[];
	} = {},
	acts: Html = html``
): DrawerStep {
	const { sentences = [] } = said;
	const own =
		step.cause === 'review'
			? reviewStep(step, at, sentences)
			: step.cause === 'tripwire'
				? tripwireStep(step, at, sentences)
				: null;
	if (own !== null) return own;
	const lines =
		said.lines === undefined || said.lines.length === 0
			? [
					// a Feature with no Open issue recorded still has its Review to settle; whether to merge is said nowhere near a conflict
					withoutGo(causeMove(step.cause, at.pull !== undefined)).replace(
						', or merge it as it stands',
						''
					)
				]
			: said.lines;
	return {
		name: said.name === undefined ? withCode(stepName(step, at.open)) : escape(said.name),
		...(step.cause === 'conflict' ? { beside: html` ${factChip('conflict')}` } : {}),
		body: html`${said.reason ?? ''}${linesHtml(lines)}`,
		acts
	};
}

// The draft conflicts with its base while the hand-back asks something else: a step of its own, so nobody tries to merge it first
export const conflictStep = (pull: string | undefined, branch: string | undefined): DrawerStep => ({
	name: html`Merge the base branch in`,
	beside: html` ${factChip('conflict')}`,
	body: line(
		html`The pull request conflicts with its base, so it cannot merge as it is. ${branch === undefined ? html`Merge the base into its branch and settle the conflict.` : html`Merge the base into <code>${escape(branch)}</code> and settle the conflict.`}`
	),
	acts: conflictAct(pull)
});

// The line over the steps of a conflict Nightjar resolves, in place of a step: `words` say so and what goes first (`resolvesWords`, src/ui-merge-order.ts). It asks nothing of the person, who can still settle it first
export const conflictTaken = (words: string, pull: string | undefined): Html => {
	const act = conflictLink(pull);
	const own =
		act === null
			? html``
			: html` You can also <a class="ext" href="${escape(act.href)}" ${EXTERNAL} data-place="pull">${escape(act.also)}</a>`;
	return line(html`${escape(words)}, while <code>nightjar --watch</code> runs.${own}`);
};

// Where a conflict is settled: GitHub's own page for it, else the pull request, which lists the files; nothing with no pull request known
export function conflictLink(
	pull: string | undefined
): { href: string; words: string; also: string } | null {
	if (pull === undefined || !safeUrl(pull)) return null;
	const github = /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+$/.test(pull);
	return github
		? { href: `${pull}/conflicts`, words: 'Resolve on GitHub', also: 'resolve it on GitHub' }
		: { href: pull, words: 'See the conflict', also: 'settle it yourself' };
}

export function conflictAct(pull: string | undefined): Html {
	const link = conflictLink(pull);
	return link === null
		? html``
		: html`<a class="act ext" href="${escape(link.href)}" ${EXTERNAL} data-place="pull">${escape(link.words)}</a>`;
}

// Give the Go, last: held with why while a step before it is open (`held`), else what a new build does with it
export function goStep(o: {
	readonly act: Html;
	readonly held: boolean;
	readonly line: string;
	readonly before?: Html;
	// what else stands between the Go and a build, as that Nightjar is off
	readonly after?: Html;
}): DrawerStep {
	return {
		name: html`Give the Go`,
		body: joinHtml([
			o.before ?? html``,
			line(o.held ? html`The Go comes after the steps above.` : inline(o.line)),
			o.held ? html`` : (o.after ?? html``)
		]),
		acts: o.act
	};
}

// A Review's words as one line of a list: file names set as code, a link as its words, as the whole line opens the issue
const issueText = (text: string): Html =>
	withCode(text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '$1'));

// How many Open issues there are, by who clears them, as that is what the person needs first: "1 yours, 1 a Session can fix"
export function issuesSummary(open: readonly OpenIssue[]): string {
	const person = open.filter((i) => i.fix === 'person').length;
	const agent = open.length - person;
	return [
		...(person > 0 ? [`${String(person)} yours`] : []),
		...(agent > 0 ? [`${String(agent)} a Session can fix`] : [])
	].join(', ');
}

// The Open issues under the box, the person's first, each a line that opens to the whole of it and where to act on it. Who clears them is said in the head, and on a line only where they differ; each line names its axis. `named`: issues that are all a Session's say so on each line, for a page whose steps hold the person's own, so what is left never reads as a thing to do.
export function drawerIssues(
	id: string,
	open: readonly OpenIssue[],
	pull: string | undefined,
	named = false
): Html {
	if (open.length === 0) return html``;
	const sorted = [
		...open.filter((i) => i.fix === 'person'),
		...open.filter((i) => i.fix === 'agent')
	];
	const mixed =
		new Set(open.map((i) => i.fix)).size > 1 || (named && open.every((i) => i.fix === 'agent'));
	const row = (issue: OpenIssue, n: number) => {
		const place =
			issue.path === undefined
				? []
				: [
						html`<code>${escape(issue.line === undefined ? issue.path : `${issue.path}:${String(issue.line)}`)}</code>`
					];
		const where = [
			...(mixed ? [html`${issue.fix === 'person' ? 'Yours' : 'A Session can fix'}`] : []),
			...(issue.axis === undefined ? [] : [escape(AXIS_NAMES[issue.axis])]),
			...place
		];
		const reply =
			issue.fix === 'person' && issue.replyUrl !== undefined && safeUrl(issue.replyUrl)
				? html`<a class="ext" href="${escape(issue.replyUrl)}" ${EXTERNAL} data-place="pull">Open its Review thread</a>`
				: html``;
		const diff =
			issue.path === undefined || pull === undefined ? null : fileDiffHref(pull, issue.path);
		const file =
			diff === null
				? html``
				: html`<a class="ext" href="${escape(diff)}" ${EXTERNAL} data-place="pull">See the file in the pull request</a>`;
		const links = [reply, file].filter((l) => l !== '');
		const more = links.length === 0 ? html`` : html`<p class="dimore">${joinHtml(links)}</p>`;
		return html`<li><details data-key="drawer-issue-${escape(id)}-${n}"><summary><span class="ditext">${where.length === 0 ? html`` : html`<span class="diwhere">${joinHtml(where, html` · `)}</span>`}<span class="dione">${issueText(issue.text)}</span></span></summary>${more}</details></li>`;
	};
	return html`<section class="dissues"><h3>Open issues <small>${escape(issuesSummary(open))}</small></h3><ul>${joinHtml(sorted.map((i, n) => row(i, n + 1)))}</ul></section>`;
}

// The Pull checks the last read of the Code host found failed on an open pull request, each with the job and step it names, on which commit; and, where that commit is not Nightjar's, that Nightjar leaves it to the person. A commit the read did not name, or whose it is, is said to be not known. Nothing while none failed.
export function failedChecksHtml(
	read: Pick<OpenFact, 'failed' | 'head' | 'nightjarHead' | 'draft'> | undefined
): Html {
	const failed = read?.failed ?? [];
	if (read === undefined || failed.length === 0) return html``;
	const on =
		read.head === undefined
			? html` <small>on a commit not known</small>`
			: html` <small>on commit <code>${escape(shortCommit(read.head))}</code></small>`;
	const whose =
		read.nightjarHead === undefined
			? line(html`It is not known whether its head commit is Nightjar's.`)
			: read.nightjarHead
				? html``
				: line(
						html`Its head commit is not Nightjar's, so Nightjar will not fix these checks by itself: it leaves the ${read.draft === false ? 'pull request' : 'draft'} to you.`
					);
	const rows = failed.map(({ check, job, step }) => {
		const where = [
			...(job === '' ? [] : [html`Job ${escape(job)}`]),
			...(step === '' ? [] : [html`Step ${escape(step)}`])
		];
		return html`<li><span>${escape(check)}</span>${where.length === 0 ? html`` : html`<span class="diwhere">${joinHtml(where, html` · `)}</span>`}</li>`;
	});
	return html`<section class="dfailed"><h3>Failed Pull checks${on}</h3>${whose}<ul>${joinHtml(rows)}</ul></section>`;
}

// The stages a Feature moves through on its way to a merge. Waiting on you is none of them: a person's turn comes up in any stage, so the current one says it.
const STAGES = ['shelf', 'queue', 'building', 'pull', 'merged'] as const;
export type TrackStage = (typeof STAGES)[number];

// "Where it is": the stages as one joined line, the current one marked. The ones passed and the ones ahead differ in form (a checked disc, a dashed ring) as well as in hue; a screen reader hears each one's place. A merged Feature's current step is Merged's own bare check in Ink (`here merged`), not the accent diamond, as its Mat's tab is.
export function trackHtml(
	stage: TrackStage,
	waitsOnYou: boolean,
	words: Readonly<Record<TrackStage, string>>
): Html {
	const here = STAGES.indexOf(stage);
	const item = (s: TrackStage, i: number) => {
		const place = i < here ? 'passed' : i === here ? 'here' : 'ahead';
		const said = place === 'here' ? 'where it is now' : place;
		const cls = place === 'here' && s === 'merged' ? 'here merged' : place;
		const you =
			place === 'here' && waitsOnYou
				? html`<small class="tyou"><span class="sr">, </span>waiting on you</small>`
				: html``;
		return html`<li class="${cls}"${place === 'here' ? ' aria-current="step"' : ''}><i class="tm"></i>${escape(words[s])}<span class="sr">: ${said}</span>${you}</li>`;
	};
	return html`<section class="where"><h3>Where it is</h3><ol class="track" aria-label="Where it is">${joinHtml(STAGES.map(item))}</ol></section>`;
}

// "The build": what the box leaves out, each fact under its name; `after` holds the Steps bar and the cost's split. Nothing where the page knows none of it.
export function buildFacts(
	facts: ReadonlyArray<readonly [string, Html]>,
	after: Html = html``
): Html {
	if (facts.length === 0 && after === '') return html``;
	const list =
		facts.length === 0
			? html``
			: html`<dl class="dbuild">${joinHtml(facts.map(([name, value]) => html`<div><dt>${escape(name)}</dt><dd>${value}</dd></div>`))}</dl>`;
	return html`<section class="buildfacts"><h3>The build</h3>${list}${after}</section>`;
}

// The Causes whose step is done without a new build, so the box offers no Go after it: a note's findings are for the person to read, and red Pull checks run again on a push
export const endsWithoutGo = (cause: Cause): boolean => cause === 'note' || cause === 'pullChecks';
