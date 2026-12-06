// What the Session page's header says of where the Session sits (src/session-where.ts): the repo, the base branch and the Feature's branch, which Build of the Feature it belongs to, its try, its model and effort, and the links on from it: its Feature's Logbook at that Build, its commit on the Code host (or the branch's compare view while it builds) and the draft pull request. A fact the page does not have leaves its field out, but for an effort a ledger line from before it was recorded, which says it is not recorded.
import { escapeHtml as escape } from './markdown.js';
import { DEFAULT_EFFORT } from './session.js';
import type { SessionWhere } from './session-where.js';
import { buildAnchor } from './ui-fleet.js';
import { EXTERNAL, featureHref, safeUrl, type Links } from './ui-links.js';
import { ordinal } from './view-text.js';

// The Feature's Logbook, at the Build the Session belongs to where the Logbook names one. `where` null is a Session read with no Builds: the Logbook as a whole.
export function sessionLogbookLink(feature: string, where: SessionWhere | null): string {
	const page =
		where === null || where.home || where.repo === null
			? featureHref(feature)
			: featureHref(feature, where.repo);
	const build = where?.build ?? null;
	return build === null ? page : `${page}#${buildAnchor(build)}`;
}

const field = (name: string, value: string) => `<div><dt>${name}</dt><dd>${value}</dd></div>`;
const code = (text: string) => `<code>${escape(text)}</code>`;
// A link to the Code host, which opens in a tab of its own; `text` is HTML, `title` plain
const out = (href: string, text: string, title: string) =>
	`<a class="open ext" href="${escape(href)}" ${EXTERNAL} title="${escape(title)}">${text}</a>`;

// A commit's id as people read it: its first seven characters
const shortSha = (sha: string) => sha.slice(0, 7);

// The links on from the Session, each where it exists
function linksHtml(where: SessionWhere, links: Links): string {
	const found: string[] = [];
	if (where.commit !== null) {
		const href = links.commit(where.commit);
		if (href !== null && safeUrl(href))
			found.push(out(href, `Open the commit ${code(shortSha(where.commit))}`, 'Open the commit'));
	}
	if (where.building && where.branch !== null) {
		const href = links.compare(where.branch, where.base);
		if (href !== null && safeUrl(href))
			found.push(out(href, escape("Compare the Feature's branch"), "Compare the Feature's branch"));
	}
	if (where.pullUrl !== null && safeUrl(where.pullUrl))
		found.push(out(where.pullUrl, 'Open the draft pull request', 'Open the draft pull request'));
	return found.length === 0 ? '' : `<p class="more">${found.join(' ')}</p>`;
}

// The effort the ledger line names; a line from before effort was recorded says so, and a Session with no line yet shows none
function effortField(effort: SessionWhere['effort']): string {
	if (effort === null) return '';
	return field(
		'Effort',
		effort.value === null
			? 'not recorded'
			: effort.value === DEFAULT_EFFORT
				? "Claude Code's default"
				: code(effort.value)
	);
}

// The fields and links for where the Session sits; nothing at all where the page knows none of it.
export function whereHtml(where: SessionWhere, links: Links): string {
	const fields =
		(where.repo === null ? '' : field('Repo', code(where.repo))) +
		(where.base === null ? '' : field('Base', code(where.base))) +
		(where.branch === null ? '' : field('Branch', code(where.branch))) +
		(where.build === null
			? ''
			: field('Build', `${ordinal(where.build)} Build${where.building ? ' (building)' : ''}`)) +
		(where.attempt === null ? '' : field('Try', `${ordinal(where.attempt)} try`)) +
		(where.model === null ? '' : field('Model', code(where.model))) +
		effortField(where.effort);
	const more = linksHtml(where, links);
	if (fields === '' && more === '') return '';
	return `<section class="run where" aria-label="Where the Session sits">${fields === '' ? '' : `<dl>${fields}</dl>`}${more}</section>`;
}
