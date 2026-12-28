// What the Session page's header says of where the Session sits (src/session-where.ts): the repo, the base branch and the Feature's branch, which Build of the Feature it belongs to, its try, its model and effort, the login of the Login pool it runs on, and the links on from it: its Feature's Logbook at that Build, its commit on the Code host (or the branch's compare view while it builds) and the draft pull request. A fact the page does not have leaves its field out, an effort a ledger line from before it was recorded included.
import { escape, html, joinHtml, type Html } from './html.js';
import { DEFAULT_EFFORT } from './session.js';
import type { SessionWhere } from './session-where.js';
import { buildAnchor } from './ui-fleet.js';
import { factChip } from './ui-pull-facts.js';
import { EXTERNAL, featureHref, safeUrl, type Links } from './ui-links.js';
import type { View } from './ui-views.js';
import { ordinal } from './view-text.js';

// The Feature's Logbook as a whole, in the repo the Session ran in; `from` is the view the person came from, which the Logbook keeps
export const sessionFeatureLink = (
	feature: string,
	where: SessionWhere | null,
	from?: View
): Html =>
	where === null || where.home || where.repo === null
		? featureHref(feature, undefined, from)
		: featureHref(feature, where.repo, from);

// The Feature's Logbook, at the Build the Session belongs to where the Logbook names one. `where` null is a Session read with no Builds: the Logbook as a whole.
export function sessionLogbookLink(feature: string, where: SessionWhere | null, from?: View): Html {
	const page = sessionFeatureLink(feature, where, from);
	const build = where?.build ?? null;
	return build === null ? page : html`${page}#${buildAnchor(build)}`;
}

const field = (name: string, value: Html) =>
	html`<div><dt>${escape(name)}</dt><dd>${value}</dd></div>`;
const code = (text: string) => html`<code>${escape(text)}</code>`;
// A link to the Code host, which opens in a tab of its own; `text` is markup, `title` plain
const out = (href: string, text: Html, title: string) =>
	html`<a class="open ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`;

// A commit's id as people read it: its first seven characters
const shortSha = (sha: string) => sha.slice(0, 7);

// The links on from the Session, each where it exists; `pull` false leaves out the draft pull request, which a page comparing two tries of one Feature gives once for both
export function linksHtml(where: SessionWhere, links: Links, pull = true): Html | '' {
	const found: Html[] = [];
	if (where.commit !== null) {
		const href = links.commit(where.commit);
		if (href !== null && safeUrl(href))
			found.push(
				out(href, html`Open the commit ${code(shortSha(where.commit))}`, 'Open the commit')
			);
	}
	if (where.building && where.branch !== null) {
		const href = links.compare(where.branch, where.base);
		if (href !== null && safeUrl(href))
			found.push(out(href, escape("Compare the Feature's branch"), "Compare the Feature's branch"));
	}
	if (pull && where.pullUrl !== null && safeUrl(where.pullUrl))
		found.push(
			html`${out(where.pullUrl, html`Open the draft pull request`, 'Open the draft pull request')}${
				(where.pullFacts ?? []).length === 0
					? html``
					: html`<span class="pfs">${joinHtml(
							(where.pullFacts ?? []).map((m) => factChip(m)),
							html` `
						)}</span>`
			}`
		);
	return found.length === 0 ? '' : html`<p class="more">${joinHtml(found, html` `)}</p>`;
}

// The effort the ledger line names; a line from before effort was recorded, and a Session with no line yet, show none
function effortField(effort: SessionWhere['effort']): Html {
	if (effort === null || effort.value === null) return html``;
	return field(
		'Effort',
		effort.value === DEFAULT_EFFORT ? html`Claude Code's default` : code(effort.value)
	);
}

// The fields for where the Session sits, each its name and its markup, in the head's order; a fact the page does not have is left out.
export function whereFields(where: SessionWhere): (readonly [string, Html])[] {
	const all: (readonly [string, Html])[] = [
		['Repo', where.repo === null ? html`` : field('Repo', code(where.repo))],
		['Base', where.base === null ? html`` : field('Base', code(where.base))],
		['Branch', where.branch === null ? html`` : field('Branch', code(where.branch))],
		[
			'Build',
			where.build === null
				? html``
				: field(
						'Build',
						html`${escape(ordinal(where.build))} Build${where.building ? ' (building)' : ''}`
					)
		],
		[
			'Try',
			where.attempt === null ? html`` : field('Try', html`${escape(ordinal(where.attempt))} try`)
		],
		['Model', where.model === null ? html`` : field('Model', code(where.model))],
		['Effort', effortField(where.effort)],
		['Login', where.login == null ? html`` : field('Login', code(where.login))]
	];
	return all.filter(([, h]) => h !== '');
}

// The fields and links for where the Session sits; nothing at all where the page knows none of it.
export function whereHtml(where: SessionWhere, links: Links): Html | '' {
	const fields = joinHtml(whereFields(where).map(([, h]) => h));
	const more = linksHtml(where, links);
	if (fields === '' && more === '') return '';
	return html`<section class="run where" aria-label="Where the Session sits">${fields === '' ? '' : html`<dl>${fields}</dl>`}${more}</section>`;
}
