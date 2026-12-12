// The Survey tab's half of Make this the Feature (`makeHtml` in src/ui-survey.ts): a press posts the candidate's Survey and rank to the page's own server (SURVEY_MAKE_PATH), which makes its Feature on the Tracker; the push that follows draws the card again, with the Feature made in place of the button, or with why the Tracker failed. What a refused press said stays on its card across a live swap, until it is pressed again.
// the presses in flight, and what each refused one said, by the candidate's key
const surveyBusy = new Set<string>();
const surveyResults: Record<string, string | undefined> = {};
// a candidate's button, as a press in flight or none leaves it
function surveyButtons(key: string, busy: boolean): void {
	for (const b of document.querySelectorAll<HTMLButtonElement>('button[data-smake]')) {
		if (b.dataset.smkey !== key) continue;
		b.disabled = busy;
		b.textContent = busy ? SURVEY_WORDS.making : SURVEY_WORDS.button;
	}
}
function applySurvey(): void {
	for (const key of surveyBusy) surveyButtons(key, true);
	for (const out of document.querySelectorAll<HTMLElement>('[data-smresult]')) {
		const said = surveyResults[out.dataset.smresult ?? ''];
		// none said here: the server's own words, if it drew any, stay
		if (said === undefined) continue;
		out.hidden = false;
		out.textContent = said;
		out.dataset.ok = 'false';
	}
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
	surveyButtons(key, false);
	surveyResults[key] = failed === null ? undefined : SURVEY_WORDS.failed + ': ' + failed;
	applySurvey();
}
// a press on Make this the Feature; true when it was one
function surveyClick(t: Element | null): boolean {
	const make = t && t.closest<HTMLElement>('button[data-smake]');
	if (!make) return false;
	void surveyMake(make);
	return true;
}
