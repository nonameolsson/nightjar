// What the Board says to a person who comes back: what changed while they were away, and how many Features wait on them in the tab's own title.
// Each function here runs in the browser as written (the page script inlines it with `String(fn)`), so it uses nothing from outside itself.

// A Feature as the Table's row holds it: its id, its Standing, and its Tickets built, when the row knows them.
export interface GlanceRow {
	readonly id: string;
	readonly state: string;
	readonly built: number | null;
}

// What the person last saw, by Feature id: its Standing and its Tickets built.
export type Glance = Record<string, readonly [string, number | null]>;

// What changed between what the person last saw and now, each by the Features it names.
export interface Changes {
	readonly built: number;
	readonly builtIn: readonly string[];
	readonly pull: readonly string[];
	readonly merged: readonly string[];
	readonly waiting: readonly string[];
}

export function glanceOf(rows: readonly GlanceRow[]): Glance {
	const out: Record<string, readonly [string, number | null]> = {};
	for (const r of rows) out[r.id] = [r.state, r.built];
	return out;
}

// Only a Feature the person saw before counts: one the page had not read then (a Tracker not read yet, a Merged list that grew) is no change of theirs. A Feature that moved into a Standing counts once, in the Standing it is in now.
export function changesSince(before: Glance, rows: readonly GlanceRow[]): Changes {
	let built = 0;
	const builtIn: string[] = [];
	const pull: string[] = [];
	const merged: string[] = [];
	const waiting: string[] = [];
	for (const r of rows) {
		const was = before[r.id];
		if (was === undefined) continue;
		const [state, wasBuilt] = was;
		if (r.built !== null && wasBuilt !== null && r.built > wasBuilt) {
			built += r.built - wasBuilt;
			builtIn.push(r.id);
		}
		if (r.state === state) continue;
		if (r.state === 'pull') pull.push(r.id);
		else if (r.state === 'merged') merged.push(r.id);
		else if (r.state === 'waiting') waiting.push(r.id);
	}
	return { built, builtIn, pull, merged, waiting };
}

// The changes in words, each part with the Standing it leads to, or none when nothing the person would care about moved.
export function changesText(c: Changes): readonly (readonly [string, string])[] {
	const parts: [string, string][] = [];
	if (c.built > 0)
		parts.push(['built', `${String(c.built)} ${c.built === 1 ? 'Ticket' : 'Tickets'} built`]);
	if (c.pull.length > 0)
		parts.push([
			'pull',
			`${String(c.pull.length)} ${c.pull.length === 1 ? 'pull request' : 'pull requests'} opened`
		]);
	if (c.merged.length > 0) parts.push(['merged', `${String(c.merged.length)} merged`]);
	if (c.waiting.length > 0)
		parts.push([
			'waiting',
			c.waiting.length === 1
				? '1 Feature needs you'
				: `${String(c.waiting.length)} Features need you`
		]);
	return parts;
}

// The tab's title: the count of Features waiting on the person first, so a pinned tab says it, then the repo.
export function tabTitle(waiting: number, repo: string): string {
	return `${waiting > 0 ? `(${String(waiting)}) ` : ''}nightjar${repo === '' ? '' : ` · ${repo}`}`;
}

// The tab's icon, in the page's own colours: a crescent on an Ink tile, with an amber dot when a Feature waits on the person.
export function tabIcon(ink: string, paper: string, ask: string, waiting: boolean): string {
	const dot = waiting
		? `<circle cx="24.5" cy="7.5" r="7" fill="${ask}" stroke="${paper}" stroke-width="2"/>`
		: '';
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${ink}"/>` +
		`<circle cx="15" cy="17" r="9" fill="${paper}"/><circle cx="19.5" cy="13.5" r="8" fill="${ink}"/>${dot}</svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
