{
	// A Session's Transcript (`transcriptView` in src/ui-transcript.ts), run inside the element it is given. `startTranscript`, below, is the one name this script puts in the page's scope. The Session page starts it here, over `#panels`, with the selected line after the address's `#`; a page that starts its parts itself says so (`data-holds-parts` on its body).
	// the Transcript running in each element
	startTranscript.started = new WeakMap<object, TranscriptPart>();
	// a page without the element gets a detached stand-in, so the rest of the script still runs
	const panels = document.getElementById('panels') ?? document.createElement('div');
	if (document.querySelector('body[data-holds-parts]') === null)
		startTranscript(panels, {
			named: () => /^#((?:passage|call)-\d+)$/.exec(location.hash)?.[1] ?? null,
			name: (at) => {
				history.replaceState(null, '', '#' + at);
			},
			follow: (moved, signal) => {
				addEventListener('hashchange', moved, { signal });
			}
		});
}

// How a page keeps the selected line in its address. A line is `passage-<n>` for a Passage's words, `call-<n>` for a Tool call.
interface LineAddress {
	// the line the address names now, null where it names none
	readonly named: () => string | null;
	// puts a line in the address, with no step for Back
	readonly name: (at: string) => void;
	// calls `moved` each time the address changes, until `ended`
	readonly follow: (moved: () => void, ended: AbortSignal | undefined) => void;
	// takes the line out of the address, on a page whose pane stands under its line and so can be shut
	readonly unname?: () => void;
}
interface TranscriptPart {
	readonly stop: () => void;
}

