// Follows a running Session (`sessionMain` in src/ui.ts) inside the element it is given, beside the Transcript started there (src/browser/transcript.ts). `startSession` is the one name this script puts in the page's scope. The Session page starts it at the foot of this file; a page that starts its parts itself says so (`data-holds-parts` on its body).

// What the page that holds a running Session gives it: which box scrolls, and what of it is in the address.
interface SessionPage {
	// the box that scrolls the Transcript, looked for at each move
	readonly box: () => Element;
	// calls `moved` each time that box scrolls, until `ended`
	readonly scrolls: (moved: () => void, ended: AbortSignal | undefined) => void;
	// whether the address names a line, which is the person's choice
	readonly named: () => boolean;
	// takes the line out of the address, as Follow goes back to the newest
	readonly forget: () => void;
	// a page that is the Session's alone: its ids are looked for in all of it, and the strip over its content (`data-bar-said`) is outside the element
	readonly whole?: Document;
}
interface SessionPart {
	// takes one event of the Session's stream (`sessionChanges` in src/ui.ts), which another stream may have brought
	readonly take: (got: unknown) => void;
	// the window has another width, so the lines wrap elsewhere: a page that follows goes to the end again
	readonly resized: () => void;
	readonly stop: () => void;
}

// Each event brings the head again (saying `head-drawn`, so the header's actions show a press still waiting) and what changed of the Transcript view since the stream's last event (the first event of a stream brings it whole), which makes the view that replaces the one drawn; the selected line, every open fold (`details[data-key]`), the place read in the pane and the focus are kept, as the Logbook page keeps what the person chose. While following, the newest line is selected and the page keeps to the end; the person selecting a line (the Transcript's `line-chosen`) or scrolling up pauses it, and Follow resumes it. The last event hides Follow and takes the newest Passage's Building mark off (`live`).
// It opens the stream the element names (`data-events`); with none named, the page brings each event itself (`take`). Starting it in the same element again, for another Session, first ends the one before. An element without one of its parts has nothing to follow, and gets null.
function startSession(panels: HTMLElement, page: SessionPage): SessionPart | null {
	// what each event brings: the head, and the view as a patch of the view sent before (src/view-patch.ts)
	type SessionEvent = { head: string; view: readonly (number | string)[]; done: boolean };
	startSession.started.get(panels)?.stop();
	const find = (id: string) =>
		page.whole ? page.whole.getElementById(id) : panels.querySelector<HTMLElement>('#' + id);
	const head = find('session-head');
	const view = find('session-view');
	const bar = find('follow-bar');
	const said = find('follow-said');
	if (!head || !view || !bar || !said) return null;
	// a script run over stand-in elements may have no AbortController, and nothing there to end
	const ended = typeof AbortController === 'function' ? new AbortController() : null;
	const signal = ended?.signal;
	// how long the running Session has run and when it last wrote, ticked each second; once the newer of the two (the one carrying `data-stuck`) is older than the person's Stuck limit, the status beside them says Stuck, as the Fleet would, and says it once
	const tick = () => {
		const now = Date.now();
		for (const t of head.querySelectorAll<HTMLElement>('time[data-since]')) {
			const since = t.dataset.since;
			if (since === undefined) continue;
			const ms = now - Date.parse(since);
			t.textContent = t.dataset.ago === undefined ? elapsed(ms) : ago(ms);
		}
		const quiet = head.querySelector<HTMLElement>('time[data-stuck]');
		const stuck = head.querySelector<HTMLElement>('.stuck');
		if (!quiet || !stuck) return;
		const limit = Number(quiet.dataset.stuck);
		const isStuck = now - Date.parse(quiet.dataset.since ?? '') >= limit;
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
	const ticking = setInterval(tick, 1000);
	let shown = head.innerHTML;
	let drawn = view.innerHTML;
	// whether the last event came, or the page went on to another Session
	let isOver = false;
	let source: EventSource | null = null;
	let again: number | undefined;
	// an address that names a line is the person's choice: the page opens there, paused
	let following = !page.named();
	const atEnd = () => {
		const b = page.box();
		return b.scrollHeight - b.scrollTop - b.clientHeight < 48;
	};
	const toEnd = () => {
		const b = page.box();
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
	// the Transcript's script selects it, as the page's choice and not the person's; null where none was open
	const pick = (at: string | null) => {
		panels.dispatchEvent(new CustomEvent('transcript-drawn', { detail: at }));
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
	panels.addEventListener('line-chosen', pause, { signal });
	// a detail under its line came in after the page moved to the end
	panels.addEventListener(
		'line-shown',
		() => {
			if (following) toEnd();
		},
		{ signal }
	);
	find('follow')?.addEventListener(
		'click',
		() => {
			// the address no longer names the line the person chose
			page.forget();
			follow();
		},
		{ signal }
	);
	// scrolling up, away from the end, pauses; the page's own move to the end goes down and does not
	let top = page.box().scrollTop;
	page.scrolls(() => {
		const now = page.box().scrollTop;
		if (now < top && !atEnd()) pause();
		top = now;
	}, signal);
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
		const pane = find('tx-pane');
		const read = pane ? pane.scrollTop : 0;
		const back = focusKey(document.activeElement);
		view.innerHTML = markup;
		drawn = markup;
		for (const d of view.querySelectorAll<HTMLDetailsElement>('details[data-key]'))
			if (opened.includes(d.dataset.key)) d.open = true;
		const at = following ? newest() : was;
		pick(at);
		const now = find('tx-pane');
		if (now && at !== null && at === was) now.scrollTop = read;
		const focused = back === null ? null : view.querySelector<HTMLElement>(back);
		if (focused) focused.focus({ preventScroll: true });
		if (following) toEnd();
	};
	// an event as the server sent it, or null when it is not one
	const sessionEvent = (got: unknown): SessionEvent | null => {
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
	const take = (data: unknown) => {
		const got = sessionEvent(data);
		if (!got || isOver) return;
		if (got.head !== shown) {
			swapIn(head, got.head);
			// the strip over the Transcript says how the Session stands, in the head's own short words
			const stands = (page.whole ?? panels).querySelector<HTMLElement>('[data-bar-said]');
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
			isOver = true;
			source?.close();
			// an ended Session has nothing more to follow, and no Passage the Coding agent is on
			bar.hidden = true;
			view.classList.remove('live');
		}
	};
	const listen = () => {
		if (panels.dataset.events === undefined) return;
		const opened = new EventSource(panels.dataset.events);
		source = opened;
		opened.onmessage = (e: MessageEvent<unknown>) => {
			if (typeof e.data === 'string') take(JSON.parse(e.data));
		};
		// a dropped stream is asked for again, and brings the whole view
		opened.onerror = () => {
			opened.close();
			if (!isOver) again = setTimeout(listen, 1000);
		};
	};
	const part: SessionPart = {
		take,
		resized: () => {
			if (following) toEnd();
		},
		stop: () => {
			isOver = true;
			ended?.abort();
			clearInterval(ticking);
			clearTimeout(again);
			source?.close();
			startSession.started.delete(panels);
		}
	};
	startSession.started.set(panels, part);
	if (following) follow();
	else tell();
	listen();
	return part;
}
// the running Session followed in each element
startSession.started = new WeakMap<object, SessionPart>();

{
	const panels = document.getElementById('panels');
	const scroller = document.getElementById('scroll');
	if (panels && scroller && document.querySelector('body[data-holds-parts]') === null)
		startSession(panels, {
			// the region, or the page itself where the region does not scroll (a short or narrow window)
			box: () =>
				scroller.scrollHeight > scroller.clientHeight
					? scroller
					: (document.scrollingElement ?? scroller),
			scrolls: (moved, signal) => {
				scroller.addEventListener('scroll', moved, { signal });
				addEventListener('scroll', moved, { signal });
			},
			named: () => /^#(passage|call)-\d+$/.test(location.hash),
			forget: () => {
				if (/^#(passage|call)-/.test(location.hash))
					history.replaceState(null, '', location.pathname + location.search);
			},
			whole: document
		});
}
