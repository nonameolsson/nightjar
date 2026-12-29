// The map of a build, or of a Workflow (`MAP_SCRIPT` in src/ui-map.ts), run inside the element it is given. `startMap` is the one name this script puts in the page's scope. A Logbook page and a Workflow's page start it over the whole page, at the foot of this file; a page that starts its parts itself says so (`data-holds-parts` on its body).

// What a part of the Logbook leaves in the address, and how it follows one, as the page that holds it makes its addresses. A name is a tab's, or the id of an element: a part of the map, a round, a fix, a Build.
interface PartAddress {
	// the name in the address now, '' where it has none
	readonly named: () => string;
	// puts a name in the address, with no step for Back
	readonly name: (name: string) => void;
	// calls `moved` each time the address changes, until `ended`
	readonly follow: (moved: () => void, ended: AbortSignal) => void;
}
// what a part's script works inside: an element, or the whole page
interface PartRoot extends ParentNode {
	addEventListener(
		type: 'click',
		then: (e: MouseEvent) => void,
		options: AddEventListenerOptions
	): void;
	addEventListener(
		type: 'keydown',
		then: (e: KeyboardEvent) => void,
		options: AddEventListenerOptions
	): void;
	addEventListener(
		type: 'focusin' | 'scroll',
		then: (e: Event) => void,
		options: AddEventListenerOptions
	): void;
}
interface MapPart {
	// the part, round or fix the person has open
	readonly chosen: () => string | null | undefined;
	readonly mapReveal: () => void;
	readonly mapEdge: () => void;
	readonly mapRestore: (x?: number) => void;
	// closes what is open, for an address that names none
	readonly mapShut: () => void;
	readonly stop: () => void;
}

