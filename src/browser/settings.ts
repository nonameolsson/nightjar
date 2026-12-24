// The Settings page's form over Your settings (`yourSettings` in src/ui-settings.ts, docs/adr/0067). Nothing is saved while the person types: the page lists what Save would change, old and new, and one press of Save posts the changed keys with the mark of the file the page was drawn from, so a file changed since is left as it is. The answer brings the rows drawn again and the values that undo the save, which Undo posts the same way. What the schema refuses is said beside its field.
type SettingValue = string | number | boolean | null;
interface SettingChange {
	readonly key: string;
	readonly label: string;
	readonly from: string;
	readonly to: string;
	readonly value: SettingValue;
}

// the most changes a phone's Save bar lists without folding them
const SET_SHOWN = 3;

let setBusy = false;
// what puts back the last save, and its changes the other way round
let setUndo: { values: object; lines: string[] } | null = null;

const setFields = () =>
	Array.from(document.querySelectorAll<HTMLInputElement>('[data-set-rows] input[data-was]'));

const setFind = (selector: string) => document.querySelector<HTMLElement>(selector);

function setWas(field: HTMLInputElement): SettingValue {
	const was: unknown = JSON.parse(field.dataset.was ?? 'null');
	return typeof was === 'string' || typeof was === 'number' || typeof was === 'boolean'
		? was
		: null;
}

// A typed number with its decimal comma as a point, as many languages write it and some phones' keypads only offer it. `1,000` stays as it is, for the schema to refuse: it may as well say a thousand.
const setPoint = (text: string): string =>
	/^[1-9]\d{0,2},\d{3}$/.test(text) ? text : text.replace(/^(\d*),(\d+)$/, '$1.$2');

// The value a save would give the field's key; null takes the key out of the file. A number that does not read as one goes as it was typed, for the schema to refuse.
function setNow(field: HTMLInputElement): SettingValue {
	const was = setWas(field);
	if (field.dataset.kind === 'boolean') {
		if (field.checked === field.defaultChecked) return was;
		return String(field.checked) === field.dataset.base ? null : field.checked;
	}
	if (field.value === field.defaultValue) return was;
	const text = field.value.trim();
	if (text === '') return null;
	const n = Number(setPoint(text));
	return field.dataset.kind === 'number' && Number.isFinite(n) ? n : text;
}

function setChanges(): SettingChange[] {
	return setFields().flatMap((field) => {
		const was = setWas(field);
		const value = setNow(field);
		if (value === was) return [];
		const { label = '', unit = '', fallback = '' } = field.dataset;
		const from = was === null ? fallback : settingText(was, unit);
		const said = value === null ? `${fallback} (default)` : settingText(value, unit);
		return [
			{ key: field.name, label, from, to: said === from ? `${said} (set by you)` : said, value }
		];
	});
}

// A tab stop on the Save bar's words while they are too tall for it and scroll, so the keyboard reaches their end
function setFit(): void {
	const words = setFind('.set-words');
	if (words === null) return;
	if (words.scrollHeight > words.clientHeight) {
		words.tabIndex = 0;
		words.setAttribute('role', 'group');
		words.setAttribute('aria-label', 'Changes and result');
	} else for (const name of ['tabindex', 'role', 'aria-label']) words.removeAttribute(name);
}

// "No unsaved changes." stands only while there is neither a change to list nor a word on the last press
function setIdle(): void {
	const none = setFind('[data-set-none]');
	const list = setFind('[data-set-changes]');
	const said = setFind('[data-set-said]')?.textContent ?? '';
	if (none && list) none.hidden = !list.hidden || said !== '';
	setFit();
}

// What the last press did, '' for nothing; it takes Reload away, which only a file changed since brings back
function setTell(text: string, ok: boolean): void {
	const said = setFind('[data-set-said]');
	if (said === null) return;
	said.textContent = text;
	said.dataset.ok = String(ok);
	const reload = setFind('button[data-set-reload]');
	if (reload) reload.hidden = true;
	setIdle();
	// the newest words are the last, so a bar that scrolls shows them
	const words = setFind('.set-words');
	if (words && text !== '') words.scrollTop = words.scrollHeight;
}

// the list of what Save would change, and whether there is anything to press Save or Undo for
function setShow(): void {
	const changes = setChanges();
	const list = setFind('[data-set-changes]');
	list?.replaceChildren(
		...changes.map(({ label, from, to }) => {
			const line = document.createElement('li');
			const name = document.createElement('b');
			name.textContent = label;
			line.append(name, ` ${from} → ${to}`);
			return line;
		})
	);
	if (list) list.hidden = changes.length === 0;
	// a long list folds behind its count where the window is narrow (src/styles/phone.css); a short one is always shown
	const more = setFind('button[data-set-more]');
	if (more) {
		more.hidden = changes.length <= SET_SHOWN;
		more.textContent = `${String(changes.length)} changes`;
		if (more.hidden) more.setAttribute('aria-expanded', 'false');
	}
	setIdle();
	const save = document.querySelector<HTMLButtonElement>('button[data-set-save]');
	if (save) {
		// drawn disabled for a browser that runs no script; from here it keeps the keyboard's focus, and says it is off instead
		save.disabled = false;
		save.setAttribute('aria-disabled', String(setBusy || changes.length === 0));
	}
	const undo = document.querySelector<HTMLButtonElement>('button[data-set-undo]');
	if (undo) {
		undo.hidden = setUndo === null;
		undo.setAttribute('aria-disabled', String(setBusy));
	}
}

