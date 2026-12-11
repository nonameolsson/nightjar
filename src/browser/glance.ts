// The tab says how many things are the person's move (the run header's count, as Today's Your move counts them), in its title and as an amber dot on its icon, drawn in the page's own tokens.
const repoName = () => {
	const h = document.querySelector('#top h1');
	return h ? h.textContent.trim() : '';
};
const statesNow = () =>
	new Map(
		Array.from(document.querySelectorAll<HTMLElement>('tr[data-id]'))
			.filter((r) => r.dataset.id)
			.map((r) => [r.dataset.id, r.dataset.state] as const)
	);
// the cards a live event can move: the Board's, and Today's, which show the same Features
const CARDS = ':is(.mat, .band) :is(article.entry, article.yrow)[data-id]';
let iconWas = '';
function applyTab() {
	const moves = document.querySelector<HTMLElement>('#cards [data-moves]');
	const waiting = moves ? Number(moves.dataset.moves) || 0 : 0;
	document.title = tabTitle(waiting, repoName());
	const token = (name: string) =>
		getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	const href = tabIcon(token('--ink'), token('--bg'), token('--ask'), waiting > 0);
	if (href === iconWas) return;
	iconWas = href;
	const found = document.getElementById('icon');
	let icon: HTMLLinkElement;
	if (found instanceof HTMLLinkElement) icon = found;
	else {
		icon = document.createElement('link');
		icon.id = 'icon';
		icon.rel = 'icon';
		document.head.append(icon);
	}
	icon.href = href;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTab);
// the theme switch (src/browser/theme.ts) tells the page when it changes the scheme in view
if (typeof document.documentElement?.addEventListener === 'function')
	document.documentElement.addEventListener('nightjar-theme', applyTab);
// A card that moved into Pull request or Waiting on you on this event lands there once, and its Mat's count pulses once; the style stills both under reduced motion.
function glanceBefore() {
	const rings = new Map<string | undefined, string | null>();
	for (const card of document.querySelectorAll<HTMLElement>(CARDS)) {
		const ring = card.querySelector('svg.ring');
		if (!ring) continue;
		const done = ring.querySelector('.ring-done');
		rings.set(card.dataset.id, done ? done.getAttribute('stroke-dasharray') : '0 100');
	}
	return { states: statesNow(), rings };
}
// A Ticket built on this event: its card's ring sweeps from the share it had to the share it has, the one moment the page marks work landing.
function fillRings(rings: Map<string | undefined, string | null>) {
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	for (const card of document.querySelectorAll<HTMLElement>(CARDS)) {
		const done = card.querySelector('svg.ring .ring-done');
		const was = rings.get(card.dataset.id);
		const now = done && done.getAttribute('stroke-dasharray');
		if (!done || !was || now === null || was === now) continue;
		done.animate([{ strokeDasharray: was }, { strokeDasharray: now }], {
			duration: 700,
			easing: 'cubic-bezier(0.16, 1, 0.3, 1)'
		});
	}
}
function arrive(before: Map<string | undefined, string | undefined>) {
	const now = statesNow();
	const landed = new Set<string>();
	for (const card of document.querySelectorAll<HTMLElement>(CARDS)) {
		const id = card.dataset.id;
		const was = before.get(id);
		const is = now.get(id);
		if (was && was !== is && (is === 'pull' || is === 'waiting')) {
			card.classList.add('arrived');
			landed.add(is);
		}
	}
	for (const s of landed) {
		const tally = document.querySelector('.mat[data-state="' + s + '"] .tally');
		if (tally) tally.classList.add('pulse');
	}
}
// Today's window, "since you left": the browser keeps, by repo and nowhere else, where the window starts and when the person last had the page in view. It moves on by itself (windowStart): back after half an hour or more, Done starts when they left; nothing to press clears it.
const leftKey = () => 'nightjar-left:' + repoName();
let since = Date.now();
function keepWindow() {
	try {
		localStorage.setItem(leftKey(), JSON.stringify({ since, seen: Date.now() }));
	} catch {}
}
function openWindow() {
	let kept: unknown = null;
	try {
		const raw = localStorage.getItem(leftKey());
		kept = raw === null ? null : JSON.parse(raw);
	} catch {}
	since = windowStart(kept, Date.now());
	keepWindow();
}
// Done shows the Features that finished inside the window, newest first and at most DONE_SHOWN, says how many and which, and says so when none did
function applyToday() {
	const band = document.querySelector('[data-band="done"]');
	if (!band) return;
	const words = sinceText(since, Date.now());
	let opened = 0;
	let merged = 0;
	// the opened pull requests that sit in Your move: counted, with no card here
	let yours = 0;
	let cards = 0;
	for (const card of band.querySelectorAll<HTMLElement>('[data-at]')) {
		const at = card.dataset.at;
		const inside = !(at !== undefined && Date.parse(at) < since);
		if (card.dataset.yours === undefined) card.hidden = !inside || cards >= DONE_SHOWN;
		if (!inside) continue;
		if (card.dataset.done === 'merged') merged += 1;
		else opened += 1;
		if (card.dataset.yours === undefined) cards += 1;
		else yours += 1;
	}
	const count = opened + merged;
	for (const n of band.querySelectorAll('[data-since]')) n.textContent = words;
	const tally = band.querySelector('[data-done-count]');
	if (tally) tally.textContent = String(count);
	const said = band.querySelector('[data-done-said]');
	if (said) said.textContent = doneText(opened, merged, yours);
	const none = band.querySelector<HTMLElement>('[data-done-none]');
	if (none) none.hidden = count > 0;
	const more = band.querySelector<HTMLElement>('[data-done-more]');
	if (more) {
		more.hidden = cards <= DONE_SHOWN;
		const link = more.querySelector('a');
		if (link)
			link.textContent =
				'and ' + String(cards - DONE_SHOWN) + ' more: every completed Feature in the Table';
	}
}
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'hidden') keepWindow();
	else {
		openWindow();
		applyToday();
	}
});
addEventListener('pagehide', keepWindow);
// a page left open in view still marks the person as here, so a closed laptop counts as leaving
setInterval(() => {
	if (document.visibilityState === 'visible') keepWindow();
}, 60000);
// what glanceBefore took before the swap: each Feature's state and each card's ring
type Glance = {
	states: Map<string | undefined, string | undefined>;
	rings: Map<string | undefined, string | null>;
};
function glanceAfter(before: Glance | null) {
	applyTab();
	if (before) {
		arrive(before.states);
		fillRings(before.rings);
	}
	applyToday();
}
applyTab();
openWindow();
applyToday();
