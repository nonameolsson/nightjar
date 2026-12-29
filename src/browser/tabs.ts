// The Logbook's tabs (`tabsHtml` in src/ui-logbook-tabs.ts), by the usual tab pattern: one Tab stop, the arrow keys, Home and End. The open tab is in the address, so a reload or a shared link opens it again, and an address that names a Build, a part of the map or a round of the Review opens the tab that holds it. It runs inside the element it is given, and `startTabs` is the one name it puts in the page's scope. The Logbook page starts it over the whole page, at the foot of this file.

interface TabsPart {
	readonly tabRestore: (was?: Element | null) => void;
	readonly stop: () => void;
}

// Starts the tabs in `within`, whose markup may have arrived after the page loaded, beside the `map` started there. Starting them there again, for another Feature, first ends the ones before.
function startTabs(within: PartRoot, address: PartAddress, map: MapPart | null): TabsPart {
	startTabs.started.get(within)?.stop();
	const ended = new AbortController();
	const { signal } = ended;
	// the tab the person or the address opened; null leaves the one the server drew open
	let tabOpen: string | null = null;
	// the map's sideways scroll as its tab closed, as a browser may forget the scroll of what it does not draw
	let tabMapX: number | undefined;

	const tabButtons = () =>
		Array.from(within.querySelectorAll<HTMLElement>('.lb-tabs [role="tab"]'));
	const tabNamed = (id: string) => within.querySelector<HTMLElement>('#' + CSS.escape(id));
	const tabPanel = (tab: HTMLElement) => {
		const id = tab.getAttribute('aria-controls');
		return id ? tabNamed(id) : null;
	};

	// the link the person followed to a name on this page: the browser takes the focus off it before the address changes
	let tabLink: Element | null = null;

	// draws the tab of this name open and the rest closed; false, and nothing changed, where the page has no such tab
	function tabMark(name: string | null): boolean {
		const tabs = tabButtons();
		if (!tabs.some((t) => t.dataset.tab === name)) return false;
		for (const t of tabs) {
			const on = t.dataset.tab === name;
			t.setAttribute('aria-selected', String(on));
			t.tabIndex = on ? 0 : -1;
			const panel = tabPanel(t);
			if (panel) panel.hidden = !on;
		}
		return true;
	}

	function tabShow(name: string | null): boolean {
		const region = within.querySelector('.wf-map');
		const shown = region !== null && region.closest('[hidden]') === null;
		const x = region?.scrollLeft;
		if (!tabMark(name)) return false;
		tabOpen = name;
		// an emptied To settle has said what it had to
		if (name !== 'settle') tabForget();
		if (region && shown && name !== 'map') tabMapX = x;
		if (region && !shown && name === 'map') {
			// the first time it opens it shows the part in flight, which nothing could measure while the map was not drawn
			// from its start, as a browser may also keep that scroll, and it is another Feature's where these tabs began again
			region.scrollLeft = tabMapX ?? 0;
			if (tabMapX === undefined) map?.mapReveal();
			map?.mapEdge();
		}
		return true;
	}

	// a tab the person picks: the address names it, or, for the map, the part they have open there
	function tabPick(tab: HTMLElement) {
		const name = tab.dataset.tab;
		if (name === undefined || !tabShow(name)) return;
		address.name((name === 'map' && map?.chosen()) || name);
	}

	// opens the tab the address names, or the one that holds the element it names, and brings that element into view. An address that names nothing on the page leaves the tab as it is.
	function tabFollow() {
		const from = tabLink ?? document.activeElement;
		tabLink = null;
		const id = address.named();
		if (id === '' || tabShow(id)) return;
		const named = tabNamed(id);
		const panel = named?.closest<HTMLElement>('[role="tabpanel"]');
		const tab = tabButtons().find((t) => t.getAttribute('aria-controls') === panel?.id);
		if (!named || !tab) return;
		const toRed = id === 'red-check';
		const inMap = tab.dataset.tab === 'map';
		tabShow(tab.dataset.tab ?? null);
		if (inMap) map?.mapReveal();
		// the red check the status box leads to shows its output at once
		if (toRed) named.querySelector('details')?.setAttribute('open', '');
		named.scrollIntoView({ block: inMap ? 'nearest' : 'start' });
		// a link followed out of the tab it was in takes the focus along, as it would be left on nothing, and so does the status box's to the red check
		if (!toRed && !from?.closest('[role="tabpanel"][hidden]')) return;
		// a part's detail on the map takes no focus of its own
		if (named.tabIndex < 0) named.tabIndex = -1;
		named.focus({ preventScroll: true });
	}

	// The To settle tab the person has open after its last thing was settled, or a build took the Feature: the page is drawn without it, so it is put back with one line that says what happened, which the status box carries (`data-settled`), and what their last press said. It goes once they open another tab.
	function tabEmptied(): HTMLElement | null {
		const first = tabButtons()[0];
		const firstPanel = first && tabPanel(first);
		if (!first || !firstPanel) return null;
		const tab = document.createElement('button');
		tab.type = 'button';
		tab.id = 'lb-settle-tab';
		tab.dataset.tab = 'settle';
		tab.setAttribute('role', 'tab');
		tab.setAttribute('aria-controls', 'lb-settle');
		tab.textContent = 'To settle';
		const panel = document.createElement('div');
		panel.id = 'lb-settle';
		panel.className = 'lb-panel';
		panel.tabIndex = 0;
		panel.setAttribute('role', 'tabpanel');
		panel.setAttribute('aria-labelledby', tab.id);
		const said = document.createElement('p');
		said.className = 'empty';
		said.textContent =
			within.querySelector<HTMLElement>('.lb-standing')?.dataset.settled ??
			'Nothing here waits on you now.';
		panel.append(said);
		// where the scripts that send a pick and a call say what they did, as in the tab before it emptied
		for (const at of ['data-said', 'data-call-said']) {
			const line = document.createElement('p');
			line.className = 'lb-said';
			line.setAttribute('role', 'status');
			line.setAttribute(at, '');
			panel.append(line);
		}
		for (const el of [tab, panel]) el.dataset.emptied = '';
		first.after(tab);
		firstPanel.after(panel);
		return panel;
	}
	function tabForget() {
		for (const el of within.querySelectorAll('[data-emptied]')) el.remove();
	}

	// after a live event drew the page again, its first tab open. `was` had the focus before it.
	function tabRestore(was: Element | null = null) {
		if (tabOpen === null || tabMark(tabOpen) || tabOpen !== 'settle') return;
		const panel = tabEmptied();
		tabMark('settle');
		// the control they were on is gone with the rest of the tab
		if (tabLeft(was)) panel?.focus({ preventScroll: true });
	}

	// whether the focus was in To settle, or on its tab, and is now on nothing
	let tabHad = false;
	const tabLeft = (was: Element | null) => tabHad && was !== null && !was.isConnected;
	within.addEventListener(
		'focusin',
		(e) => {
			tabHad =
				e.target instanceof Element && e.target.closest('#lb-settle, #lb-settle-tab') !== null;
		},
		{ signal }
	);

	within.addEventListener(
		'click',
		(e) => {
			if (!(e.target instanceof Element)) return;
			tabLink = e.target.closest('a[href^="#"]');
			const tab = e.target.closest<HTMLElement>('.lb-tabs [role="tab"]');
			if (tab) {
				tabPick(tab);
				return;
			}
			// the status box's button: the tab its move is made in, the focus with it
			const name = e.target.closest<HTMLElement>('[data-opens-tab]')?.dataset.opensTab;
			const to = tabButtons().find((t) => t.dataset.tab === name);
			if (!to) return;
			tabPick(to);
			const panel = tabPanel(to);
			panel?.focus({ preventScroll: true });
			panel?.scrollIntoView({ block: 'nearest' });
		},
		{ signal }
	);
	within.addEventListener(
		'keydown',
		(e) => {
			const tab =
				e.target instanceof Element ? e.target.closest<HTMLElement>('.lb-tabs [role="tab"]') : null;
			// a key pressed with another is the browser's own, as Alt and the left arrow go back
			if (!tab || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
			const tabs = tabButtons();
			const at = tabs.indexOf(tab);
			const to = new Map([
				['ArrowRight', (at + 1) % tabs.length],
				['ArrowLeft', at - 1],
				['Home', 0],
				['End', -1]
			]).get(e.key);
			const next = to === undefined ? undefined : tabs.at(to);
			if (!next) return;
			e.preventDefault();
			tabPick(next);
			next.focus();
		},
		{ signal }
	);
	address.follow(() => {
		// back to the address without a name: the tab the page opens on
		if (address.named() === '') tabShow(tabButtons()[0]?.dataset.tab ?? null);
		else tabFollow();
	}, signal);

	const part: TabsPart = {
		tabRestore,
		stop: () => {
			ended.abort();
			startTabs.started.delete(within);
			tabForget();
		}
	};
	startTabs.started.set(within, part);
	tabFollow();
	return part;
}
// the tabs running in each element
startTabs.started = new WeakMap<object, TabsPart>();

if (document.body.dataset.holdsParts === undefined)
	startTabs(document, startMap.hash, startMap.started.get(document) ?? null);
