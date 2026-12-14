// The Feature page's reply to an Open issue (`answerForm` in src/ui-logbook-map.ts, docs/adr/0053): Send reply posts the picked Choice and the note to the page's own server, which posts them as the person's reply on the pull request, and the form then says what it posted, or why it did not. A press with no Choice picked posts nothing.
async function replySend(form: HTMLFormElement): Promise<void> {
	const said = form.querySelector<HTMLElement>('[data-said]');
	const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
	const tell = (text: string, ok: boolean) => {
		if (said === null) return;
		said.textContent = text;
		said.dataset.ok = String(ok);
	};
	const picked = form.querySelector<HTMLInputElement>('input[name="pick"]:checked');
	if (picked === null) {
		tell('Pick one of its Choices first.', false);
		return;
	}
	const note = form.querySelector<HTMLTextAreaElement>('textarea[name="note"]')?.value ?? '';
	if (button) button.disabled = true;
	tell('Sending…', true);
	try {
		const res = await fetch(form.dataset.reply ?? '', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ letter: picked.value, note })
		});
		const body: unknown = await res.json().catch(() => null);
		const field = (name: string) => {
			if (typeof body !== 'object' || body === null) return '';
			const value: unknown = Object.entries(body).find(([key]) => key === name)?.[1];
			return typeof value === 'string' ? value : '';
		};
		if (res.ok) {
			form.dataset.sent = 'true';
			for (const input of form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
				'input, textarea'
			))
				input.disabled = true;
			tell(`Sent: ${field('said')}`, true);
			return;
		}
		tell(`Could not send it: ${field('why') || `the page answered ${String(res.status)}`}`, false);
	} catch {
		tell('Could not send it: the page did not answer. Is `nightjar ui` still running?', false);
	}
	if (button) button.disabled = false;
}
document.addEventListener('submit', (e) => {
	const form = e.target instanceof HTMLFormElement ? e.target : null;
	if (form === null || form.dataset.reply === undefined) return;
	e.preventDefault();
	if (form.dataset.sent !== 'true') void replySend(form);
});
