// A term's definition shown beside the word (src/handbook/terms.ts, ADR 0053), on the docs site (site-dist/terms.js, which a page loads only when it links a term) and in the Handbook of `nightjar ui`. A term's link names its definition, a hidden `<p>` on the page, as its description, so with JavaScript off the link goes to the dictionary and a screen reader still says what the word means. With it on, the definition shows by the word: after a moment's pointing, at once on keyboard focus, and on the first tap of a touch screen, whose second tap follows the link. It stays while the pointer is over it, and Escape, a tap elsewhere, a scroll or leaving the word hides it (WCAG 1.4.13). It sits fixed to the window, so a page that scrolls inside a box of its own, as the Handbook does, places it the same. A block of its own, so nothing here meets another script's names in the page's one scope.
{
	let tip: HTMLDivElement | null = null;
	let current: HTMLAnchorElement | null = null;
	let showing = 0;
	let hiding = 0;
	let touched = false;

	const termOf = (node: EventTarget | null): HTMLAnchorElement | null =>
		node instanceof Element ? node.closest<HTMLAnchorElement>('a.term') : null;

	const hide = () => {
		clearTimeout(showing);
		clearTimeout(hiding);
		if (tip !== null) tip.hidden = true;
		current = null;
	};

	const hideSoon = () => {
		clearTimeout(showing);
		clearTimeout(hiding);
		hiding = setTimeout(hide, 200);
	};

	const make = (): HTMLDivElement => {
		const made = document.createElement('div');
		made.className = 'term-tip';
		made.setAttribute('role', 'tooltip');
		made.hidden = true;
		document.body.append(made);
		made.addEventListener('pointerenter', () => {
			clearTimeout(hiding);
		});
		made.addEventListener('pointerleave', (e) => {
			if (e.pointerType !== 'touch') hideSoon();
		});
		return made;
	};

	// below the word where it fits, else above it; never past the window's edge
	const place = (link: HTMLAnchorElement, box: HTMLDivElement) => {
		const at = link.getBoundingClientRect();
		const gap = 6;
		const width = document.documentElement.clientWidth;
		const left = Math.max(8, Math.min(at.left, width - box.offsetWidth - 8));
		const below =
			at.bottom + gap + box.offsetHeight <= innerHeight || at.top - gap - box.offsetHeight < 0;
		box.style.left = `${String(left)}px`;
		box.style.top = `${String(below ? at.bottom + gap : at.top - gap - box.offsetHeight)}px`;
	};

	const show = (link: HTMLAnchorElement) => {
		clearTimeout(showing);
		clearTimeout(hiding);
		const def = document.getElementById(link.getAttribute('aria-describedby') ?? '');
		if (def === null) return;
		tip ??= make();
		tip.replaceChildren(...Array.from(def.cloneNode(true).childNodes));
		tip.hidden = false;
		current = link;
		place(link, tip);
	};

	document.addEventListener('pointerover', (e) => {
		const link = termOf(e.target);
		if (link === null || e.pointerType === 'touch') return;
		clearTimeout(hiding);
		if (link === current) return;
		clearTimeout(showing);
		showing = setTimeout(() => {
			show(link);
		}, 300);
	});
	document.addEventListener('pointerout', (e) => {
		const link = termOf(e.target);
		if (link === null || e.pointerType === 'touch') return;
		if (e.relatedTarget instanceof Node && link.contains(e.relatedTarget)) return;
		hideSoon();
	});
	document.addEventListener('pointerdown', (e) => {
		touched = e.pointerType === 'touch';
		const inTip = tip !== null && e.target instanceof Node && tip.contains(e.target);
		if (touched && current !== null && termOf(e.target) === null && !inTip) hide();
	});
	document.addEventListener('click', (e) => {
		const link = termOf(e.target);
		if (link === null || !touched || link === current) return;
		// the first tap shows what the word means; the second goes to the dictionary
		e.preventDefault();
		show(link);
	});
	document.addEventListener('focusin', (e) => {
		const link = termOf(e.target);
		if (link !== null && !touched) show(link);
	});
	document.addEventListener('focusout', (e) => {
		if (termOf(e.target) === current && !touched) hide();
	});
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && current !== null) hide();
	});
	// any box that scrolls, the page's own or the window, moves the word: the definition follows the word the keyboard is on, and hides from one pointed at
	document.addEventListener(
		'scroll',
		() => {
			if (current === null || tip === null) return;
			if (current === document.activeElement) place(current, tip);
			else hide();
		},
		{ capture: true, passive: true }
	);
	addEventListener('resize', () => {
		if (current !== null && tip !== null) place(current, tip);
	});
}
