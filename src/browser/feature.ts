// the drawer's refresh, which the panels script calls after each event when it is there
// eslint-disable-next-line no-var -- a classic script's global, which `globalThis.refreshDrawer` sets below
declare var refreshDrawer: (() => void) | undefined;

(() => {
	const dialog = document.getElementById('feature');
	const content = document.getElementById('feature-body');
	const top = document.getElementById('feature-top');
	// a page without the drawer has nothing to open
	if (!(dialog instanceof HTMLDialogElement) || !content || !top) return;
	// counts the reads, so the answer to one since closed or left behind is dropped
	let reading = 0;
	let opener: string | null | undefined = null;
	const at = document.getElementById('feature-at');
	const nameplate = document.getElementById('feature-name');
	const said = document.getElementById('feature-said');
	const steps = document.getElementById('feature-steps');
	const previous = document.getElementById('feature-previous');
	const next = document.getElementById('feature-next');
	// the list the drawer was opened from, by its name on the page ("Your move"), and where in it the Feature shown last stood, so a Feature that leaves the list, as one given the Go does, leaves its place to the one after it
	let list: string | null = null;
	let place = 0;
	// the markup last copied into the top, so an event that changed nothing for this Feature leaves it alone
	let copied: string | null = null;
	// The open drawer is an entry of its own in the browser's history, on the same address, so Back closes it, a reload opens it again and Forward returns to it: the Feature it shows is kept in the entry's state
	const drawerAt = (state: unknown): string | null => {
		const id: unknown =
			typeof state === 'object' && state !== null ? Reflect.get(state, 'drawer') : null;
		return typeof id === 'string' ? id : null;
	};
	const remember = (id: string) => {
		if (drawerAt(history.state) === id) return;
		if (dialog.open) history.replaceState({ drawer: id }, '');
		else history.pushState({ drawer: id }, '');
	};
	const drawerOf = (id: string | undefined) =>
		Array.from(document.querySelectorAll<HTMLElement>('[data-drawer]')).find(
			(n) => n.dataset.drawer === id
		);
	const controls = () => Array.from(top.querySelectorAll<HTMLElement>('a[href], button, summary'));
	// says it to a screen reader, whose focus is elsewhere in the drawer
	const say = (text: string) => {
		if (said) said.textContent = text;
	};
	// the titles of the list as the page shows it now, one for each Feature; the ids a card says it waits on are in no list
	const listed = (): HTMLElement[] => {
		const box = Array.from(document.querySelectorAll<HTMLElement>('[data-list]')).find(
			(n) => n.dataset.list === list && n.offsetParent !== null
		);
		const seen = new Set<string | undefined>();
		return Array.from(box?.querySelectorAll<HTMLElement>('button.open[data-feature]') ?? []).filter(
			(b) => {
				if (b.offsetParent === null || b.closest('.waits') || seen.has(b.dataset.feature))
					return false;
				seen.add(b.dataset.feature);
				return true;
			}
		);
	};
	// The Feature a step leads to: the one after or before the one shown, or, once it left the list, the one now in its place or before it
	const neighbour = (by: 1 | -1): HTMLElement | undefined => {
		const titles = listed();
		const here = titles.findIndex((b) => b.dataset.feature === opener);
		return here === -1 ? titles[by === 1 ? place : place - 1] : titles[here + by];
	};
	// the bar says where in the list the Feature is; the buttons stay in the tab order at either end, so a press that reaches it keeps its focus
	const drawBar = () => {
		if (nameplate) nameplate.textContent = top.querySelector('h2')?.textContent.trim() ?? '';
		if (!steps || !at) return;
		const titles = listed();
		const here = titles.findIndex((b) => b.dataset.feature === opener);
		if (here !== -1) place = here;
		steps.hidden = list === null || titles.length === 0 || (titles.length === 1 && here === 0);
		if (list === null) return;
		at.textContent =
			here === -1
				? `No longer in ${list}`
				: `${String(here + 1)} of ${String(titles.length)} in ${list}`;
		previous?.setAttribute('aria-label', `Previous Feature in ${list}`);
		next?.setAttribute('aria-label', `Next Feature in ${list}`);
		previous?.setAttribute('aria-disabled', String(neighbour(-1) === undefined));
		next?.setAttribute('aria-disabled', String(neighbour(1) === undefined));
	};
	// a link in the drawer to a Logbook or a Session names the view the drawer is open over, as a card's own link does, so the page it opens leads back there
	const stamp = (root: HTMLElement) => {
		const view = document.getElementById('panels')?.dataset.view;
		if (view === undefined) return;
		for (const a of root.querySelectorAll<HTMLAnchorElement>(
			'a[href^="/features/"], a[href^="/sessions/"]'
		)) {
			const url = new URL(a.getAttribute('href') ?? '', location.href);
			url.searchParams.set('from', view);
			a.setAttribute('href', url.pathname + url.search + url.hash);
		}
	};
	// morphs the opener's drawer content from the page into the top, so what did not change stays as it was, the control with focus among it; one the morph had to replace hands focus to the control in its place
	const fill = () => {
		const from = opener === null ? null : drawerOf(opener);
		const html = from ? from.innerHTML : '';
		if (html === copied) return drawBar();
		copied = html;
		const focused = top.contains(document.activeElement) ? document.activeElement : null;
		const was = focused ? controls().findIndex((c) => c === focused) : -1;
		swapIn(top, html);
		stamp(top);
		// a press on Give the Go stands as it does on the views under the drawer
		if (typeof applyGo === 'function') applyGo();
		// and what a press of Keep this change or Undo it said stays beside it
		if (typeof callShow === 'function') callShow();
		drawBar();
		const back = was >= 0 && !top.contains(focused) ? controls()[was] : null;
		if (back) back.focus();
		if (typeof tick === 'function') tick();
	};
	// the page's script calls this after each event, so the build in flight stays live in an open drawer
	globalThis.refreshDrawer = () => {
		if (dialog.open) fill();
	};
	const unreachable = (id: string, href: string | null) => {
		content.textContent = '';
		const p = document.createElement('p');
		p.className = 'fault';
		p.setAttribute('role', 'alert');
		p.textContent = 'could not reach nightjar ui to read ' + id + '; is it still running?';
		content.appendChild(p);
		if (!href) return;
		const a = document.createElement('a');
		a.className = 'act ext';
		a.href = href;
		a.target = '_blank';
		a.rel = 'noreferrer noopener';
		a.textContent = 'Open it on the Tracker';
		const q = document.createElement('p');
		q.appendChild(a);
		content.appendChild(q);
	};
	// what the panel holds while the Tracker is read: its two headings at once, so the wait shows where the words will be
	const LOADING =
		'<div class="fwait"><h3>Spec</h3><i></i></div><div class="fwait"><h3>Tickets</h3><i></i></div><p class="empty">loading from the Tracker</p>';
	// how long the person rests on a Feature they stepped to before it is read, so holding j asks the Tracker for none on the way
	const REST_MS = 350;
	const rest = () =>
		new Promise<void>((done) => {
			setTimeout(done, REST_MS);
		});
	const openFeature = async (button: HTMLElement, stepped = false) => {
		const id = button.dataset.feature;
		if (id === undefined) return;
		const n = ++reading;
		if (!stepped) {
			list = button.closest('.waits')
				? null
				: (button.closest<HTMLElement>('[data-list]')?.dataset.list ?? null);
			place = 0;
		}
		opener = id;
		copied = null;
		fill();
		// only a Feature the page reads from the Tracker has a spec and Tickets to fetch
		const reads = button.dataset.read !== undefined;
		swapIn(content, reads ? LOADING : '');
		remember(id);
		if (!dialog.open) dialog.showModal();
		dialog.scrollTop = 0;
		shade();
		if (stepped) say(`${nameplate?.textContent ?? id}, ${at?.textContent ?? ''}`);
		if (!reads) return;
		// the id beside the title links to the Feature on the Tracker
		const row = button.closest('.who, tr, li');
		const link = row && row.querySelector('a.ext[href]');
		const href = link ? link.getAttribute('href') : null;
		if (stepped) {
			await rest();
			if (n !== reading) return;
		} else say('Loading the spec and Tickets from the Tracker');
		try {
			const answer = await fetch(FEATURE_PATH + '?id=' + encodeURIComponent(id), {
				cache: 'no-store'
			});
			const html = await answer.text();
			if (n === reading) {
				swapIn(content, html);
				stamp(content);
				say(answer.ok ? 'Spec and Tickets loaded' : '');
			}
		} catch {
			if (n === reading) unreachable(id, href);
		}
	};
	// the bar takes the Feature's name once its heading is under it
	const shade = () => {
		const bar = dialog.querySelector<HTMLElement>('.fp-bar');
		const head = top.querySelector<HTMLElement>('h2');
		dialog.dataset.scrolled = String(
			bar !== null &&
				head !== null &&
				dialog.scrollTop > 0 &&
				head.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom
		);
	};
	dialog.addEventListener('scroll', shade, { passive: true });
	// The next or the previous Feature of the list, in the same drawer. A focus in what the step replaces goes to the button that does the same step.
	const step = (by: 1 | -1) => {
		const title = neighbour(by);
		if (title === undefined) return;
		const on = document.activeElement;
		if (top.contains(on) || content.contains(on)) (by === 1 ? next : previous)?.focus();
		void openFeature(title, true);
	};
	previous?.addEventListener('click', () => step(-1));
	next?.addEventListener('click', () => step(1));
	dialog.addEventListener('keydown', (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey || (e.key !== 'j' && e.key !== 'k')) return;
		e.preventDefault();
		step(e.key === 'j' ? 1 : -1);
	});
	// a title in the panels opens its drawer
	const panels = document.getElementById('panels');
	if (panels)
		panels.addEventListener('click', (e) => {
			const target = e.target;
			if (!(target instanceof Element)) return;
			const button = target.closest<HTMLElement>('button[data-feature]');
			if (button) return void openFeature(button);
			// a Your move row opens its drawer from anywhere but its links and buttons, as its hover fills the whole row; a drag that selected text is no click
			const row = target.closest('article.yrow');
			if (!row || target.closest('a, button') || String(getSelection() ?? '') !== '') return;
			const title = row.querySelector<HTMLElement>('button[data-feature]');
			if (title) void openFeature(title);
		});
	const closer = dialog.querySelector('[data-close]');
	if (closer) closer.addEventListener('click', () => dialog.close());
	// a click on the backdrop, beside the panel, closes it as Escape does
	dialog.addEventListener('click', (e) => {
		if (e.target === dialog) dialog.close();
	});
	dialog.addEventListener('close', () => {
		reading++;
		copied = null;
		// emptied once its slide out (160ms, in the style) is over, so it leaves with what it showed; a drawer opened again meanwhile keeps its new Feature
		setTimeout(() => {
			if (!dialog.open) swapIn(top, '');
		}, 200);
		// an event may have swapped the panels while it was open: focus the shown twin of its title
		const back =
			opener &&
			Array.from(document.querySelectorAll<HTMLElement>('button[data-feature]')).find(
				(b) => b.dataset.feature === opener && b.offsetParent !== null
			);
		if (back) back.focus();
		opener = null;
		say('');
		// closed on the page, not by Back: its entry goes too, so the next Back is not spent on it
		if (drawerAt(history.state) !== null) history.back();
	});
	// opens the drawer an entry of the history holds: a title the view shows, else the Feature's on another view; one the page no longer draws leaves the page as it is
	const reopen = (id: string) => {
		const titles = Array.from(
			document.querySelectorAll<HTMLElement>('button[data-feature]')
		).filter((b) => b.dataset.feature === id);
		const title = titles.find((b) => b.offsetParent !== null) ?? titles[0];
		if (title) void openFeature(title);
		else history.replaceState(null, '');
	};
	addEventListener('popstate', (e) => {
		const id = drawerAt(e.state);
		if (id !== null) reopen(id);
		else if (dialog.open) dialog.close();
	});
	const kept = drawerAt(history.state);
	if (kept !== null) reopen(kept);
})();
