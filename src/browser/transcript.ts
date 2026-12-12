{
	// The Session page's Transcript (`transcriptView` in src/ui-transcript.ts): `#passage-<n>` or `#call-<n>` selects that line on load, opening the fold it is in, as a jump from the bar does; a click or Enter selects one, Up, Down, Home and End move through them, and Escape goes back from the pane to the timeline. "Copy as text" copies a line's text and says so.
	// A running Session's page draws its Transcript again on each push (src/browser/session.ts), so the script listens on `#panels`, which stays, and finds the lines anew each time. It hears `transcript-drawn` (the line to select once the view is new) and says `line-chosen` when the person, not the page, selects one, which stops following. It runs in a block of its own, as every script of the page shares one scope.
	// how a line is selected: whether the address names it, the timeline scrolls to it, its fold opens, it takes focus, the pane takes focus, and whether the person chose it
	type How = {
		address?: boolean;
		scroll?: boolean;
		open?: boolean;
		focus?: boolean;
		pane?: boolean;
		person?: boolean;
	};
	// a page without the element gets a detached stand-in, so the rest of the script still runs
	const panels = document.getElementById('panels') ?? document.createElement('div');
	const stacked = matchMedia('(max-width: 899px)');
	const links = () => Array.from(panels.querySelectorAll<HTMLAnchorElement>('.tx-list a[data-at]'));
	// a pane drawn with only its first line's detail (`data-lines`) asks the server for a line's detail when it is selected; what came back is kept until a running Session's page draws its Transcript again, when a line may have changed
	const fetched = new Map<string, string>();
	let wanted: string | null = null;
	// puts one line's detail into the pane, as markup the server wrote, and shows it alone
	// the line shown before stays while the one chosen is read, so the pane never goes blank
	const show = (pane: HTMLElement, at: string) => {
		const all = Array.from(pane.querySelectorAll<HTMLElement>('.tx-detail'));
		if (!all.some((d) => d.dataset.at === at)) return false;
		for (const d of all) d.hidden = d.dataset.at !== at;
		return true;
	};
	const fetchDetail = (pane: HTMLElement, at: string, then: () => void) => {
		const base = pane.dataset.lines;
		if (base === undefined) return;
		wanted = at;
		const put = (markup: string) => {
			// a later choice wins over an answer that came back late
			if (wanted !== at) return;
			const t = document.createElement('template');
			t.innerHTML = markup;
			pane.append(t.content);
			pane.removeAttribute('aria-busy');
			show(pane, at);
			then();
		};
		const known = fetched.get(at);
		if (known !== undefined) {
			put(known);
			return;
		}
		pane.setAttribute('aria-busy', 'true');
		// what the pane says of a line it could not read, made as elements so the address is never markup
		const failed = () => {
			if (wanted !== at) return;
			const article = document.createElement('article');
			article.className = 'tx-detail';
			article.dataset.at = at;
			const said = document.createElement('p');
			said.className = 'empty';
			said.textContent = 'This line could not be read. Reload the page to try again.';
			article.append(said);
			pane.append(article);
			pane.removeAttribute('aria-busy');
			show(pane, at);
			then();
		};
		// a fetch that cannot start (an address the page cannot reach) fails as one that came back wrong does
		let asked: Promise<Response>;
		try {
			asked = fetch(base + at, { headers: { accept: 'text/html' } });
		} catch {
			failed();
			return;
		}
		asked.then((r) => {
			if (!r.ok) {
				failed();
				return;
			}
			r.text().then((markup) => {
				fetched.set(at, markup);
				put(markup);
			}, failed);
		}, failed);
	};
	const select = (at: string | null, how: How) => {
		const all = links();
		const link = all.find((a) => a.dataset.at === at) || all[0];
		if (!link) return;
		const pane = document.getElementById('tx-pane');
		// a Tool call inside a fold the person did not open: the address that names it opens its fold
		const fold = link.closest<HTMLDetailsElement>('.tx-fold > details');
		if (how.open && fold) fold.open = true;
		for (const a of all) {
			const on = a === link;
			a.tabIndex = on ? 0 : -1;
			if (on) a.setAttribute('aria-current', 'true');
			else a.removeAttribute('aria-current');
		}
		if (pane) {
			const at = link.dataset.at ?? '';
			wanted = at;
			if (!show(pane, at))
				fetchDetail(pane, at, () => {
					pane.scrollTop = 0;
				});
			pane.scrollTop = 0;
		}
		const address = link.dataset.at;
		if (how.address && address !== undefined) history.replaceState(null, '', '#' + address);
		if (how.scroll) link.scrollIntoView({ block: 'nearest' });
		if (how.focus) link.focus({ preventScroll: !how.scroll });
		if (how.pane && pane) {
			if (stacked.matches) pane.scrollIntoView({ block: 'start' });
			pane.focus({ preventScroll: true });
		}
		if (how.person) panels.dispatchEvent(new CustomEvent('line-chosen'));
	};
	const asked = () => {
		const m = /^#((?:passage|call)-\d+)$/.exec(location.hash);
		return m?.[1] ?? null;
	};
	const first = asked();
	select(first, { scroll: first !== null, open: first !== null, person: first !== null });
	// a running Session's page drew its Transcript again: the line it names is selected, as the page and not the person chose it
	panels.addEventListener('transcript-drawn', (e) => {
		fetched.clear();
		if (e instanceof CustomEvent && typeof e.detail === 'string') select(e.detail, {});
	});
	panels.addEventListener('click', (e) => {
		const target = e.target;
		if (!(target instanceof Element)) return;
		const copy = target.closest('[data-copy-line]');
		if (copy) {
			// the line's text as the server wrote it, secrets already hidden
			const detail = copy.closest('.tx-detail');
			if (!detail) return;
			const said = detail.querySelector('.tx-copied');
			const tell = (text: string) => {
				if (!said) return;
				said.textContent = text;
				setTimeout(() => {
					if (said.textContent === text) said.textContent = '';
				}, 3000);
			};
			const template = detail.querySelector('template[data-copy-text]');
			const text =
				template instanceof HTMLTemplateElement ? template.content.textContent || '' : '';
			try {
				navigator.clipboard.writeText(text).then(
					() => {
						tell('Copied.');
					},
					() => {
						tell('The browser would not copy it.');
					}
				);
			} catch {
				tell('The browser would not copy it.');
			}
			return;
		}
		// the jump to the end of a long output scrolls the pane to its last line and moves focus there, so the address of the selected line stays
		const end = target.closest<HTMLElement>('a[data-end]');
		if (end) {
			e.preventDefault();
			const last = document.getElementById(end.dataset.end ?? '');
			if (last) {
				last.scrollIntoView({ block: 'end' });
				last.focus({ preventScroll: true });
			}
			return;
		}
		// a jump from the bar selects its Tool call, opening the fold it is in, and takes focus to its line
		const jump = target.closest<HTMLElement>('a[data-jump]');
		if (jump) {
			e.preventDefault();
			select(jump.dataset.jump ?? null, {
				address: true,
				scroll: true,
				open: true,
				focus: true,
				person: true
			});
			return;
		}
		const a = target.closest<HTMLElement>('.tx-list a[data-at]');
		if (!a) return;
		e.preventDefault();
		// Enter on a link is a click with no detail: it opens the line in the pane
		select(a.dataset.at ?? null, {
			address: true,
			pane: e.detail === 0 || stacked.matches,
			person: true
		});
	});
	panels.addEventListener('keydown', (e) => {
		const target = e.target;
		if (!(target instanceof Element)) return;
		const a = target.closest<HTMLElement>('.tx-list a[data-at], .tx-fold summary');
		const pane = document.getElementById('tx-pane');
		if (a) {
			// the lines on show: a Tool call in a closed fold is not one, its fold's own line is
			const shown = Array.from(
				panels.querySelectorAll<HTMLElement>('.tx-list a[data-at], .tx-fold summary')
			).filter((s) => !s.closest('details:not([open]) > ol'));
			const i = shown.indexOf(a);
			const to =
				e.key === 'ArrowDown'
					? shown[i + 1]
					: e.key === 'ArrowUp'
						? shown[i - 1]
						: e.key === 'Home'
							? shown[0]
							: e.key === 'End'
								? shown[shown.length - 1]
								: null;
			if (!to) return;
			e.preventDefault();
			if (to.dataset.at)
				select(to.dataset.at, { address: true, focus: true, scroll: true, person: true });
			else to.focus();
		} else if (e.key === 'Escape' && pane && pane.contains(target)) {
			const on = links().find((l) => l.tabIndex === 0);
			if (on) on.focus();
		}
	});
	addEventListener('hashchange', () => {
		const at = asked();
		if (at) select(at, { scroll: true, open: true, person: true });
	});
}
