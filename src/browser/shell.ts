const scroller = document.getElementById('scroll') as HTMLElement;
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => {
	scroller.tabIndex = flow.matches ? -1 : 0;
};
place();
flow.addEventListener('change', place);
// a copy button puts its command on the clipboard
document.addEventListener('click', (e) => {
	const target = e.target as Element | null;
	const button = target && target.closest ? target.closest<HTMLElement>('button[data-copy]') : null;
	if (!button) return;
	try {
		void navigator.clipboard.writeText(button.dataset.copy as string).then(() => {
			const was = button.textContent;
			button.textContent = 'copied';
			setTimeout(() => {
				button.textContent = was;
			}, 1500);
		});
	} catch {}
});
// the Case file button fetches the Markdown the page serves and puts it on the clipboard; the write begins inside the click, with the text still to come, as Safari asks
document.addEventListener('click', (e) => {
	const target = e.target as Element | null;
	const button =
		target && target.closest ? target.closest<HTMLElement>('button[data-case-file]') : null;
	if (!button) return;
	const say = button.nextElementSibling as HTMLElement;
	const told = (text: string) => {
		say.textContent = text;
		setTimeout(() => {
			say.textContent = '';
		}, 3000);
	};
	try {
		const read = fetch(button.dataset.caseFile as string).then((got) => {
			if (!got.ok) throw new Error(String(got.status));
			return got.text();
		});
		const written = window.ClipboardItem
			? navigator.clipboard.write([
					new ClipboardItem({
						'text/plain': read.then((text) => new Blob([text], { type: 'text/plain' }))
					})
				])
			: read.then((text) => navigator.clipboard.writeText(text));
		written.then(
			() => told('Case file copied'),
			() => told('Could not copy the Case file')
		);
	} catch {
		told('Could not copy the Case file');
	}
});
