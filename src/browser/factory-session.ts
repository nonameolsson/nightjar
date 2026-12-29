// The Session open in the factory's Feature (`sessionHtml` in src/ui-factory.ts), run by the Session page's own scripts in the place it has there (`#session`): its Transcript, its Build's actions and, while a run writes it, the following of its end. The page's script (src/browser/factory.ts) says what each event brings of it, and keeps the chosen line in the address.

// What the factory gives the open Session
interface SessionHost {
	// the line of the Transcript the address names, null where it names none
	readonly line: () => string | null;
	// puts a line in the address, or takes it out, with no step for Back
	readonly name: (line: string | null) => void;
	readonly say: (text: string) => void;
}
interface OpenedSession {
	// the Session's place on the page as a drawing `next` leaves it: it stays the same element, with its lines, its folds and its focus, where `next` has the same Session of the same Feature
	readonly keep: (next: ParentNode) => HTMLElement | undefined;
	// starts the Session in its place, filled by the stream's first event of it or, with none, by the page
	readonly start: (place: HTMLElement, event: unknown) => void;
	// one more event of the Session that is started
	readonly take: (event: unknown) => void;
	// the address names another line of it now
	readonly moved: () => void;
	// the window has another width
	readonly resized: () => void;
	readonly stop: () => void;
}

function factorySession(host: SessionHost): OpenedSession {
	let transcript: TranscriptPart | null = null;
	let actions: ActionsPart | null = null;
	let following: SessionPart | null = null;
	let ended: AbortController | null = null;
	let moved = () => {};
	const placeOf = (root: ParentNode) => root.querySelector<HTMLElement>('#session');
	const featureOf = (root: ParentNode) =>
		root.querySelector<HTMLElement>('#open')?.dataset.open ?? null;
	// the page itself scrolls the Transcript, at every width
	const scroller = () => document.scrollingElement ?? document.documentElement;

	const stop = () => {
		following?.stop();
		transcript?.stop();
		actions?.stop();
		ended?.abort();
		following = null;
		transcript = null;
		actions = null;
		ended = null;
		moved = () => {};
	};
	// a link to a place in the Session, as from its head to what the check said, goes there with no entry in the browser's history; one the Transcript took is its own
	const goInside = (place: HTMLElement) => (e: MouseEvent) => {
		const link =
			e.target instanceof Element && !e.defaultPrevented
				? e.target.closest<HTMLAnchorElement>('a[href^="#"]')
				: null;
		const name = link?.getAttribute('href')?.slice(1) ?? '';
		const to = name === '' ? null : place.querySelector<HTMLElement>(`#${CSS.escape(name)}`);
		if (to === null) return;
		e.preventDefault();
		if (!to.hasAttribute('tabindex')) to.tabIndex = -1;
		to.scrollIntoView({ block: 'start' });
		to.focus({ preventScroll: true });
	};
	const take = (event: unknown) => {
		if (following === null) return;
		following.take(event);
		const place = placeOf(document);
		if (typeof event !== 'object' || event === null || !('done' in event) || event.done !== true)
			return;
		following.stop();
		following = null;
		place?.removeAttribute('data-live');
		const how = Array.from(place?.querySelectorAll('#session-head dd[data-end]') ?? []).at(-1);
		host.say(how ? `The Session ended: ${how.textContent}.` : 'The Session ended.');
	};
	return {
		keep: (next) => {
			const now = placeOf(document);
			const then = placeOf(next);
			if (now === null || then === null || featureOf(document) !== featureOf(next))
				return undefined;
			const same =
				now.dataset.sessionId === then.dataset.sessionId &&
				now.dataset.found !== undefined &&
				then.dataset.found !== undefined &&
				// a fix round took an ended Session up again
				(now.dataset.live !== undefined || then.dataset.live === undefined);
			return same ? now : undefined;
		},
		start: (place, event) => {
			stop();
			if (place.dataset.found === undefined) return;
			const head = place.querySelector('#session-head');
			const view = place.querySelector('#session-view');
			if (head === null || view === null) return;
			if (typeof event === 'object' && event !== null && 'head' in event && 'view' in event) {
				if (typeof event.head === 'string') head.innerHTML = event.head;
				if (
					Array.isArray(event.view) &&
					event.view.every((p) => typeof p === 'string' || typeof p === 'number')
				)
					view.innerHTML = viewPatched('', event.view);
			}
			ended = new AbortController();
			transcript = startTranscript(place, {
				named: host.line,
				name: host.name,
				unname: () => {
					host.name(null);
				},
				follow: (then) => {
					moved = then;
				}
			});
			place.addEventListener('click', goInside(place), { signal: ended.signal });
			actions = startSessionActions(place);
			if (place.dataset.live === undefined) return;
			following = startSession(place, {
				box: scroller,
				scrolls: (then, signal) => {
					addEventListener('scroll', then, { signal });
				},
				named: () => host.line() !== null,
				forget: () => {
					host.name(null);
				}
			});
			if (event !== null) take(event);
		},
		take,
		moved: () => {
			moved();
		},
		resized: () => {
			following?.resized();
		},
		stop
	};
}
