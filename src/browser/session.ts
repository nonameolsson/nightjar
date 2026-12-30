(() => {
	// The Session page's own script: it follows a running Session. Each event brings the head again (saying `head-drawn`, so the header's actions show a press still waiting) and what changed of the Transcript view since the stream's last event (the first event of a stream brings it whole), which makes the view that replaces the one drawn; the selected line, every open fold (`details[data-key]`), the place read in the pane and the focus are kept, as the Logbook page keeps what the person chose. While following, the newest line is selected and the page keeps to the end; the person selecting a line (src/browser/transcript.ts's `line-chosen`) or scrolling up pauses it, and Follow resumes it. The last event hides Follow and takes the newest Passage's Building mark off (`live`). It runs in a function of its own: the shell's script already declares `scroller` in the scope every classic script shares, and a second declaration there throws before anything follows; a page without one of its elements is one it has nothing to follow on, so it stops there.
	// what each event brings, as the Session's stream in src/ui.ts sends it: the head, and the view as a patch of the view it sent before (src/view-patch.ts)
	type SessionEvent = { head: string; view: readonly (number | string)[]; done: boolean };
	const panels = document.getElementById('panels');
	const scroller = document.getElementById('scroll');
	const head = document.getElementById('session-head');
	const view = document.getElementById('session-view');
	const bar = document.getElementById('follow-bar');
	const said = document.getElementById('follow-said');
	if (!panels || !scroller || !head || !view || !bar || !said) return;
	// how long the running Session has run and when it last wrote, ticked each second; once its last sign of life (the status's `data-quiet-since`) is older than the person's Stuck limit (`data-limit`), the status beside them says Stuck, as the Fleet would, and says it once. A status with neither is one whose Build waits to run a command, which is never Stuck
	const tick = () => {
		const now = Date.now();
		for (const t of head.querySelectorAll<HTMLElement>('time[data-since]')) {
			const since = t.dataset.since;
			if (since === undefined) continue;
			const ms = now - Date.parse(since);
			t.textContent = t.dataset.ago === undefined ? elapsed(ms) : ago(ms);
		}
		const stuck = head.querySelector<HTMLElement>('.stuck');
		if (!stuck) return;
		const { quietSince, limit } = stuck.dataset;
		const isStuck = quietSince !== undefined && now - Date.parse(quietSince) >= Number(limit);
		if (isStuck === stuck.childElementCount > 0) return;
		stuck.replaceChildren();
		if (!isStuck) return;
		const mark = document.createElement('i');
		mark.className = 'tmark';
		mark.dataset.trouble = 'stuck';
		const why = document.createElement('span');
		why.className = 'sr';
		why.textContent = `: nothing written to its Transcript for ${stuck.dataset.minutes ?? ''} minutes or more`;
		stuck.title = `Nothing written to its Transcript for ${stuck.dataset.minutes ?? ''} minutes or more`;
		stuck.append(mark, 'Stuck', why);
	};
	tick();
	setInterval(tick, 1000);
	let shown = head.innerHTML;
	let drawn = view.innerHTML;
	let ended = false;
	// an address that names a line is the person's choice: the page opens there, paused
	let following = !/^#(passage|call)-\d+$/.test(location.hash);
	// the box that scrolls: the region, or the page itself where the region does not (a short or narrow window)
	const box = () =>
		scroller.scrollHeight > scroller.clientHeight
			? scroller
			: (document.scrollingElement ?? scroller);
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
		const last = lines().at(-1);
		return last ? (last.dataset.at ?? null) : null;
	};
	const selected = () => {
		const on = lines().find((a) => a.getAttribute('aria-current') === 'true');
		return on ? (on.dataset.at ?? null) : null;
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
	const followButton = document.getElementById('follow');
	if (followButton)
		followButton.addEventListener('click', () => {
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
		if (!el || !view.contains(el) || !(el instanceof HTMLElement)) return null;
		const at = el.dataset;
		if (el.id === 'tx-pane') return '#tx-pane';
		if (el.matches('.tx-list a[data-at]')) return '.tx-list a[data-at="' + (at.at ?? '') + '"]';
		if (el.matches('a[data-jump]')) return 'a[data-jump="' + (at.jump ?? '') + '"]';
		const parent = el.parentElement;
		if (el.matches('summary') && parent && parent.dataset.key)
			return 'details[data-key="' + parent.dataset.key + '"] > summary';
		const detail = el.closest<HTMLElement>('.tx-detail');
		if (detail && el.matches('[data-copy-line]'))
			return '.tx-detail[data-at="' + (detail.dataset.at ?? '') + '"] [data-copy-line]';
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
	// an event as the server sent it, or null when it is not one
	const sessionEvent = (data: unknown): SessionEvent | null => {
		if (typeof data !== 'string') return null;
		const got: unknown = JSON.parse(data);
		if (typeof got !== 'object' || got === null) return null;
		if (!('head' in got) || !('view' in got) || !('done' in got)) return null;
		const parts: unknown = got.view;
		return typeof got.head === 'string' &&
			Array.isArray(parts) &&
			parts.every((p) => typeof p === 'number' || typeof p === 'string') &&
			typeof got.done === 'boolean'
			? { head: got.head, view: parts, done: got.done }
			: null;
	};
	const listen = () => {
		if (panels.dataset.events === undefined) return;
		const source = new EventSource(panels.dataset.events);
		source.onmessage = (e) => {
			const got = sessionEvent(e.data);
			if (!got) return;
			if (got.head !== shown) {
				swapIn(head, got.head);
				// the strip over the Transcript says how the Session stands, in the head's own short words
				const stands = document.querySelector<HTMLElement>('[data-bar-said]');
				const short = head.querySelector<HTMLElement>('[data-short]')?.dataset.short ?? '';
				if (stands && stands.textContent !== short) {
					stands.textContent = short;
					stands.hidden = short === '';
				}
				shown = got.head;
				tick();
				// the header's actions are drawn anew: their script shows again a press waiting for its second
				panels.dispatchEvent(new CustomEvent('head-drawn'));
			}
			// the event names the pieces of the view the stream sent before (the one drawn) that are still the same, and holds the rest; a stream asked for again starts from nothing, so its first event holds it all
			const markup = viewPatched(drawn, got.view);
			if (markup !== drawn) redraw(markup);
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
})();
