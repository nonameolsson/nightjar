// The views of `nightjar ui`, each at its own URL (`/#today`, `/#board`, `/#table`, `/#overview`, `/#fleet`, `/#measures`, `/#survey`, `/#shortlist`), so a view can be bookmarked and Back returns to the last one; a bare `/` opens the first, Today. The sidebar lists them, and a link from a view to a Logbook or a Session names its view in `?from=`, which the page it opens starts its trail at.
export const VIEWS = [
	['today', 'Today'],
	['board', 'Board'],
	['table', 'Table'],
	['overview', 'Overview'],
	['fleet', 'Fleet'],
	['measures', 'Measures'],
	['survey', 'Survey'],
	['shortlist', 'Shortlist']
] as const;
export type View = (typeof VIEWS)[number][0];
export const FIRST_VIEW: View = 'today';

// Where a trail starts when a link names no view, or one that does not exist: the Board, which a person who opened a page from a bookmark can always go to
export const TRAIL_START: View = 'board';

// The view a `?from=` names; null for no view, or one the page does not have
export function viewOf(raw: string | null | undefined): View | null {
	return VIEWS.find(([view]) => view === raw)?.[0] ?? null;
}

// The view's name as the sidebar writes it
export const viewWord = (view: View): string => VIEWS.find(([v]) => v === view)?.[1] ?? view;
