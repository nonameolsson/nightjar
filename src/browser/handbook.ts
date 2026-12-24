// The Handbook's sidebar (src/ui-handbook.ts): its Contents shown where the window is wide and a button that opens them as a sheet where it is not, the open Article's group brought into the Contents' view, the section being read marked as the Article scrolls, a long list of sections cut to its first eight, and Search, the docs site's own (src/handbook/search.ts, its values written ahead of this script), which / and Cmd/Ctrl+K open. A block of its own, so nothing here meets the shell script's names in the page's one scope.
{
	// moved addresses (src/ui-handbook.ts): on to where the address's anchor went, from a gone Article's page or an Article whose heading moved; a gone Article's page sends any other anchor to its own target
	const moved = document.querySelector<HTMLElement>('[data-moved-to], [data-moved-anchors]');
	if (moved !== null) {
		const parsed: unknown = JSON.parse(moved.dataset.movedAnchors ?? '{}');
		const anchors = new Map(
			Object.entries(typeof parsed === 'object' && parsed !== null ? parsed : {}).filter(
				(e): e is [string, string] => typeof e[1] === 'string'
			)
		);
		const to = moved.dataset.movedTo;
		const go = () => {
			const there = anchors.get(decodeURIComponent(location.hash.slice(1))) ?? to;
			if (there !== undefined) location.replace(there);
		};
		go();
		if (to === undefined) addEventListener('hashchange', go);
	}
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
		// the open Article's row whole, with its label where both fit, then the section being read where it is out of view
		bringCurrent();
		const reading = toc.querySelector('.hb-sections a[aria-current]');
		if (reading !== null) bringTo(reading, 'nearest');
		const here = currentLink();
		const box = list();
		if (here instanceof HTMLElement && box !== null) {
			const cut = here.getBoundingClientRect().top - box.getBoundingClientRect().top;
			if (cut < 0 && cut > -here.offsetHeight) box.scrollTop += cut - 8;
		}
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
	// the Contents button's own words name the section being read after the open Article
	const inBar = toc?.querySelector('.hb-toc-in') ?? null;
	// a link followed, or an address's heading, holds the mark until the page scrolls away from it
	let pinned = false;
	const setMark = (link: HTMLAnchorElement | null) => {
		if (link === marked) return;
		marked?.removeAttribute('aria-current');
		link?.setAttribute('aria-current', 'location');
		marked = link;
		// the stylesheet draws the › before it, which a screen reader does not read
		if (inBar !== null) inBar.textContent = link === null ? '' : (link.textContent ?? '');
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
		// before any heading has reached that line, the first section once its heading is in the top half of the window
		const [first] = heads;
		if (
			at === undefined &&
			first !== undefined &&
			first.getBoundingClientRect().top < innerHeight / 2
		)
			at = first;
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

	// the skip link past the other Articles lands on the open one's first section
	toc?.querySelector('.hb-skip')?.addEventListener('click', (e) => {
		const to = nest?.querySelector<HTMLAnchorElement>('a');
		if (to === null || to === undefined) return;
		e.preventDefault();
		to.focus();
		bringTo(to, 'nearest');
	});

	// the Contents, scrolled down from their top, fade there, so a cut-off group reads as more above
	const scrolled = () => {
		const box = list();
		toc?.classList.toggle('hb-up', box !== null && box.scrollTop > 1);
	};
	toc?.addEventListener('scroll', scrolled, { capture: true, passive: true });
	toc?.addEventListener('toggle', scrolled);
	narrow.addEventListener('change', scrolled);
	scrolled();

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
		// on a touch screen no result is chosen until an arrow key chooses one, as nobody has moved to it; the first is what Go opens
		const coarse = matchMedia('(pointer: coarse)');
		let keyed = false;
		const markActive = () => {
			const choosing = keyed || !coarse.matches;
			if (!choosing) field.removeAttribute('aria-activedescendant');
			for (const li of results.querySelectorAll<HTMLLIElement>('li[data-at]')) {
				const on = choosing && Number(li.dataset.at) === active;
				li.setAttribute('aria-selected', String(on));
				// on a touch screen, where nothing is chosen, the result the keyboard's Go opens carries a faint mark of it
				li.toggleAttribute('data-enter', !choosing && li.dataset.at === '0' && field.value !== '');
				if (on) {
					field.setAttribute('aria-activedescendant', li.id);
					li.scrollIntoView({ block: 'nearest' });
				}
			}
		};
		// a run of text drawn as the matcher cuts it: its code as code, the words typed marked
		const drawn = (
			text: string,
			marks: readonly (readonly [number, number])[],
			code: readonly (readonly [number, number])[]
		) => {
			// a code span cut by a mark stays one code element, the mark inside it
			const span = document.createElement('span');
			let inCode: HTMLElement | null = null;
			for (const run of segmentsOf(text, marks, code)) {
				let node: Node = document.createTextNode(run.text);
				if (run.mark) {
					const m = document.createElement('mark');
					m.append(node);
					node = m;
				}
				if (!run.code) {
					inCode = null;
					span.append(node);
					continue;
				}
				if (inCode === null) {
					inCode = document.createElement('code');
					span.append(inCode);
				}
				inCode.append(node);
			}
			return span;
		};
		const count = document.querySelector('.hb-count');
		const esc = document.querySelector('.hb-esc');
		const lead = dialog.querySelector<HTMLElement>('.hb-lead');
		const LIMIT = 30;
		// where nothing is typed: the Help Articles, Diagnose first for someone sent from a Feature or a Session, then the open Article's sections
		const article = document.querySelector('.prose h1')?.textContent ?? '';
		const fromWork = /\/(?:features|sessions)\//.test(
			document.querySelector<HTMLAnchorElement>('.hb-back')?.pathname ?? ''
		);
		const helps = HANDBOOK_SEARCH.filter(
			(e) => e.kind === 'title' && e.help === true && e.text !== article
		);
		const starts: { label: string; entries: HandbookEntry[] }[] = [
			{ label: 'Help', entries: fromWork ? [...helps].reverse() : helps },
			{
				label: 'On this page',
				entries: HANDBOOK_SEARCH.filter(
					(e) =>
						e.kind === 'heading' &&
						e.article === article &&
						sectionLinks.has(decodeURIComponent(e.url.slice(e.url.indexOf('#') + 1)))
				).slice(0, 6)
			}
		].filter((g) => g.entries.length > 0);
		// a group of results under a label of its own: the label shown where `shown` is true, else only read
		let groups = 0;
		const group = (label: string, shown: boolean) => {
			const li = document.createElement('li');
			li.setAttribute('role', 'group');
			li.className = 'hb-tier';
			if (shown) {
				const p = document.createElement('p');
				p.className = 'note';
				p.id = `hb-tier-${String(++groups)}`;
				p.textContent = label;
				li.setAttribute('aria-labelledby', p.id);
				li.append(p);
			} else li.setAttribute('aria-label', label);
			const ul = document.createElement('ul');
			ul.setAttribute('role', 'none');
			li.append(ul);
			results.append(li);
			return ul;
		};
		// one result: a link, so a modified click opens it in a tab of its own, as any link does; the keys stay on the field
		const option = (into: HTMLElement, i: number, hit: HandbookHit, searched: string) => {
			const { entry } = hit;
			const li = document.createElement('li');
			li.id = `hb-result-${String(i)}`;
			li.setAttribute('role', 'option');
			li.dataset.at = String(i);
			li.dataset.kind = entry.kind;
			const a = document.createElement('a');
			a.href = entry.url;
			a.tabIndex = -1;
			a.setAttribute('role', 'presentation');
			a.append(drawn(entry.text, hit.marks, entry.code ?? []));
			const where =
				entry.kind === 'heading'
					? entry.article
					: entry.when === undefined
						? ''
						: entry.when.charAt(0).toUpperCase() + entry.when.slice(1);
			if (where !== '' || hit.term !== undefined) {
				const small = document.createElement('small');
				if (where !== '') small.append(drawn(where, marksOf(where, searched), []));
				if (hit.term !== undefined) {
					const code = hit.term.startsWith('`');
					const term = document.createElement(code ? 'code' : 'b');
					term.textContent = hit.term.replace(/^`|`$/g, '');
					small.append(where === '' ? 'Mentions ' : ' · mentions ', term);
				}
				a.append(small);
			}
			li.append(a);
			into.append(li);
		};
		// the words put right, a button that searches for them
		const offer = (suggest: string) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'hb-suggest';
			b.textContent = suggest;
			b.addEventListener('click', () => {
				field.value = suggest;
				render();
				field.focus();
			});
			return b;
		};
		const render = () => {
			const typed = field.value.trim();
			results.textContent = '';
			groups = 0;
			field.removeAttribute('aria-activedescendant');
			active = 0;
			if (esc !== null) esc.textContent = field.value === '' ? 'close' : 'clear';
			const leads: (string | Node)[] = [];
			if (typed === '') {
				shown = [];
				for (const g of starts) {
					const ul = group(g.label, true);
					for (const entry of g.entries) {
						option(ul, shown.length, { entry, marks: [] }, '');
						shown.push(entry);
					}
				}
				if (said !== null) said.textContent = '';
				if (count !== null) count.textContent = '';
				if (lead !== null) lead.hidden = true;
				field.setAttribute('aria-expanded', String(shown.length > 0));
				markActive();
				return;
			}
			const got = searchFor(HANDBOOK_SEARCH, typed, LIMIT);
			const searched = got.searched ?? typed;
			shown = got.hits.map((h) => h.entry);
			const many = (n: number) => `${String(n)} result${n === 1 ? '' : 's'}`;
			const cut = got.total > got.hits.length;
			if (said !== null)
				said.textContent =
					got.total === 0
						? `No results${got.suggest === undefined ? '' : `. Did you mean ${got.suggest}?`}`
						: `${cut ? `First ${String(got.hits.length)} of ${String(got.total)} results` : many(got.total)}${got.searched === undefined ? '' : ` for ${got.searched}`}${got.whole === got.hits.length ? '' : got.whole === 0 ? ', closest first' : `, ${String(got.whole)} with every word`}`;
			if (count !== null)
				count.textContent = cut
					? `${String(got.hits.length)} of ${String(got.total)}`
					: many(got.total);
			field.setAttribute('aria-expanded', String(got.hits.length > 0));
			if (got.total === 0) {
				leads.push(`Nothing matches “${typed}”.`);
				if (got.suggest !== undefined) leads.push(' Did you mean ', offer(got.suggest), '?');
				const a = document.createElement('a');
				a.href = document.querySelector<HTMLAnchorElement>('.hb-home')?.href ?? '/handbook';
				a.textContent = 'See every Article';
				leads.push(' ', a);
			} else {
				if (got.searched !== undefined) leads.push(`Searching for “${got.searched}”.`);
				if (got.suggest !== undefined)
					leads.push(leads.length > 0 ? ' ' : '', 'Did you mean ', offer(got.suggest), '?');
			}
			if (lead !== null) {
				lead.textContent = '';
				lead.append(...leads);
				lead.hidden = leads.length === 0;
			}
			if (got.total === 0) return;
			// the hits that hold every word, then, under a label of their own, the closest to the rest
			const split = got.whole < got.hits.length;
			let into: HTMLElement = results;
			got.hits.forEach((hit, i) => {
				if (split && i === 0 && got.whole > 0) into = group('Every word', false);
				if (split && i === got.whole)
					into = group(
						i > 0
							? 'Also related to your words:'
							: got.missing === undefined
								? 'No title or heading holds every word. Closest first:'
								: `Nothing mentions “${got.missing.join(' ')}”. These hold the rest:`,
						true
					);
				option(into, i, hit, searched);
			});
			markActive();
		};
		field.addEventListener('input', render);
		field.addEventListener('keydown', (e) => {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				if (shown.length === 0) return;
				// the first arrow on a touch screen chooses the first result
				if (keyed || !coarse.matches)
					active = (active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
				keyed = true;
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
			// a result's link follows itself, a modified click into a tab of its own
			if (e.target instanceof Element && e.target.closest('a') !== null) return;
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
		const open = (words = '') => {
			if (dialog.open) return;
			returnTo = document.activeElement;
			shut(false);
			keyed = false;
			field.value = words;
			render();
			dialog.showModal();
			field.focus();
		};
		opener.addEventListener('click', () => {
			open();
		});
		// the missing Article's page offers to search for the words of the name asked for
		const find = document.querySelector<HTMLButtonElement>('.hb-find');
		if (find !== null) {
			find.hidden = false;
			find.addEventListener('click', () => {
				open(find.dataset.find ?? '');
			});
		}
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
