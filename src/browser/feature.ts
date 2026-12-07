// the drawer's refresh, which the panels script calls after each event when it is there
// eslint-disable-next-line no-var -- a classic script's global, which `globalThis.refreshDrawer` sets below
declare var refreshDrawer: (() => void) | undefined;

(() => {
	const dialog = document.getElementById('feature') as HTMLDialogElement;
	const content = document.getElementById('feature-body') as HTMLElement;
	const top = document.getElementById('feature-top') as HTMLElement;
	// counts the reads, so the answer to one since closed or left behind is dropped
	let reading = 0;
	let opener: string | null | undefined = null;
	// the markup last copied into the top, so an event that changed nothing for this Feature leaves it alone
	let copied: string | null = null;
	const drawerOf = (id: string | undefined) =>
		Array.from(document.querySelectorAll<HTMLElement>('[data-drawer]')).find(
			(n) => n.dataset.drawer === id
		);
	const controls = () => Array.from(top.querySelectorAll<HTMLElement>('a[href], button, summary'));
	// morphs the opener's drawer content from the page into the top, so what did not change stays as it was, the control with focus among it; one the morph had to replace hands focus to the control in its place
	const fill = () => {
		const from = opener === null ? null : drawerOf(opener);
		const html = from ? from.innerHTML : '';
		if (html === copied) return;
		copied = html;
		const focused = top.contains(document.activeElement) ? document.activeElement : null;
		const was = focused ? controls().indexOf(focused as HTMLElement) : -1;
		swapIn(top, html);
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
	const openFeature = async (button: HTMLElement) => {
		const id = button.dataset.feature as string;
		const n = ++reading;
		opener = id;
		copied = null;
		fill();
		// only a Feature the page reads from the Tracker has a spec and Tickets to fetch
		const reads = button.dataset.read !== undefined;
		content.innerHTML = reads ? '<p class="empty">loading from the Tracker</p>' : '';
		if (!dialog.open) dialog.showModal();
		if (!reads) return;
		// the id beside the title links to the Feature on the Tracker
		const row = button.closest('.who, tr, li');
		const link = row && row.querySelector('a.ext[href]');
		const href = link ? link.getAttribute('href') : null;
		try {
			const answer = await fetch(FEATURE_PATH + '?id=' + encodeURIComponent(id), {
				cache: 'no-store'
			});
			const html = await answer.text();
			if (n === reading) content.innerHTML = html;
		} catch {
			if (n === reading) unreachable(id, href);
		}
	};
	// a title in the panels opens its drawer
	(document.getElementById('panels') as HTMLElement).addEventListener('click', (e) => {
		const target = e.target as Element | null;
		const button =
			target && target.closest ? target.closest<HTMLElement>('button[data-feature]') : null;
		if (button) void openFeature(button);
	});
	(dialog.querySelector('[data-close]') as HTMLElement).addEventListener('click', () =>
		dialog.close()
	);
	// a click on the backdrop, beside the panel, closes it as Escape does
	dialog.addEventListener('click', (e) => {
		if (e.target === dialog) dialog.close();
	});
	dialog.addEventListener('close', () => {
		reading++;
		copied = null;
		swapIn(top, '');
		// an event may have swapped the panels while it was open: focus the shown twin of its title
		const back =
			opener &&
			Array.from(document.querySelectorAll<HTMLElement>('button[data-feature]')).find(
				(b) => b.dataset.feature === opener && b.offsetParent !== null
			);
		if (back) back.focus();
		opener = null;
	});
})();