// the schema's words on one field, tied to it for a screen reader; '' takes them away
function setWrong(field: HTMLInputElement, words: string): void {
	const line = document.getElementById(`${field.id}-wrong`);
	if (line === null) return;
	line.textContent = words;
	line.hidden = words === '';
	const by = (field.getAttribute('aria-describedby') ?? '')
		.split(' ')
		.filter((id) => id !== '' && id !== line.id);
	field.setAttribute('aria-describedby', (words === '' ? by : [line.id, ...by]).join(' '));
	if (words === '') field.removeAttribute('aria-invalid');
	else field.setAttribute('aria-invalid', 'true');
}

// The rows as the file now holds them. What the person typed that was not part of what was `sent` stays, and so does the field they are in.
function setRedraw(rows: string, sent: ReadonlyMap<string, unknown>): void {
	const list = setFind('[data-set-rows]');
	if (list === null) return;
	const typed = new Map(
		setFields()
			.filter((f) => {
				const now = setNow(f);
				return now !== setWas(f) && !(sent.has(f.name) && sent.get(f.name) === now);
			})
			.map((f) => [f.name, { text: f.value, on: f.checked }])
	);
	const at = list.contains(document.activeElement) ? document.activeElement?.id : undefined;
	list.innerHTML = rows;
	for (const field of setFields()) {
		const kept = typed.get(field.name);
		if (kept === undefined) continue;
		field.value = kept.text;
		field.checked = kept.on;
	}
	if (at !== undefined) document.getElementById(at)?.focus({ preventScroll: true });
}

// The keys of an object in the server's JSON answer, none where it is no object
const setEntries = (value: unknown): [string, unknown][] =>
	typeof value === 'object' && value !== null ? Object.entries(value) : [];

// Posts the values; true once they are in the file. A refusal is said, and changes nothing on the page but the words beside each field it names.
async function setPost(
	values: object,
	done: string,
	failed: string,
	undoLines: string[] | null
): Promise<boolean> {
	const form = document.querySelector<HTMLFormElement>('form[data-held]');
	if (form === null) return false;
	setBusy = true;
	setShow();
	setTell('Saving…', true);
	let saved = false;
	try {
		const res = await fetch(form.action, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ held: form.dataset.held, changes: values })
		});
		const body = new Map(setEntries(await res.json().catch(() => null)));
		const rows = body.get('rows');
		const held = body.get('held');
		if (res.ok && typeof rows === 'string' && typeof held === 'string') {
			saved = true;
			form.dataset.held = held;
			setRedraw(rows, new Map(setEntries(values)));
			setUndo =
				undoLines === null
					? null
					: { values: Object.fromEntries(setEntries(body.get('undo'))), lines: undoLines };
			setTell(done, true);
		} else {
			const faults = new Map(setEntries(body.get('faults')));
			const wrong = setFields().filter((f) => faults.has(f.name));
			for (const field of wrong) setWrong(field, `Needs ${String(faults.get(field.name))}.`);
			wrong[0]?.focus();
			const why = body.get('why');
			setTell(
				`${failed}: ${typeof why === 'string' ? why : `the page answered ${String(res.status)}`}`,
				false
			);
			// the file moved under the page, and only a reload shows what it holds now
			const reload = setFind('button[data-set-reload]');
			if (reload) reload.hidden = res.status !== 409;
			setFit();
		}
	} catch {
		setTell(`${failed}: the page did not answer. Is \`nightjar ui\` still running?`, false);
	}
	setBusy = false;
	setShow();
	return saved;
}

async function setSave(): Promise<void> {
	if (setBusy) return;
	const changes = setChanges();
	if (changes.length === 0) {
		setTell('Nothing to save: no setting has changed.', true);
		return;
	}
	await setPost(
		Object.fromEntries(changes.map(({ key, value }) => [key, value])),
		`Saved: ${changes.map(({ label, from, to }) => `${label} ${from} → ${to}`).join('; ')}.`,
		'Nothing was saved',
		changes.map(({ label, from, to }) => `${label} ${to} → ${from}`)
	);
}

async function setPutBack(): Promise<void> {
	const undo = setUndo;
	if (setBusy || undo === null) return;
	const back = await setPost(
		undo.values,
		`Put back: ${undo.lines.join('; ')}.`,
		'Nothing was put back',
		null
	);
	// the button the person pressed is gone, so the keyboard goes to the one beside it
	if (back) setFind('button[data-set-save]')?.focus();
}

document.addEventListener('submit', (e) => {
	const form = e.target instanceof HTMLFormElement ? e.target : null;
	if (form?.dataset.held === undefined) return;
	e.preventDefault();
	void setSave();
});
document.addEventListener('click', (e) => {
	const target = e.target instanceof Element ? e.target : null;
	const more = target?.closest('button[data-set-more]');
	if (more) {
		more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') !== 'true'));
		setFit();
	}
	if (target?.closest('button[data-set-undo]')) void setPutBack();
	if (target?.closest('button[data-set-reload]')) location.reload();
});
for (const kind of ['input', 'change'])
	document.addEventListener(kind, (e) => {
		const field = e.target instanceof HTMLInputElement ? e.target : null;
		if (field?.dataset.was === undefined) return;
		if (field.hasAttribute('aria-invalid')) setWrong(field, '');
		// an edit makes the last press's words old; `change` also fires as the keyboard leaves a field, so it clears nothing
		if (e.type === 'input' && !setBusy) setTell('', true);
		setShow();
	});
// the browser asks before it drops a change that is not saved
window.addEventListener('beforeunload', (e) => {
	if (setChanges().length > 0) e.preventDefault();
});
window.addEventListener('resize', setFit);
setShow();
// a link to one setting (`/settings#set-dailyUsd`, as a Pause's banner gives) opens the page with the keyboard in its field, what it holds selected, so typing replaces it
const setLinked = setFields().find((field) => `#${field.id}` === location.hash);
setLinked?.focus();
if (setLinked?.type === 'text') setLinked.select();
