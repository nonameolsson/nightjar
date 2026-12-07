// a page without the element gets a detached stand-in, so the rest of the script still runs
const scroller = document.getElementById('scroll') ?? document.createElement('div');
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => {
	scroller.tabIndex = flow.matches ? -1 : 0;
};
place();
flow.addEventListener('change', place);
// a copy button puts its command on the clipboard
document.addEventListener('click', (e) => {
	const button = e.target instanceof Element ? e.target.closest('button[data-copy]') : null;
	if (!(button instanceof HTMLElement)) return;
	const text = button.dataset.copy;
	if (text === undefined) return;
	try {
		void navigator.clipboard.writeText(text).then(() => {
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
	const button = e.target instanceof Element ? e.target.closest('button[data-case-file]') : null;
	if (!(button instanceof HTMLElement)) return;
	const url = button.dataset.caseFile;
	if (url === undefined) return;
	const say = button.nextElementSibling;
	const told = (text: string) => {
		if (!(say instanceof HTMLElement)) return;
		say.textContent = text;
		setTimeout(() => {
			say.textContent = '';
		}, 3000);
	};
	try {
		const read = fetch(url).then((got) => {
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
