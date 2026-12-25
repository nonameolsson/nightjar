// The Survey tab's half of Make this the Feature (`makeHtml` in src/ui-survey.ts): a press posts the candidate's Survey and rank to the page's own server (SURVEY_MAKE_PATH), which makes its Feature on the Tracker; the push that follows draws the card again, with the Feature made in place of the button, or with why the Tracker failed. What a refused press said stays on its card across a live swap, until it is pressed again.
// the presses in flight, and what each refused one said, by the candidate's key
const surveyBusy = new Set<string>();
const surveyResults: Record<string, string | undefined> = {};
// the candidate whose button was pressed once and waits for its second press, as the Fleet's actions do; the ask stays until that press, Escape, a click elsewhere or focus leaving it
let surveyArmed: string | null = null;
// the candidate a press went through for, until its card shows the Feature made: focus then goes there, as its button is gone
let surveyMade: string | null = null;
// every candidate's button, as the presses stand
function surveyButtons(): void {
	for (const b of document.querySelectorAll<HTMLElement>('button[data-smake]')) {
		const key = b.dataset.smkey ?? '';
		const busy = surveyBusy.has(key);
		const armed = surveyArmed === key;
		const words = busy
			? SURVEY_WORDS.making
			: armed
				? (b.dataset.smask ?? SURVEY_WORDS.button)
				: SURVEY_WORDS.button;
		if (b.textContent !== words) b.textContent = words;
		b.dataset.armed = String(armed);
		if (!b.setAttribute) continue;
		// it keeps focus while the press is on its way, as a disabled button would drop it
		b.setAttribute('aria-disabled', String(busy));
		b.setAttribute('aria-label', words + (armed ? ' ' + SURVEY_WORDS.again : ''));
	}
}
function surveyArm(key: string | null): void {
	if (surveyArmed === key) return;
	surveyArmed = key;
	surveyButtons();
}
function applySurvey(): void {
	surveyButtons();
	for (const out of document.querySelectorAll<HTMLElement>('[data-smresult]')) {
		const said = surveyResults[out.dataset.smresult ?? ''];
		// none said here: the server's own words, if it drew any, stay
		if (said === undefined) continue;
		out.hidden = false;
		out.textContent = said;
		out.dataset.ok = 'false';
	}
	if (surveyMade === null) return;
	const made = Array.from(document.querySelectorAll<HTMLElement>('[data-smade]')).find(
		(p) => p.dataset.smade === surveyMade
	);
	if (!made) return;
	surveyMade = null;
	const at = document.activeElement;
	if (!at || at === document.body) made.focus();
}
async function surveyMake(button: HTMLElement): Promise<void> {
	const key = button.dataset.smkey;
	const survey = button.dataset.survey;
	const rank = button.dataset.smake;
	if (key === undefined || survey === undefined || rank === undefined || surveyBusy.has(key))
		return;
	surveyBusy.add(key);
	surveyResults[key] = undefined;
	applySurvey();
	let failed: string | null;
	try {
		const res = await fetch(
			SURVEY_MAKE_PATH +
				'?survey=' +
				encodeURIComponent(survey) +
				'&rank=' +
				encodeURIComponent(rank),
			{ method: 'POST' }
		);
		failed = res.ok ? null : (await fleetWhy(res)) || unansweredWhy(res.status);
	} catch {
		failed = unansweredWhy(0);
	}
	surveyBusy.delete(key);
	if (failed === null) {
		surveyMade = key;
		fleetSay(SURVEY_WORDS.made);
	}
	surveyResults[key] = failed === null ? undefined : SURVEY_WORDS.failed + ': ' + failed;
	applySurvey();
}
// a click anywhere: on Make this the Feature it asks, or makes it on the second press, and anywhere else it calls off the ask; true when it was a press on one
function surveyClick(t: Element | null): boolean {
	const make = t && t.closest<HTMLElement>('button[data-smake]');
	const key = make ? (make.dataset.smkey ?? null) : null;
	const confirmed = key !== null && surveyArmed === key;
	surveyArm(null);
	if (!make || key === null) return false;
	if (surveyBusy.has(key)) return true;
	if (confirmed) void surveyMake(make);
	else surveyArm(key);
	return true;
}
if (typeof document.addEventListener === 'function') {
	document.addEventListener('keydown', (e) => {
		if (e.key === 'Escape') surveyArm(null);
	});
	document.addEventListener('focusout', (e) => {
		if (e.relatedTarget instanceof Element) surveyArm(null);
	});
}
