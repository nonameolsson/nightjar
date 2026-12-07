{
	// The Session page's own script: it follows a running Session. Each event brings the head again (saying `head-drawn`, so the header's actions show a press still waiting) and the whole Transcript view, which replaces the one drawn; the selected line, every open fold (`details[data-key]`), the place read in the pane and the focus are kept, as the Logbook page keeps what the person chose. While following, the newest line is selected and the page keeps to the end; the person selecting a line (src/browser/transcript.ts's `line-chosen`) or scrolling up pauses it, and Follow resumes it. The last event hides Follow and takes the newest Passage's Building mark off (`live`). It runs in a block of its own: the shell's script already declares `scroller` in the scope every classic script shares, and a second declaration there throws before anything follows.
	// what each event brings, as sessionUpdate in src/ui.ts sends it
	type SessionEvent = { head: string; view: string; done: boolean };
	const panels = document.getElementById('panels') as HTMLElement;
	const scroller = document.getElementById('scroll') as HTMLElement;
	const head = document.getElementById('session-head') as HTMLElement;
	const view = document.getElementById('session-view') as HTMLElement;
	const bar = document.getElementById('follow-bar') as HTMLElement;
	const said = document.getElementById('follow-said') as HTMLElement;
	let shown = head.innerHTML;
	let drawn = view.innerHTML;
	let ended = false;
	// an address that names a line is the person's choice: the page opens there, paused
	let following = !/^#(passage|call)-\d+$/.test(location.hash);
	// the box that scrolls: the region, or the page itself where the region does not (a short or narrow window)
	const box = () =>
		scroller.scrollHeight > scroller.clientHeight
			? scroller
			: (document.scrollingElement as Element);
	const atEnd = () => {
		const b = box();
		return b.scrollHeight - b.scrollTop - b.clientHeight < 48;
	};
	const toEnd = () => {
		const b = box();
		b.scrollTop = b.scrollHeight;
	};
	const lines = () => Array.from(view.querySelectorAll<HTMLElement>('.tx-list a[data-at]'));
	const newest = () => {
		const all = lines();
		return all.length === 0 ? null : ((all[all.length - 1] as HTMLElement).dataset.at as string);
	};
	const selected = () => {
		const on = lines().find((a) => a.getAttribute('aria-current') === 'true');
		return on ? (on.dataset.at as string) : null;
	};
	// the Transcript's script selects it, as the page's choice and not the person's
	const pick = (at: string | null) => {
		if (at !== null) panels.dispatchEvent(new CustomEvent('transcript-drawn', { detail: at }));
	};
	const tell = () => {
		said.textContent = following
			? 'Following the end of the Transcript.'
			: 'Paused. Follow goes back to the end of the Transcript.';
	};
	const follow = () => {
		following = true;
		tell();
		pick(newest());
		toEnd();
	};
	const pause = () => {
		if (!following) return;
		following = false;
		tell();
	};
	panels.addEventListener('line-chosen', pause);
	(document.getElementById('follow') as HTMLElement).addEventListener('click', () => {
		// the address no longer names the line the person chose
		if (/^#(passage|call)-/.test(location.hash))
			history.replaceState(null, '', location.pathname + location.search);
		follow();
	});
	// scrolling up, away from the end, pauses; the page's own move to the end goes down and does not
	let top = box().scrollTop;
	const scrolled = () => {
		const now = box().scrollTop;
		if (now < top && !atEnd()) pause();
		top = now;
	};
	scroller.addEventListener('scroll', scrolled);
	addEventListener('scroll', scrolled);
	// what has focus inside the Transcript, as a selector that finds it again in the view drawn next
	const focusKey = (el: Element | null): string | null => {
		if (!el || !view.contains(el)) return null;
		const at = (el as HTMLElement).dataset;
		if (el.id === 'tx-pane') return '#tx-pane';
		if (el.matches('.tx-list a[data-at]')) return '.tx-list a[data-at="' + (at.at as string) + '"]';
		if (el.matches('a[data-jump]')) return 'a[data-jump="' + (at.jump as string) + '"]';
		const parent = el.parentElement;
		if (el.matches('summary') && parent && parent.dataset.key)
			return 'details[data-key="' + parent.dataset.key + '"] > summary';
		const detail = el.closest<HTMLElement>('.tx-detail');
		if (detail && el.matches('[data-copy-line]'))
			return '.tx-detail[data-at="' + (detail.dataset.at as string) + '"] [data-copy-line]';
		return null;
	};
	const redraw = (markup: string) => {
		const opened = Array.from(view.querySelectorAll<HTMLElement>('details[open]')).map(
			(d) => d.dataset.key
		);
		const was = selected();
		const pane = document.getElementById('tx-pane');
		const read = pane ? pane.scrollTop : 0;
		const back = focusKey(document.activeElement);
		view.innerHTML = markup;
		drawn = markup;
		for (const d of view.querySelectorAll<HTMLDetailsElement>('details[data-key]'))
			if (opened.includes(d.dataset.key)) d.open = true;
		const at = following ? newest() : was;
		pick(at);
		const now = document.getElementById('tx-pane');
		if (now && at !== null && at === was) now.scrollTop = read;
		const again = back === null ? null : view.querySelector<HTMLElement>(back);
		if (again) again.focus({ preventScroll: true });
		if (following) toEnd();
	};
	const listen = () => {
		const source = new EventSource(panels.dataset.events as string);
		source.onmessage = (e) => {
			const got = JSON.parse(e.data as string) as SessionEvent;
			if (got.head !== shown) {
				head.innerHTML = got.head;
				shown = got.head;
				// the header's actions are drawn anew: their script shows again a press waiting for its second
				panels.dispatchEvent(new CustomEvent('head-drawn'));
			}
			if (got.view !== drawn) redraw(got.view);
			if (got.done) {
				ended = true;
				source.close();
				// an ended Session has nothing more to follow, and no Passage the Coding agent is on
				bar.hidden = true;
				view.classList.remove('live');
			}
		};
		// a dropped stream is asked for again, and brings the whole view
		source.onerror = () => {
			source.close();
			if (!ended) setTimeout(listen, 1000);
		};
	};
	if (following) follow();
	else tell();
	listen();
}