// The line the address names is selected on load, its fold opened, as a jump from the bar does; a click or Enter selects one, Up, Down, Home and End move through them, and Escape goes back from the pane to the timeline. "Copy as text" copies a line's text and says so.
// A pane that stands under its line opens and shuts as a fold does: none is open where the address names no line, a second click or Escape shuts it, and a line the person chooses stays where it was on the screen.
// A running Session's page draws its Transcript again on each push (src/browser/session.ts), so the script listens on `panels`, which stays, and finds the lines anew each time. It hears `transcript-drawn` (the line to select once the view is new) and says `line-chosen` when the person, not the page, selects one, which stops following.
// Starting it in the same element again, for another Session, first ends the one before.
function startTranscript(panels: HTMLElement, address: LineAddress): TranscriptPart {
	// how a line is selected: whether the address names it, the timeline scrolls to it, its fold opens, it takes focus, the pane takes focus, and whether the person chose it
	type How = {
		address?: boolean;
		scroll?: boolean;
		open?: boolean;
		focus?: boolean;
		pane?: boolean;
		person?: boolean;
	};
	startTranscript.started.get(panels)?.stop();
	// a script run over stand-in elements may have no AbortController, and nothing there to end
	const ended = typeof AbortController === 'function' ? new AbortController() : null;
	const signal = ended?.signal;
	const timers = new Set<number>();
	const stacked = matchMedia('(max-width: 899px)');
	const links = () => Array.from(panels.querySelectorAll<HTMLAnchorElement>('.tx-list a[data-at]'));
	const paneNow = () => panels.querySelector<HTMLElement>('#tx-pane');
	// a pane drawn to stand under the line it belongs to, instead of beside the timeline
	const isUnder = (pane: HTMLElement) => pane.dataset.under !== undefined;
	// a pane drawn with only its first line's detail (`data-lines`) asks the server for a line's detail when it is selected; what came back is kept until a running Session's page draws its Transcript again, when a line may have changed
	const fetched = new Map<string, string>();
	let wanted: string | null = null;
	// the detail that came last, which a pane under its line shows again while the same line is read anew
	let last: { at: string; markup: string } | null = null;
	// puts one line's detail into the pane, as markup the server wrote, and shows it alone
	// the line shown before stays while the one chosen is read, so the pane never goes blank; under a line it would be another line's, so there it goes
	const show = (pane: HTMLElement, at: string) => {
		const all = Array.from(pane.querySelectorAll<HTMLElement>('.tx-detail'));
		const has = all.some((d) => d.dataset.at === at);
		if (has || isUnder(pane)) for (const d of all) d.hidden = d.dataset.at !== at;
		return has;
	};
	const add = (pane: HTMLElement, at: string, detail: Node) => {
		for (const d of pane.querySelectorAll<HTMLElement>('.tx-detail'))
			if (d.dataset.at === at) d.remove();
		pane.append(detail);
		show(pane, at);
		// under its line the detail makes the timeline longer, which a page that keeps to its end follows
		if (isUnder(pane)) panels.dispatchEvent(new CustomEvent('line-shown'));
	};
	const drawnFrom = (markup: string) => {
		const t = document.createElement('template');
		t.innerHTML = markup;
		return t.content;
	};
	const fetchDetail = (pane: HTMLElement, at: string, then: () => void) => {
		const base = pane.dataset.lines;
		if (base === undefined) return;
		wanted = at;
		const put = (markup: string) => {
			// a later choice wins over an answer that came back late
			if (wanted !== at) return;
			last = { at, markup };
			pane.removeAttribute('aria-busy');
			add(pane, at, drawnFrom(markup));
			then();
		};
		const known = fetched.get(at);
		if (known !== undefined) {
			put(known);
			return;
		}
		if (isUnder(pane) && last?.at === at) add(pane, at, drawnFrom(last.markup));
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
			pane.removeAttribute('aria-busy');
			add(pane, at, article);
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
	// puts a pane that stands under its line there; a line in a closed fold is not on show, so its detail stands under the fold's own line
	const place = (pane: HTMLElement, link: HTMLElement) => {
		if (!isUnder(pane)) return;
		const line =
			link.closest('.tx-fold > details:not([open])') ?? link.closest('.tx-words') ?? link;
		if (line.nextElementSibling !== pane) line.after(pane);
	};
	// no line is open: Tab comes back to `kept`
	const shut = (pane: HTMLElement, kept: HTMLElement | undefined) => {
		wanted = null;
		pane.hidden = true;
		pane.removeAttribute('aria-busy');
		for (const a of links()) {
			a.tabIndex = a === kept ? 0 : -1;
			a.removeAttribute('aria-current');
			a.setAttribute('aria-expanded', 'false');
		}
	};
	// the person shuts the line they have open
	const close = (pane: HTMLElement, link: HTMLElement) => {
		shut(pane, link);
		address.unname?.();
		panels.dispatchEvent(new CustomEvent('line-chosen'));
	};
	const select = (at: string | null, how: How) => {
		const all = links();
		if (all.length === 0) return;
		const pane = paneNow();
		const under = pane !== null && isUnder(pane);
		if (under && at === null) {
			shut(pane, all[0]);
			return;
		}
		const link = all.find((a) => a.dataset.at === at) || all[0];
		if (!link) return;
		// where the line stood, as the detail that goes from over it would move it
		const stood = under && how.person ? link.getBoundingClientRect().top : null;
		// a Tool call inside a fold the person did not open: the address that names it opens its fold
		const fold = link.closest<HTMLDetailsElement>('.tx-fold > details');
		if (how.open && fold) fold.open = true;
		for (const a of all) {
			const on = a === link;
			a.tabIndex = on ? 0 : -1;
			if (on) a.setAttribute('aria-current', 'true');
			else a.removeAttribute('aria-current');
			if (under) a.setAttribute('aria-expanded', String(on));
		}
		if (pane) {
			const at = link.dataset.at ?? '';
			wanted = at;
			if (under) pane.hidden = false;
			place(pane, link);
			if (!show(pane, at))
				fetchDetail(pane, at, () => {
					pane.scrollTop = 0;
				});
			pane.scrollTop = 0;
		}
		if (stood !== null) {
			const moved = link.getBoundingClientRect().top - stood;
			if (moved !== 0) scrollBy(0, moved);
		}
		const named = link.dataset.at;
		if (how.address && named !== undefined) address.name(named);
		if (how.scroll) link.scrollIntoView({ block: 'nearest' });
		if (how.focus) link.focus({ preventScroll: !how.scroll });
		if (how.pane && pane) {
			// a detail under its line starts in sight of it, and going to its pane, still empty or long, would take the line away
			if (!isUnder(pane) && stacked.matches) pane.scrollIntoView({ block: 'start' });
			pane.focus({ preventScroll: true });
		}
		if (how.person) panels.dispatchEvent(new CustomEvent('line-chosen'));
	};
	const part: TranscriptPart = {
		stop: () => {
			ended?.abort();
			for (const timer of timers) clearTimeout(timer);
			// an answer still on its way has no line to go to
			wanted = null;
			startTranscript.started.delete(panels);
		}
	};
	startTranscript.started.set(panels, part);
	const first = address.named();
	select(first, { scroll: first !== null, open: first !== null, person: first !== null });
	// a running Session's page drew its Transcript again: the line it names is selected, as the page and not the person chose it
	panels.addEventListener(
		'transcript-drawn',
		(e) => {
			fetched.clear();
			if (e instanceof CustomEvent && typeof e.detail === 'string') select(e.detail, {});
			// none was open: the lines drawn anew say so too, where a line is a fold
			else if (links().length > 0 && paneNow()?.dataset.under !== undefined) select(null, {});
		},
		{ signal }
	);
	panels.addEventListener(
		'click',
		(e) => {
			const target = e.target;
			if (!(target instanceof Element)) return;
			const copy = target.closest('[data-copy-line]');
			if (copy) {
				// the line's text as the server wrote it, secrets already hidden
				const detail = copy.closest('.tx-detail');
				if (!detail) return;
				const said = detail.querySelector('.tx-copied');
				const tell = (text: string) => {
					if (!said || signal?.aborted) return;
					said.textContent = text;
					const timer = setTimeout(() => {
						timers.delete(timer);
						if (said.textContent === text) said.textContent = '';
					}, 3000);
					timers.add(timer);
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
				const line = end.dataset.end
					? panels.querySelector<HTMLElement>('#' + CSS.escape(end.dataset.end))
					: null;
				if (line) {
					line.scrollIntoView({ block: 'end' });
					line.focus({ preventScroll: true });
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
			const pane = paneNow();
			const under = pane !== null && isUnder(pane);
			// a second click shuts it, and the second of a double-click is no second press
			if (under && e.detail > 0 && a.getAttribute('aria-expanded') === 'true') {
				if (e.detail === 1) close(pane, a);
				return;
			}
			// Enter on a link is a click with no detail: it opens the line in the pane
			select(a.dataset.at ?? null, {
				address: true,
				pane: e.detail === 0 || stacked.matches,
				person: true
			});
		},
		{ signal }
	);
	panels.addEventListener(
		'keydown',
		(e) => {
			const target = e.target;
			if (!(target instanceof Element)) return;
			const pane = paneNow();
			const inPane = pane?.contains(target) === true;
			if (e.key === 'Escape' && pane !== null && isUnder(pane)) {
				const on = links().find((l) => l.tabIndex === 0);
				if (on && !pane.hidden && (inPane || target === on)) {
					e.preventDefault();
					close(pane, on);
					on.focus();
					return;
				}
			}
			// a pane under its line stands in the timeline, and its own folds are no lines of it
			const a = inPane
				? null
				: target.closest<HTMLElement>('.tx-list a[data-at], .tx-fold summary');
			if (a) {
				// the lines on show: a Tool call in a closed fold is not one, its fold's own line is
				const shown = Array.from(
					panels.querySelectorAll<HTMLElement>('.tx-list a[data-at], .tx-fold summary')
				).filter((s) => !s.closest('details:not([open]) > ol') && !pane?.contains(s));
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
			} else if (e.key === 'Escape' && inPane) {
				const on = links().find((l) => l.tabIndex === 0);
				if (on) on.focus();
			}
		},
		{ signal }
	);
	// a fold that opens or closes shows or hides the line, so a pane under it moves along; `toggle` does not bubble
	panels.addEventListener(
		'toggle',
		() => {
			const pane = paneNow();
			const on = links().find((l) => l.tabIndex === 0);
			if (pane && on) place(pane, on);
		},
		{ capture: true, signal }
	);
	address.follow(() => {
		const at = address.named();
		if (at) select(at, { scroll: true, open: true, person: true });
	}, signal);
	return part;
}
