// The live updates of a Feature's Logbook (`LOGBOOK_SCRIPT` in src/ui.ts), inside the element they are given: the running Session's time, and what a drawing that comes again keeps, with the map's motion. `startLive` is the one name this script puts in the page's scope. The Logbook page starts it at the foot of this file, on the element its events are drawn in.

interface LbFxSnap {
	readonly marks: ReadonlySet<string>;
	readonly here: DOMRect | null;
}
// what the map and the tabs of the same element put back after a drawing, where the page runs them
interface LiveBeside {
	readonly mapRestore?: MapPart['mapRestore'] | undefined;
	readonly tabRestore?: TabsPart['tabRestore'] | undefined;
}
interface LivePart {
	// runs `put`, which puts the same Feature's next drawing in, and keeps the folds the person opened, the focus and the map's scroll through it; another Feature's needs a new start
	readonly redraw: (put: () => void) => void;
	readonly stop: () => void;
}

// Starts the live updates in `within`. Starting them there again, for another Feature, first ends the ones before.
function startLive(within: HTMLElement, beside: () => LiveBeside): LivePart {
	startLive.started.get(within)?.stop();
	// the running Session's time, from when its step began
	function tick() {
		const now = Date.now();
		for (const t of within.querySelectorAll<HTMLElement>('time[data-since]')) {
			const since = t.dataset.since;
			if (since !== undefined) t.textContent = elapsed(now - Date.parse(since));
		}
	}
	// Motion on the Logbook map (DESIGN.md's Quiet Motion Rule). It runs only on a change a live event brings, never on a load: `lbFxSnap` is taken before the new markup goes in, and `lbFxPlay` compares after. Only transform and opacity move, so no layout does; under reduced motion each is a fade.
	// a part handed back takes the handed mark (`.lb-handed` and its bang, `stateMark` in src/ui-logbook-map.ts), on the Review's header and the draft pull request's box alike
	const lbFxMarks =
		'.lb-done, .lb-yours, .lb-handed, .lb-bang, .lb-loopmark, .lb-failed, .lb-cross';
	const lbFxEase = 'cubic-bezier(0.16, 1, 0.3, 1)';
	const lbFxLayout = 'cubic-bezier(0.2, 0, 0, 1)';
	// where a mark sits on the map: the ids of the groups round it, never an address, which another list or search on the factory changes, and its place among the marks of that shape there
	function lbFxKeys(map: Element): Map<Element, string> {
		const seen = new Map<string, number>();
		const keys = new Map<Element, string>();
		for (const m of map.querySelectorAll(lbFxMarks)) {
			const path: string[] = [];
			for (let e: Element | null = m.parentElement; e && e !== map; e = e.parentElement) {
				for (const a of ['data-round', 'data-fix', 'data-axis', 'data-box'])
					if (e.hasAttribute(a)) path.push(a + '=' + (e.getAttribute(a) ?? ''));
			}
			const base = path.join('/') + '|' + (m.getAttribute('class') ?? '');
			const at = seen.get(base) ?? 0;
			seen.set(base, at + 1);
			keys.set(m, base + '|' + String(at));
		}
		return keys;
	}
	function lbFxSnap(): LbFxSnap | null {
		const map = within.querySelector('.wm-svg');
		// a map in a tab that is closed plays nothing, now or as it opens
		if (!map || map.closest('[hidden]')) return null;
		return {
			marks: new Set(lbFxKeys(map).values()),
			here: map.querySelector('.wm-run')?.getBoundingClientRect() ?? null
		};
	}
	function lbFxPlay(was: LbFxSnap | null) {
		const map = within.querySelector('.wm-svg');
		if (!was || !map || typeof map.animate !== 'function') return;
		const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const fade = (el: Element) =>
			el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
		// a ring that opens round a mark once and goes
		const ring = (m: Element, tone: 'done' | 'ask', ms: number) => {
			const r = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
			r.setAttribute('class', tone === 'done' ? 'lb-ring lb-ring-done' : 'lb-ring lb-ring-ask');
			if (m instanceof SVGGraphicsElement) {
				const b = m.getBBox();
				r.setAttribute('cx', String(b.x + b.width / 2));
				r.setAttribute('cy', String(b.y + b.height / 2));
				r.setAttribute('r', String(Math.max(b.width, b.height) / 2 + 1));
			}
			m.parentNode?.insertBefore(r, m.nextSibling);
			const a = r.animate(
				[
					{ opacity: 0.7, transform: 'scale(1)' },
					{ opacity: 0, transform: 'scale(2.2)' }
				],
				{ duration: ms, easing: lbFxEase }
			);
			a.onfinish = () => {
				r.remove();
			};
		};
		for (const [m, key] of lbFxKeys(map)) {
			if (was.marks.has(key)) continue;
			if (calm) {
				fade(m);
				continue;
			}
			const cls = m.getAttribute('class') ?? '';
			if (cls.includes('lb-done')) ring(m, 'done', 600);
			else if (cls.includes('lb-yours')) {
				m.animate(
					[
						{ opacity: 0, transform: 'rotate(-90deg) scale(0.6)' },
						{ opacity: 1, transform: 'none' }
					],
					{ duration: 380, easing: lbFxEase }
				);
				ring(m, 'ask', 760);
			} else if (cls.includes('lb-handed') || cls.includes('lb-bang')) {
				// the map turns amber: the handed mark turns in once, its disc with one amber ring, and never loops
				m.animate(
					[
						{ opacity: 0, transform: 'rotate(-90deg) scale(0.6)' },
						{ opacity: 1, transform: 'none' }
					],
					{ duration: 380, easing: lbFxEase }
				);
				if (cls.includes('lb-handed')) ring(m, 'ask', 760);
			} else if (cls.includes('lb-failed') || cls.includes('lb-cross'))
				// a fix's red cross draws once, growing from its centre
				m.animate(
					[
						{ opacity: 0, transform: 'scale(0.4)' },
						{ opacity: 1, transform: 'none' }
					],
					{ duration: 320, easing: lbFxEase }
				);
			else
				m.animate(
					[
						{ opacity: 0, transform: 'rotate(-120deg) scale(0.7)' },
						{ opacity: 1, transform: 'none' }
					],
					{ duration: 320, easing: lbFxEase }
				);
		}
		// the here ring goes to the next part
		const now = map.querySelector('.wm-run');
		if (now && was.here) {
			const b = now.getBoundingClientRect();
			const dx = was.here.left - b.left;
			const dy = was.here.top - b.top;
			// a ring that changes size on its way (a box to the Review's columns) fades in at its new place, as a slide would draw it in the wrong size
			const resized =
				Math.abs(was.here.width - b.width) > 2 || Math.abs(was.here.height - b.height) > 2;
			if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
				now.animate(
					calm || resized
						? [{ opacity: 0 }, { opacity: 1 }]
						: [{ transform: `translate(${String(dx)}px, ${String(dy)}px)` }, { transform: 'none' }],
					{ duration: calm ? 240 : 360, easing: lbFxLayout }
				);
		}
	}
	function redraw(put: () => void) {
		const { mapRestore, tabRestore } = beside();
		const opened = Array.from(within.querySelectorAll<HTMLElement>('details[open]')).map(
			(d) => d.dataset.key
		);
		const on = document.activeElement;
		// the focus elsewhere on the page is not this element's to move
		const was = on && (typeof within.contains !== 'function' || within.contains(on)) ? on : null;
		const href = was && was.tagName === 'A' ? was.getAttribute('href') : null;
		const tabOf = (a: Element) => a.closest('[role="tabpanel"]')?.id;
		const tab = was && href !== null ? tabOf(was) : undefined;
		const fold =
			was && was.tagName === 'SUMMARY' && was.parentNode instanceof HTMLElement
				? was.parentNode.dataset.key
				: null;
		const mapX = within.querySelector('.wf-map')?.scrollLeft;
		const fxWas = lbFxSnap();
		put();
		// first of all, so nothing below reads or moves what a closed tab holds
		if (typeof tabRestore === 'function') tabRestore(was);
		lbFxPlay(fxWas);
		if (typeof mapRestore === 'function') mapRestore(mapX);
		for (const d of within.querySelectorAll<HTMLDetailsElement>('details[data-key]'))
			if (opened.includes(d.dataset.key)) d.open = true;
		// To settle and the status box are drawn again, their folds as the person left them: the page's actions script (src/browser/session-actions.ts) puts back a press waiting for its second and what the last one said, and its reply script (src/browser/reply.ts) what the person picked and typed, and may open the next issue to answer
		if (typeof CustomEvent === 'function') within.dispatchEvent(new CustomEvent('head-drawn'));
		// the link they were on most often still has the focus; one drawn anew is found by its address, in the tab it was in, as another tab may link the same place
		const back = href
			? document.activeElement === was && was?.getAttribute('href') === href
				? null
				: Array.from(within.querySelectorAll<HTMLElement>('a[href]')).find(
						(a) => a.getAttribute('href') === href && tabOf(a) === tab
					)
			: fold
				? Array.from(within.querySelectorAll<HTMLElement>('details[data-key]'))
						.find((d) => d.dataset.key === fold)
						?.querySelector('summary')
				: null;
		if (back) back.focus({ preventScroll: true });
		tick();
	}
	tick();
	const ticking = setInterval(tick, 1000);
	const part: LivePart = {
		redraw,
		stop: () => {
			clearInterval(ticking);
			startLive.started.delete(within);
		}
	};
	startLive.started.set(within, part);
	return part;
}
// the live updates running in each element
startLive.started = new WeakMap<object, LivePart>();

{
	const panels = document.getElementById('panels');
	const events = panels?.dataset.events;
	if (panels && events !== undefined) {
		// the map's and the tabs' scripts start after this one, so each event looks for them anew
		const live = startLive(panels, () => ({
			mapRestore:
				typeof startMap === 'function' ? startMap.started.get(document)?.mapRestore : undefined,
			tabRestore:
				typeof startTabs === 'function' ? startTabs.started.get(document)?.tabRestore : undefined
		}));
		new EventSource(events).onmessage = (e: MessageEvent<string>) => {
			const drawn: unknown = JSON.parse(e.data);
			if (typeof drawn !== 'string') return;
			live.redraw(() => {
				swapIn(panels, drawn);
			});
		};
	}
}
