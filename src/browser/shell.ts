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
	if (!(button instanceof HTMLButtonElement)) return;
	const url = button.dataset.caseFile;
	if (url === undefined || button.disabled) return;
	const say = button.nextElementSibling;
	const label = button.textContent;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const told = (text: string) => {
		if (!(say instanceof HTMLElement)) return;
		clearTimeout(timer);
		say.textContent = text;
		timer = setTimeout(() => {
			say.textContent = '';
		}, 3000);
	};
	const idle = () => {
		button.disabled = false;
		button.removeAttribute('aria-busy');
		button.textContent = label;
	};
	// the copy did not land: the text, selected in a dialog, for Cmd/Ctrl+C, and the link to the file
	const offer = (text: string) => {
		const dialog = document.createElement('dialog');
		dialog.className = 'case-file-copy';
		const note = document.createElement('p');
		note.textContent =
			'The browser would not copy it. Press Ctrl+C (Cmd+C on a Mac) to copy the Case file.';
		const area = document.createElement('textarea');
		area.readOnly = true;
		area.value = text;
		area.setAttribute('aria-label', 'Case file');
		const link = document.createElement('a');
		link.href = url;
		link.textContent = 'Open case-file.md';
		const close = document.createElement('button');
		close.type = 'button';
		close.className = 'copy';
		close.textContent = 'Close';
		close.addEventListener('click', () => dialog.close());
		dialog.addEventListener('close', () => dialog.remove());
		const row = document.createElement('div');
		row.append(link, close);
		dialog.append(note, area, row);
		document.body.append(dialog);
		dialog.showModal();
		area.focus();
		area.select();
	};
	button.disabled = true;
	button.setAttribute('aria-busy', 'true');
	button.textContent = 'Copying…';
	told('Copying the Case file…');
	let failure: string | undefined;
	const read = fetch(url).then(
		(got) => {
			if (!got.ok) {
				failure = `Could not read the Case file: the page answered ${String(got.status)}`;
				throw new Error(failure);
			}
			return got.text();
		},
		(error: unknown) => {
			failure = `Could not read the Case file: ${error instanceof Error ? error.message : 'no answer'}`;
			throw error;
		}
	);
	const text = read;
	let written: Promise<void>;
	try {
		written = window.ClipboardItem
			? navigator.clipboard.write([
					new ClipboardItem({
						'text/plain': text.then((value) => new Blob([value], { type: 'text/plain' }))
					})
				])
			: text.then((value) => navigator.clipboard.writeText(value));
	} catch {
		written = Promise.reject(new Error('no clipboard'));
	}
	written.then(
		() => {
			idle();
			told('Case file copied');
		},
		() => {
			idle();
			if (failure !== undefined) {
				told(failure);
				return;
			}
			// the write was refused (or the clipboard is missing): the fetch may still be settling
			text.then(
				(value) => {
					told('Could not copy the Case file');
					offer(value);
				},
				() => told(failure ?? 'Could not read the Case file')
			);
		}
	);
});
