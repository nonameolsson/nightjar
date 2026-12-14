// a page without the element gets a detached stand-in, so the rest of the script still runs
const scroller = document.getElementById('scroll') ?? document.createElement('div');
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => {
	scroller.tabIndex = flow.matches ? -1 : 0;
};
place();
flow.addEventListener('change', place);
// a choice in the sidebar's repo select opens that repo's Fleet, as its link does; "All repos" opens it with no repo
document.addEventListener('change', (e) => {
	const menu = e.target;
	if (menu instanceof HTMLSelectElement && menu.dataset.sideRepos !== undefined)
		location.href = '/?repo=' + encodeURIComponent(menu.value) + '#fleet';
});
// a copy button puts its command on the clipboard and says so on itself for a moment. Where the page may not write the clipboard (an address that is not this machine's, or a refused permission), it selects the command beside the button instead, for Cmd/Ctrl+C. A second press while it says so starts the moment again rather than keeping the word.
const copyTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
document.addEventListener('click', (e) => {
	const button = e.target instanceof Element ? e.target.closest('button[data-copy]') : null;
	if (!(button instanceof HTMLElement)) return;
	const text = button.dataset.copy;
	if (text === undefined) return;
	button.dataset.label ??= button.textContent;
	const label = button.dataset.label;
	// what the button copies, as its news names it: a command unless it says otherwise (the Workflows page's Copy JSON says "the JSON")
	const what = button.dataset.copyWhat ?? 'the command';
	// the word on the button is for the eye; a screen reader hears the same news from one polite status the page keeps for it
	const heard = (news: string) => {
		const status = document.getElementById('copy-said');
		if (status) {
			status.textContent = news;
			return;
		}
		// a status made now is heard only once it is in the page, so its first news waits a moment
		const made = document.createElement('p');
		made.id = 'copy-said';
		made.className = 'sr';
		made.setAttribute('role', 'status');
		document.body.append(made);
		setTimeout(() => {
			made.textContent = news;
		}, 100);
	};
	const say = (word: string) => {
		heard(
			word === 'copied'
				? `Copied ${what}.`
				: word === 'selected'
					? `Could not copy it: ${what} is selected, press Command or Control C.`
					: 'Could not copy it.'
		);
		button.textContent = word;
		clearTimeout(copyTimers.get(button));
		copyTimers.set(
			button,
			setTimeout(() => {
				button.textContent = label;
			}, 1500)
		);
	};
	const select = () => {
		const code = button.parentElement?.querySelector('code');
		const range = document.createRange();
		if (code) range.selectNodeContents(code);
		const selection = getSelection();
		selection?.removeAllRanges();
		if (code) selection?.addRange(range);
		// no text beside the button to select (a line of a list): where it points to one, go there, so a refused copy is never a dead end
		const elsewhere = button.dataset.copyElse;
		if (!code && elsewhere !== undefined) {
			heard(`Could not copy it: opening the page that shows ${what} to select.`);
			location.assign(elsewhere);
			return;
		}
		say(code ? 'selected' : 'not copied');
	};
	try {
		navigator.clipboard.writeText(text).then(() => {
			say('copied');
		}, select);
	} catch {
		select();
	}
});
// the Case file button fetches the Markdown the page serves and puts it on the clipboard; the write begins inside the click, with the text still to come, as Safari asks
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
document.addEventListener('click', (e) => {
	const button = e.target instanceof Element ? e.target.closest('button[data-case-file]') : null;
	if (!(button instanceof HTMLButtonElement)) return;
	const url = button.dataset.caseFile;
	if (url === undefined || button.getAttribute('aria-busy') === 'true') return;
	const say = button.nextElementSibling;
	button.dataset.label ??= button.textContent;
	const label = button.dataset.label;
	clearTimeout(copiedTimer);
	// the result shows on the button; the line beside it is for a screen reader, and shows only when a read failed and no dialog explains it
	let timer: ReturnType<typeof setTimeout> | undefined;
	const told = (text: string, shown = false) => {
		if (!(say instanceof HTMLElement)) return;
		clearTimeout(timer);
		say.classList.toggle('sr', !shown);
		say.classList.toggle('fail', shown);
		say.textContent = text;
		if (!shown)
			timer = setTimeout(() => {
				say.textContent = '';
			}, 3000);
	};
	told('');
	const idle = () => {
		button.removeAttribute('aria-busy');
		button.textContent = label;
	};
	// the copy did not land: the text, selected in a dialog, for Cmd/Ctrl+C, and the link to the file
	const offer = (text: string) => {
		const dialog = document.createElement('dialog');
		dialog.className = 'case-file-copy';
		dialog.setAttribute('aria-labelledby', 'case-file-copy-title');
		dialog.setAttribute('aria-describedby', 'case-file-copy-note');
		const title = document.createElement('h2');
		title.id = 'case-file-copy-title';
		title.textContent = 'Copy the Case file';
		const note = document.createElement('p');
		note.id = 'case-file-copy-note';
		note.textContent =
			'Your browser blocked copying. The Case file is selected below: press Ctrl+C (Cmd+C on a Mac) to copy it.';
		const area = document.createElement('textarea');
		area.readOnly = true;
		area.value = text;
		area.setAttribute('aria-label', 'Case file');
		const link = document.createElement('a');
		link.href = url;
		link.textContent = 'Open case-file.md';
		link.target = '_blank';
		link.rel = 'noopener';
		const close = document.createElement('button');
		close.type = 'button';
		close.className = 'copy';
		close.textContent = 'Close';
		close.addEventListener('click', () => dialog.close());
		dialog.addEventListener('close', () => dialog.remove());
		// a press on the backdrop is a press on the dialog element itself
		dialog.addEventListener('click', (e) => {
			if (e.target === dialog) dialog.close();
		});
		const row = document.createElement('div');
		row.append(link, close);
		dialog.append(title, note, area, row);
		document.body.append(dialog);
		dialog.showModal();
		area.focus();
		area.select();
		// select() scrolls to the end of the text; start the reader at its head
		area.scrollTop = 0;
	};
	button.setAttribute('aria-busy', 'true');
	button.textContent = 'Copying…';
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
			button.textContent = 'Copied';
			copiedTimer = setTimeout(() => {
				button.textContent = label;
			}, 1500);
			told('Case file copied');
		},
		() => {
			if (failure !== undefined) {
				idle();
				told(failure, true);
				return;
			}
			// the write was refused (or the clipboard is missing): the fetch may still be settling, and the button stays busy until it has
			text.then(
				(value) => {
					idle();
					offer(value);
				},
				() => {
					idle();
					told(failure ?? 'Could not read the Case file', true);
				}
			);
		}
	);
});

// the Handbook's Contents popover closes once a link in it is followed, so a section of the open Article is not left under it
document.addEventListener('click', (e) => {
	const link = e.target instanceof Element ? e.target.closest('a') : null;
	const groups = link?.closest('.hb-groups');
	if (groups instanceof HTMLElement && groups.matches(':popover-open')) groups.hidePopover();
});
// and opens on the open Article, so a long list does not start a screen above it
document.getElementById('hb-groups')?.addEventListener('toggle', (e) => {
	if (!(e instanceof ToggleEvent) || e.newState !== 'open') return;
	const at = document.querySelector('#hb-groups [aria-current="page"]');
	if (at instanceof HTMLElement && e.currentTarget instanceof HTMLElement)
		e.currentTarget.scrollTop = at.offsetTop - e.currentTarget.clientHeight / 3;
});
