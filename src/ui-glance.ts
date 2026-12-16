// What the page says to a person who comes back: Today's window, "since you left", and how many Features wait on them in the tab's own title.
// Each function here runs in the browser as written (the page script inlines it with `String(fn)`), so it uses nothing from outside itself.

// Where Today's window starts at `now`, from what the browser kept by repo: `{ since, seen }`, where the window started and when the person last had the page in view (both in ms). It moves on by itself: away for half an hour or more, it starts when the person left; back sooner (a reload, a glance at another tab) it stays where it was. With nothing kept, or nothing that reads, it is the start of the local day.
export function windowStart(kept: unknown, now: number): number {
	const day = new Date(now);
	day.setHours(0, 0, 0, 0);
	const start = day.getTime();
	if (kept === null || typeof kept !== 'object') return start;
	const since: unknown = 'since' in kept ? kept.since : undefined;
	const seen: unknown = 'seen' in kept ? kept.seen : undefined;
	if (typeof seen !== 'number' || !(seen <= now)) return start;
	if (now - seen >= 30 * 60_000) return seen;
	return typeof since === 'number' && since <= seen ? since : start;
}

// The window in words: "today" when it starts at the local day's start, else "since" its time, with the weekday for another day and the date for a week or more.
export function sinceText(since: number, now: number): string {
	const then = new Date(since);
	const day = new Date(now);
	day.setHours(0, 0, 0, 0);
	if (since === day.getTime()) return 'today';
	const time = then.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
	if (then.toDateString() === new Date(now).toDateString()) return `since ${time}`;
	if (now - since < 6 * 86_400_000)
		return `since ${then.toLocaleDateString([], { weekday: 'short' })} ${time}`;
	return `since ${then.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}

// What Done holds, in words: the cards it shows, the pull requests opened and those merged; nothing when neither. A pull request that sits in Your move has no card here, so it is no part of these counts: the band names it by its id, in a line of its own.
export function doneText(opened: number, merged: number): string {
	const parts: string[] = [];
	// no helper function: the page runs this function's own source, where a bundler's name wrapper is undefined
	if (opened > 0)
		parts.push(`${String(opened)} ${opened === 1 ? 'pull request' : 'pull requests'} opened`);
	if (merged > 0) parts.push(`${String(merged)} merged`);
	return parts.join(', ');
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
