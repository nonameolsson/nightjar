// What makes `nightjar ui` feel like an app on a phone (src/styles/app.css, ADR 0080): a sheet that a swipe down puts away, tabs that keep their place, and the run header's details. A wide window gets none of it.
{
	const phone = matchMedia('(max-width: 760px)');
	const SHEETS = '#feature, .how, .side-in';
	// how far a sheet is pulled before letting go closes it, and the speed (pixels a millisecond) that closes it sooner
	const FAR = 120;
	const FLICK = 0.5;
	// how far a finger moves before it is a pull and not a tap
	const SLOP = 8;

	let pull: { sheet: HTMLElement; x: number; y: number; at: number; by: number } | null = null;
	// a box inside the sheet, or the sheet itself, that a finger moving down would scroll back up
	const scrolled = (from: Element, sheet: HTMLElement) => {
		for (let el: Element | null = from; el; el = el === sheet ? null : el.parentElement)
			if (el.scrollTop > 0) return true;
		return false;
	};
	const rest = (sheet: HTMLElement) => {
		delete sheet.dataset.drag;
		sheet.style.transform = '';
	};
	const start = (e: TouchEvent) => {
		// a second finger ends the pull
		if (pull) rest(pull.sheet);
		pull = null;
		const [finger] = e.touches;
		const from = e.target;
		if (!phone.matches || e.touches.length !== 1 || !finger || !(from instanceof Element)) return;
		const sheet = from.closest<HTMLElement>(SHEETS);
		// a field keeps its own drags, as one that selects its text
		if (!sheet || from.closest('input, textarea, select') || scrolled(from, sheet)) return;
		pull = { sheet, x: finger.clientX, y: finger.clientY, at: e.timeStamp, by: 0 };
	};
	const move = (e: TouchEvent) => {
		const [finger] = e.touches;
		if (!pull || !finger) return;
		const down = finger.clientY - pull.y;
		if (pull.sheet.dataset.drag === undefined) {
			const across = Math.abs(finger.clientX - pull.x);
			if (Math.abs(down) < SLOP && across < SLOP) return;
			// a move up scrolls the sheet, and one across what scrolls sideways in it
			if (down <= across) {
				pull = null;
				return;
			}
			pull.sheet.dataset.drag = '';
		}
		if (e.cancelable) e.preventDefault();
		pull.by = Math.max(0, down);
		pull.sheet.style.transform = `translateY(${String(pull.by)}px)`;
	};
	const release = (e: TouchEvent) => {
		if (!pull) return;
		const { sheet, by, at } = pull;
		pull = null;
		if (sheet.dataset.drag === undefined) return;
		rest(sheet);
		const flicked = by > SLOP * 4 && by / Math.max(1, e.timeStamp - at) > FLICK;
		if (e.type === 'touchcancel' || (by < FAR && !flicked)) return;
		if (sheet instanceof HTMLDialogElement) sheet.close();
		else sheet.hidePopover();
	};
	// on the sheets alone: a listener that may stop a scroll makes the browser wait for it, which the page's own scroll must not
	for (const sheet of document.querySelectorAll<HTMLElement>(SHEETS)) {
		sheet.addEventListener('touchstart', start, { passive: true });
		sheet.addEventListener('touchmove', move, { passive: false });
		sheet.addEventListener('touchend', release);
		sheet.addEventListener('touchcancel', release);
	}

	// More and How this works are popovers, which leave the page under them within reach of Tab and a screen reader. On a phone they cover it as a Feature's dialog does, so the rest of the page is inert while one is open, and the keyboard starts at its Close.
	let covered: Element[] = [];
	const uncover = () => {
		for (const el of covered) el.removeAttribute('inert');
		covered = [];
	};
	for (const sheet of document.querySelectorAll<HTMLElement>('.how[popover], .side-in[popover]')) {
		// before it goes, so the button that opened it can take the focus back
		sheet.addEventListener('beforetoggle', (e) => {
			if (e.newState === 'closed') uncover();
		});
		sheet.addEventListener('toggle', (e) => {
			if (e.newState !== 'open' || !phone.matches) return;
			uncover();
			for (let el: Element = sheet; el !== document.body && el.parentElement; el = el.parentElement)
				for (const beside of el.parentElement.children)
					if (beside !== el && !beside.hasAttribute('inert')) covered.push(beside);
			for (const el of covered) el.setAttribute('inert', '');
			sheet.querySelector<HTMLElement>('.sheet-close')?.focus({ preventScroll: true });
		});
	}
	// a window made wide has no sheet, so nothing stays covered
	phone.addEventListener('change', uncover);

	// Each view keeps its place while the person is on another; a press on the open view's tab goes back to its top.
	const places = new Map<string, number>();
	const tabOf = (e: Event) =>
		e.target instanceof Element ? e.target.closest<HTMLElement>('.side a[data-view]') : null;
	const panels = document.getElementById('panels');
	let going: string | null = null;
	document.addEventListener('click', (e) => {
		const tab = tabOf(e);
		const from = panels?.dataset.view;
		const to = tab?.dataset.view;
		if (!phone.matches || to === undefined || from === undefined) return;
		if (to === from) {
			const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
			scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
			return;
		}
		places.set(from, scrollY);
		going = to;
	});
	// after the page's own script has shown the view
	addEventListener('hashchange', () => {
		if (going === null) return;
		const top = places.get(going) ?? 0;
		going = null;
		scrollTo(0, top);
	});

	// The run header's details. A live event draws the header again, so whether they show is kept on the body, and the button is told after each.
	const head = document.getElementById('top');
	const tell = () => {
		const button = head?.querySelector('.facts-open');
		const open = String(document.body.dataset.facts !== undefined);
		if (button && button.getAttribute('aria-expanded') !== open)
			button.setAttribute('aria-expanded', open);
	};
	if (head) {
		head.addEventListener('click', (e) => {
			if (!(e.target instanceof Element) || !e.target.closest('.facts-open')) return;
			document.body.toggleAttribute('data-facts');
			tell();
		});
		new MutationObserver(tell).observe(head, { attributes: true, childList: true, subtree: true });
	}
}
