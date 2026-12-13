// The Handbook's sidebar (src/ui-handbook.ts): its Contents shown where the window is wide and a button that opens them as a sheet where it is not, the open Article's group brought into the Contents' view, the section being read marked as the Article scrolls, a long list of sections cut to its first eight, and Search, the docs site's own (src/handbook/search.ts, its values written ahead of this script), which / and Cmd/Ctrl+K open. A block of its own, so nothing here meets the shell script's names in the page's one scope.
{
	const toc = document.querySelector<HTMLDetailsElement>('details.hb-toc');
	const narrow = matchMedia('(max-width: 1099px)');
	const main = document.getElementById('scroll');

	// the Contents scroll inside themselves where the window is wide, and inside the sheet where it is not
	const list = (): HTMLElement | null =>
		toc === null ? null : narrow.matches ? toc.querySelector<HTMLElement>('.hb-sheet') : toc;

	// a place in the Contents brought into their view, the list alone scrolling: to its top (a group's label) or a third of the way down (a link)
	const bringTo = (el: Element | null, where: 'top' | 'third' | 'nearest') => {
		const box = list();
		if (box === null || !(el instanceof HTMLElement)) return;
		const at = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
		if (where === 'nearest' && at >= 8 && at + el.offsetHeight <= box.clientHeight - 16) return;
		box.scrollTop += where === 'top' ? at - 8 : at - box.clientHeight / 3;
	};
	const currentLink = () => toc?.querySelector('.hb-groups a[aria-current="page"]') ?? null;
	// the open Article with its group's label above it, where both fit; else the Article a third of the way down
	const bringCurrent = () => {
		const link = currentLink();
		const box = list();
		if (!(link instanceof HTMLElement) || box === null) return;
		const label = link.closest('ul')?.previousElementSibling ?? null;
		if (label instanceof HTMLElement && label.classList.contains('hb-group')) {
			const span = link.getBoundingClientRect().bottom - label.getBoundingClientRect().top;
			if (span < box.clientHeight * 0.75) return bringTo(label, 'top');
		}
		bringTo(link, 'third');
	};

	// wide: always open, its button out of sight; narrow: shut until asked
	const place = () => {
		if (toc === null) return;
		toc.open = !narrow.matches;
		if (!narrow.matches) bringCurrent();
	};
	place();
	narrow.addEventListener('change', place);

	// the bar's row of links, where it runs past an edge, fades there, as the app's own bar does (src/browser/page.ts)
	const row = document.querySelector<HTMLElement>('.hb-side .side-in');
	const edge = () => {
		if (row === null) return;
		row.classList.toggle('side-less', row.scrollLeft > 1);
		row.classList.toggle('side-more', row.scrollWidth - 1 > row.scrollLeft + row.clientWidth);
	};
	row?.addEventListener('scroll', edge, { passive: true });
	addEventListener('resize', edge);
	addEventListener('load', edge);
	edge();

	toc?.addEventListener('toggle', () => {
		if (!narrow.matches) {
			if (!toc.open) toc.open = true;
			return;
		}
		if (!toc.open) return;
		const reading = toc.querySelector('.hb-sections a[aria-current]');
		if (reading === null) bringCurrent();
		else bringTo(reading, 'third');
	});
	const shut = (focus: boolean) => {
		if (toc === null || !narrow.matches || !toc.open) return;
		toc.open = false;
		if (focus) toc.querySelector('summary')?.focus();
	};
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && toc?.open && narrow.matches && !e.defaultPrevented) {
			e.preventDefault();
			shut(true);
		}
	});
	document.addEventListener('click', (e) => {
		if (toc === null || !narrow.matches || !toc.open) return;
		const target = e.target;
		if (!(target instanceof Node)) return;
		if (!toc.contains(target)) shut(false);
	});
	// focus that leaves the open sheet for the page closes it, so it never covers what has focus
	toc?.addEventListener('focusout', (e) => {
		const to = e.relatedTarget;
		if (to instanceof Node && !toc.contains(to)) shut(false);
	});

	// A section followed from the Contents: the sheet steps aside, and focus goes to the section's heading, so the next Tab starts there.
	toc?.addEventListener('click', (e) => {
		const link = e.target instanceof Element ? e.target.closest('.hb-sections a[href^="#"]') : null;
		if (!(link instanceof HTMLAnchorElement)) return;
		const head = document.getElementById(decodeURIComponent(link.hash.slice(1)));
		if (head === null) return;
		if (!head.hasAttribute('tabindex')) head.tabIndex = -1;
		shut(false);
		// after the browser has scrolled to it, so focusing moves nothing
		requestAnimationFrame(() => {
			head.focus({ preventScroll: true });
			pin(link);
		});
	});

	// The open Article's sections: past eight, the rest wait behind a button, unless the one being read is among them.
	const nest = toc?.querySelector<HTMLUListElement>('.hb-sections') ?? null;
	const KEPT = 8;
	const rest =
		nest === null ? [] : [...nest.querySelectorAll<HTMLLIElement>(':scope > li')].slice(KEPT);
	let more: HTMLButtonElement | null = null;
	const showAll = () => {
		for (const li of rest) li.hidden = false;
		more?.closest('li')?.remove();
		more = null;
	};
	if (nest !== null && rest.length > 1) {
		for (const li of rest) li.hidden = true;
		const li = document.createElement('li');
		li.className = 'hb-more';
		more = document.createElement('button');
		more.type = 'button';
		more.textContent = `All ${String(nest.children.length)} sections`;
		more.addEventListener('click', () => {
			const next = rest[0]?.querySelector('a');
			showAll();
			next?.focus();
		});
		li.append(more);
		nest.append(li);
	}

	// The section being read: the last heading whose top has passed a little below the top of the page; at the end of the page, the last one on screen, as a short last section never reaches that line.
	const heads = [...document.querySelectorAll<HTMLElement>('.prose h2[id]')];
	const sectionLinks = new Map<string, HTMLAnchorElement>();
	for (const a of document.querySelectorAll<HTMLAnchorElement>('.hb-sections a[href^="#"]'))
		sectionLinks.set(decodeURIComponent(a.hash.slice(1)), a);
	let marked: HTMLAnchorElement | null = null;
	// a link followed, or an address's heading, holds the mark until the page scrolls away from it
	let pinned = false;
	const setMark = (link: HTMLAnchorElement | null) => {
		if (link === marked) return;
		marked?.removeAttribute('aria-current');
		link?.setAttribute('aria-current', 'location');
		marked = link;
		if (link !== null && rest.some((li) => li.contains(link))) showAll();
		if (!narrow.matches && link !== null) bringTo(link, 'nearest');
	};
	const pin = (link: HTMLAnchorElement | null) => {
		setMark(link);
		pinned = link !== null;
	};
	const atEnd = () => {
		const scroller =
			main !== null && main.scrollHeight > main.clientHeight + 1 ? main : document.scrollingElement;
		return (
			scroller === null || scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
		);
	};
	const mark = () => {
		const top = Math.max(main?.getBoundingClientRect().top ?? 0, 0) + 96;
		let at: HTMLElement | undefined;
		for (const h of heads) {
			if (h.getBoundingClientRect().top > top) break;
			at = h;
		}
		if (atEnd()) {
			const bottom = Math.min(main?.getBoundingClientRect().bottom ?? innerHeight, innerHeight);
			for (const h of heads) if (h.getBoundingClientRect().top < bottom - 24) at = h;
		}
		setMark(at === undefined ? null : (sectionLinks.get(at.id) ?? null));
	};
	if (heads.length > 0 && sectionLinks.size > 0) {
		let queued = false;
		const later = () => {
			if (queued) return;
			queued = true;
			requestAnimationFrame(() => {
				queued = false;
				// a pinned mark holds for the scroll its own jump made; the next scroll the person makes reads the page again
				if (pinned) pinned = false;
				else mark();
			});
		};
		main?.addEventListener('scroll', later, { passive: true });
		addEventListener('scroll', later, { passive: true });
		const fromHash = () => {
			const link = sectionLinks.get(decodeURIComponent(location.hash.slice(1)));
			if (link === undefined) mark();
			else pin(link);
		};
		addEventListener('hashchange', fromHash);
		fromHash();
	}

	// Search: the docs site's dialog, over the same matcher and the same Articles.
	const opener = document.querySelector<HTMLButtonElement>('.hb-search-open');
	const dialog = document.querySelector<HTMLDialogElement>('dialog.hb-search');
	const field = dialog?.querySelector('input') ?? null;
	const results = dialog?.querySelector<HTMLUListElement>('#hb-results') ?? null;
	const said = dialog?.querySelector('.hb-said') ?? null;
	if (opener !== null && dialog !== null && field !== null && results !== null) {
		opener.hidden = false;
		const mac = /Mac|iPhone|iPad/.test(navigator.platform);
		let shown: HandbookEntry[] = [];
		let active = 0;
		let returnTo: Element | null = null;
		const go = (entry: HandbookEntry | undefined) => {
			if (entry !== undefined) location.href = entry.url;
		};
		const markActive = () => {
			for (const li of results.querySelectorAll<HTMLLIElement>('li[data-at]')) {
				const on = Number(li.dataset.at) === active;
				li.setAttribute('aria-selected', String(on));
				if (on) {
					field.setAttribute('aria-activedescendant', li.id);
					li.scrollIntoView({ block: 'nearest' });
				}
			}
		};
		const note = (text: string, link: { href: string; words: string } | null) => {
			const li = document.createElement('li');
			li.className = 'note';
			li.append(text);
			if (link !== null) {
				const a = document.createElement('a');
				a.href = link.href;
				a.textContent = link.words;
				li.append(' ', a);
			}
			results.append(li);
		};
		// the words typed marked where they start words of a result's text
		const marked = (text: string, marks: readonly (readonly [number, number])[]) => {
			const span = document.createElement('span');
			let at = 0;
			for (const [from, to] of marks) {
				span.append(text.slice(at, from));
				const m = document.createElement('mark');
				m.textContent = text.slice(from, to);
				span.append(m);
				at = to;
			}
			span.append(text.slice(at));
			return span;
		};
		const LIMIT = 30;
		const render = () => {
			const typed = field.value.trim();
			results.textContent = '';
			field.removeAttribute('aria-activedescendant');
			active = 0;
			const got = searchFor(HANDBOOK_SEARCH, typed, LIMIT);
			shown = got.hits.map((h) => h.entry);
			const count = (n: number) => `${String(n)} result${n === 1 ? '' : 's'}`;
			if (said !== null)
				said.textContent =
					typed === ''
						? ''
						: got.total === 0
							? 'No results'
							: `${got.total > got.hits.length ? `First ${String(got.hits.length)} of ${String(got.total)} results` : count(got.total)}${got.loose ? ', each with some of your words' : ''}`;
			if (got.total === 0) {
				if (typed !== '')
					note(`Nothing matches “${typed}”.`, {
						href: document.querySelector<HTMLAnchorElement>('.hb-home')?.href ?? '/handbook',
						words: 'See every Article'
					});
				field.setAttribute('aria-expanded', String(typed !== ''));
				return;
			}
			if (got.loose) note('Nothing holds every word. These hold some of them.', null);
			got.hits.forEach((hit, i) => {
				const { entry } = hit;
				const li = document.createElement('li');
				li.id = `hb-result-${String(i)}`;
				li.setAttribute('role', 'option');
				li.dataset.at = String(i);
				li.dataset.kind = entry.kind;
				li.append(marked(entry.text, hit.marks));
				const where = entry.kind === 'heading' ? entry.article : entry.when;
				if (where !== undefined && where !== '') {
					const small = document.createElement('small');
					small.textContent = where;
					li.append(small);
				}
				if (hit.term !== undefined) {
					const small = document.createElement('small');
					small.className = 'hb-term';
					const code = document.createElement('code');
					code.textContent = hit.term;
					small.append('Mentions ', code);
					li.append(small);
				}
				results.append(li);
			});
			if (got.total > got.hits.length)
				note(
					`Showing ${String(got.hits.length)} of ${String(got.total)}. Add a word to narrow them.`,
					null
				);
			field.setAttribute('aria-expanded', 'true');
			markActive();
		};
		field.addEventListener('input', render);
		field.addEventListener('keydown', (e) => {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				if (shown.length === 0) return;
				active = (active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
				markActive();
			} else if (e.key === 'Enter') {
				e.preventDefault();
				go(shown[active]);
			} else if (e.key === 'Escape') {
				// a search field with text takes the first Escape to clear itself; the dialog closes on the next
				e.preventDefault();
				e.stopPropagation();
				if (field.value !== '') {
					field.value = '';
					render();
				} else dialog.close();
			}
		});
		results.addEventListener('click', (e) => {
			const li = e.target instanceof Element ? e.target.closest('li[data-at]') : null;
			if (li instanceof HTMLElement) go(shown[Number(li.dataset.at)]);
		});
		results.addEventListener('mousemove', (e) => {
			const li = e.target instanceof Element ? e.target.closest('li[data-at]') : null;
			if (li instanceof HTMLElement && Number(li.dataset.at) !== active) {
				active = Number(li.dataset.at);
				markActive();
			}
		});
		dialog.addEventListener('close', () => {
			if (returnTo instanceof HTMLElement && returnTo.isConnected) returnTo.focus();
			returnTo = null;
		});
		dialog.addEventListener('click', (e) => {
			if (e.target === dialog) dialog.close();
		});
		dialog.querySelector('.hb-search-close')?.addEventListener('click', () => {
			dialog.close();
		});
		const open = () => {
			if (dialog.open) return;
			returnTo = document.activeElement;
			shut(false);
			field.value = '';
			render();
			dialog.showModal();
			field.focus();
		};
		opener.addEventListener('click', open);
		document.addEventListener('keydown', (e) => {
			const typing =
				e.target instanceof HTMLElement &&
				(e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
			const k =
				(mac ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k';
			const slash = e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey;
			if (!k && !slash) return;
			e.preventDefault();
			open();
		});
	}
}