// Starts the map in `within`, whose markup may have arrived after the page loaded. Starting it there again, for another Feature, first ends the one before.
function startMap(within: PartRoot, address: PartAddress): MapPart {
	startMap.started.get(within)?.stop();
	const ended = new AbortController();
	const { signal } = ended;
	let mapChosen: string | null | undefined = null;
	let mapView: string | null | undefined = null;
	const mapLoop = () => within.querySelector<HTMLElement>('.wf-loop');
	const mapRegion = () => within.querySelector('.wf-map');
	const mapNamed = (id: string) => within.querySelector<HTMLElement>('#' + CSS.escape(id));
	// what the map itself holds: the page round it may use the same attribute, as the factory's open Feature is a `data-open` too
	const mapAll = (selector: string) =>
		Array.from(mapLoop()?.querySelectorAll<HTMLElement>(selector) ?? []);
	const mapPressed = (e: Event, selector: string) => {
		const el = e.target instanceof Element ? e.target.closest<HTMLElement>(selector) : null;
		return el && mapLoop()?.contains(el) ? el : null;
	};
	// whether the map runs on past the region's left or right edge, which fades it on that side
	function mapEdge() {
		const region = mapRegion();
		if (!region) return;
		region.classList.toggle('wf-less', region.scrollLeft > 1);
		region.classList.toggle(
			'wf-more',
			region.scrollWidth - 1 > region.scrollLeft + region.clientWidth
		);
	}
	// scrolls the map sideways so the open box, or with none open the ring of the part in flight, or else the last part that is the person's move, shows clear of the edges' fades, in the middle of the region, unless it shows already
	function mapReveal() {
		const region = mapRegion();
		const yours = region?.querySelectorAll('.lb-is-handed > a');
		const box =
			region?.querySelector('a.wm-on') ??
			region?.querySelector('.wm-run') ??
			yours?.item(yours.length - 1);
		if (!region || !box) return;
		const b = box.getBoundingClientRect();
		const r = region.getBoundingClientRect();
		const fade = 56;
		const clipped =
			(r.left + fade > b.left && region.scrollLeft > 1) ||
			(b.right > r.right - fade && region.scrollWidth - 1 > region.scrollLeft + region.clientWidth);
		if (clipped) region.scrollLeft += b.left + b.width / 2 - (r.left + r.width / 2);
		mapEdge();
	}
	function mapSelect(id: string | null | undefined, reveal = true): boolean {
		const panel = id ? mapNamed(id) : null;
		const loop = mapLoop();
		if (!loop || !panel || !panel.classList.contains('wf-box')) return false;
		for (const p of loop.querySelectorAll<HTMLElement>('.wf-box')) p.hidden = p !== panel;
		for (const a of mapAll('[data-box]')) {
			const on = a.dataset.box === id;
			a.classList.toggle('wm-on', on);
			if (on) a.setAttribute('aria-current', 'true');
			else a.removeAttribute('aria-current');
		}
		// a Review's round or fix, on the map and as a row of the phone's list, says whether its entries are the panel that shows
		for (const o of mapAll('[data-open]'))
			o.setAttribute('aria-expanded', String(o.dataset.open === id));
		if (reveal) {
			// a box the person picks brings its detail in; a live swap keeps it still
			panel.classList.remove('wf-in');
			// eslint-disable-next-line @typescript-eslint/no-meaningless-void-operator -- reading it restarts the detail's entrance
			void panel.offsetWidth;
			panel.classList.add('wf-in');
			mapReveal();
		}
		return true;
	}
	// draws the map with no part open
	function mapShut() {
		for (const p of mapAll('.wf-box')) p.hidden = true;
		for (const a of mapAll('[data-box].wm-on')) {
			a.classList.remove('wm-on');
			a.removeAttribute('aria-current');
		}
		for (const o of mapAll('[data-open][aria-expanded="true"]'))
			o.setAttribute('aria-expanded', 'false');
		mapChosen = null;
		mapSay(null);
	}
	// closes the part a person picked, back to none open, as a Logbook's map opens with: the address then names the map's tab. A Workflow's page always has one open (`data-first`), so there it does nothing
	function mapClose(): boolean {
		const loop = mapLoop();
		const on = loop?.querySelector('[data-box].wm-on');
		// not one in a tab that is closed, which the person does not see
		if (!loop || loop.dataset.first || !on || loop.closest('[hidden]')) return false;
		mapShut();
		address.name('map');
		return true;
	}
	// tells a screen reader which box's detail now shows, as the panel changes in place, or nothing where none is open. The map has a line of its own for it, as a Logbook page's To settle tab has one too (`data-said`, src/browser/reply.ts)
	function mapSay(id: string | null) {
		const said = mapLoop()?.querySelector<HTMLElement>('[data-map-said]');
		const panel = id === null ? null : mapNamed(id);
		if (said) said.textContent = panel ? 'Showing ' + (panel.getAttribute('aria-label') ?? '') : '';
	}
	function mapShow(view: string) {
		const loop = mapLoop();
		if (!loop) return;
		loop.dataset.view = view;
		for (const x of loop.querySelectorAll<HTMLElement>('button[data-show]'))
			x.setAttribute('aria-pressed', String(x.dataset.show === view));
	}
	// after a live page's content comes again: the view and the open box the person chose, and the map's sideways scroll where it was. A Workflow's page names the box it opens on (`data-first`); a Logbook names none, so no part is open until a person picks one
	function mapRestore(x?: number) {
		if (mapView) mapShow(mapView);
		const loop = mapLoop();
		const kept = typeof x === 'number';
		if (!mapSelect(mapChosen, !kept) && !mapSelect(loop?.dataset.first, !kept) && !kept)
			mapReveal();
		const region = mapRegion();
		if (region && kept) region.scrollLeft = x;
		mapEdge();
	}
	// opens the entries of a round or a fix under the map, or, where they are open, gives the page back to the Review's own panel; the control keeps the focus, and the address names what shows (`#review-round-2`)
	function mapOpen(control: HTMLElement | SVGElement) {
		const was = control.getAttribute('aria-expanded') === 'true';
		const target = was ? control.dataset.part : control.dataset.open;
		if (!target || !mapSelect(target)) return;
		mapChosen = target;
		// a screen reader hears which entries now show, as it does for a part
		mapSay(target);
		address.name(target);
		// a row of the phone's list opens a panel that may sit below the fold: bring it into view
		if (!was && control.closest('.lb-stack'))
			mapNamed(target)?.scrollIntoView({ block: 'nearest' });
	}
	within.addEventListener(
		'keydown',
		(e) => {
			const t = e.target instanceof Element ? e.target : null;
			// a round on the map is a group, not a button, so it answers Enter and Space itself
			if (
				(e.key === 'Enter' || e.key === ' ') &&
				t instanceof SVGElement &&
				t.matches('g[data-open]')
			) {
				e.preventDefault();
				mapOpen(t);
				return;
			}
			// Escape closes the entries open, and leaves the focus where it is; typing in a field of the page (a reply, a note) keeps its own Escape
			const typing =
				t instanceof HTMLElement && t.matches('input, textarea, select, [contenteditable]');
			if (e.key === 'Escape' && !e.defaultPrevented && !typing) {
				const [open] = mapAll('[data-open][aria-expanded="true"]');
				// not one in a tab that is closed, which the person does not see
				if (open && !open.closest('[hidden]')) mapOpen(open);
				else mapClose();
			}
		},
		{ signal }
	);
	within.addEventListener(
		'click',
		(e) => {
			const control = mapPressed(e, '[data-open]');
			if (control) {
				mapOpen(control);
				return;
			}
			const a = mapPressed(e, 'a[data-box]');
			const box = a ? a.dataset.box : undefined;
			// a second press on the open part closes it
			if (a?.classList.contains('wm-on') && mapClose()) e.preventDefault();
			else if (box !== undefined && mapSelect(box)) {
				e.preventDefault();
				mapChosen = box;
				address.name(box);
				mapSay(box);
				// a row of the table opens a detail that may sit below the fold: bring it into view
				if (a?.closest('.wf-table')) mapNamed(box)?.scrollIntoView({ block: 'nearest' });
			}
			const b = mapPressed(e, 'button[data-show]');
			if (b) {
				const show = b.dataset.show;
				mapView = show;
				if (show !== undefined) mapShow(show);
			}
		},
		{ signal }
	);
	within.addEventListener(
		'scroll',
		(e) => {
			if (e.target instanceof Element && e.target.classList.contains('wf-map')) mapEdge();
		},
		{ capture: true, signal }
	);
	addEventListener('resize', mapEdge, { signal });
	address.follow(() => {
		const id = address.named();
		if (mapSelect(id)) mapChosen = id;
	}, signal);

	const part: MapPart = {
		chosen: () => mapChosen,
		mapReveal,
		mapEdge,
		mapRestore,
		mapShut,
		// ends it, and takes back what the person did to the map, as an element that is drawn anew in place keeps its scroll
		stop: () => {
			ended.abort();
			startMap.started.delete(within);
			mapShut();
			if (mapView) mapShow('map');
			const region = mapRegion();
			if (region) region.scrollLeft = 0;
		}
	};
	startMap.started.set(within, part);

	// a Workflow's page opens on its table on a phone, where the map would show only a box and a half; the switch still brings the map
	if (mapLoop()?.closest('.wf-plan') && matchMedia('(max-width: 760px)').matches) mapShow('table');
	const first = address.named();
	if (mapSelect(first)) mapChosen = first;
	else mapRestore();
	return part;
}
// the map running in each element
startMap.started = new WeakMap<object, MapPart>();
// the address of a page that names a tab or a part after its `#`
startMap.hash = {
	named: () => decodeURIComponent(location.hash.slice(1)),
	name: (name) => {
		history.replaceState(null, '', '#' + encodeURIComponent(name));
	},
	follow: (moved, ended) => {
		addEventListener('hashchange', moved, { signal: ended });
	}
} satisfies PartAddress;

if (document.body.dataset.holdsParts === undefined) startMap(document, startMap.hash);
