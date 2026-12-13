// The Handbook's sidebar (src/ui-handbook.ts): its Contents open where the window is wide and a button that opens them as a sheet where it is not, the open Article brought into the Contents' view, the section being read marked as the Article scrolls, and a filter over the Articles that / or Cmd/Ctrl+K reaches. A block of its own, so nothing here meets the shell script's names in the page's one scope.
{
	const toc = document.querySelector<HTMLDetailsElement>('details.hb-toc');
	const narrow = matchMedia('(max-width: 1099px)');
	const main = document.getElementById('scroll');

	// the Contents scroll inside themselves where the window is wide, and inside the sheet where it is not
	const list = (): HTMLElement | null =>
		toc === null ? null : narrow.matches ? toc.querySelector<HTMLElement>('.hb-sheet') : toc;

	// a link of the Contents brought to a third of the way down its list, the list alone scrolling
	const bring = (link: Element | null, nearest = false) => {
		const box = list();
		if (box === null || !(link instanceof HTMLElement)) return;
		const at = link.getBoundingClientRect().top - box.getBoundingClientRect().top;
		if (nearest && at >= 48 && at + link.offsetHeight <= box.clientHeight - 16) return;
		box.scrollTop += at - box.clientHeight / 3;
	};
	const currentLink = () => toc?.querySelector('a[aria-current="page"]') ?? null;

	// wide: always open, its button out of sight; narrow: shut until asked
	const place = () => {
		if (toc === null) return;
		toc.open = !narrow.matches;
		if (!narrow.matches) bring(currentLink());
	};
	place();
	narrow.addEventListener('change', place);

	toc?.addEventListener('toggle', () => {
		if (!narrow.matches) {
			if (!toc.open) toc.open = true;
			return;
		}
		if (toc.open) bring(document.querySelector('.hb-sections a[aria-current]') ?? currentLink());
	});
	const shut = (focus: boolean) => {
		if (toc === null || !narrow.matches || !toc.open) return;
		toc.open = false;
		if (focus) toc.querySelector('summary')?.focus();
	};
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && toc?.open && narrow.matches) {
			e.preventDefault();
			shut(true);
		}
	});
	document.addEventListener('click', (e) => {
		if (toc === null || !narrow.matches || !toc.open) return;
		const target = e.target;
		if (!(target instanceof Node)) return;
		if (!toc.contains(target)) shut(false);
		// a section of this Article scrolls the page under the sheet: the sheet steps aside for it
		else if (target instanceof Element && target.closest('.hb-sections a')) shut(false);
	});

	// the section being read: the last heading of the Article whose top has passed a little below the top of the page
	const heads = [...document.querySelectorAll<HTMLElement>('.prose h2[id]')];
	const sectionLinks = new Map<string, HTMLAnchorElement>();
	for (const a of document.querySelectorAll<HTMLAnchorElement>('.hb-sections a[href^="#"]'))
		sectionLinks.set(decodeURIComponent(a.hash.slice(1)), a);
	let marked: HTMLAnchorElement | null = null;
	const mark = () => {
		const top = Math.max(main?.getBoundingClientRect().top ?? 0, 0) + 96;
		let at: HTMLElement | undefined;
		for (const h of heads) {
			if (h.getBoundingClientRect().top > top) break;
			at = h;
		}
		const link = at === undefined ? null : (sectionLinks.get(at.id) ?? null);
		if (link === marked) return;
		marked?.removeAttribute('aria-current');
		link?.setAttribute('aria-current', 'location');
		marked = link;
		if (!narrow.matches && link !== null) bring(link, true);
	};
	if (heads.length > 0 && sectionLinks.size > 0) {
		let queued = false;
		const later = () => {
			if (queued) return;
			queued = true;
			requestAnimationFrame(() => {
				queued = false;
				mark();
			});
		};
		main?.addEventListener('scroll', later, { passive: true });
		addEventListener('scroll', later, { passive: true });
		addEventListener('hashchange', later);
		mark();
	}

	// the filter: an Article stays where its title, its situation or one of its open sections holds every word typed
	const find = toc?.querySelector<HTMLElement>('.hb-find') ?? null;
	const field = find?.querySelector('input') ?? null;
	const none = find?.querySelector('.hb-none') ?? null;
	if (find !== null && field !== null && toc !== null) {
		find.hidden = false;
		const items = [...toc.querySelectorAll<HTMLLIElement>('.hb-groups > ul > li')].map((li) => {
			const a = li.querySelector('a');
			return { li, words: `${li.textContent ?? ''} ${a?.title ?? ''}`.toLowerCase() };
		});
		const groupHeads = [...toc.querySelectorAll<HTMLElement>('.hb-group')];
		field.addEventListener('input', () => {
			const asked = field.value.toLowerCase().split(/\s+/).filter(Boolean);
			let shown = 0;
			for (const { li, words } of items) {
				const keep = asked.every((w) => words.includes(w));
				li.hidden = !keep;
				if (keep) shown += 1;
			}
			for (const h of groupHeads) {
				const ul = h.nextElementSibling;
				const empty =
					ul instanceof HTMLElement && ul.querySelector(':scope > li:not([hidden])') === null;
				h.hidden = empty;
				if (ul instanceof HTMLElement) ul.hidden = empty;
			}
			if (none !== null) none.textContent = shown === 0 ? 'No Article matches.' : '';
		});
		field.addEventListener('keydown', (e) => {
			if (e.key === 'Escape' && field.value !== '') {
				e.stopPropagation();
				field.value = '';
				field.dispatchEvent(new Event('input'));
			} else if (e.key === 'Enter') {
				const first = toc.querySelector<HTMLAnchorElement>(
					'.hb-groups > ul > li:not([hidden]) > a'
				);
				if (first !== null) first.click();
			}
		});
		document.addEventListener('keydown', (e) => {
			const typing =
				e.target instanceof HTMLElement &&
				(e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
			const k = e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey);
			if (!k && (e.key !== '/' || typing || e.metaKey || e.ctrlKey || e.altKey)) return;
			e.preventDefault();
			if (narrow.matches) toc.open = true;
			field.focus();
			field.select();
		});
	}
}
