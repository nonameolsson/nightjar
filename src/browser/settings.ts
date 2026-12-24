// The Settings page's form over Your settings (`yourSettings` in src/ui-settings.ts, docs/adr/0067). Nothing is saved while the person types: the page lists what Save would change, old and new, and one press of Save posts the changed keys with the mark of the file the page was drawn from, so a file changed since is left as it is. The answer brings the rows drawn again and the values that undo the save, which Undo posts the same way. What the schema refuses is said beside its field.
type SettingValue = string | number | boolean | null;
interface SettingChange {
	readonly key: string;
	readonly label: string;
	readonly from: string;
	readonly to: string;
	readonly value: SettingValue;
}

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
	const n = Number(text);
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

function setTell(text: string, ok: boolean): void {
	const said = setFind('[data-set-said]');
	if (said === null) return;
	said.textContent = text;
	said.dataset.ok = String(ok);
}

// the list of what Save would change, and whether there is anything to press Save or Undo for
function setShow(): void {
	const changes = setChanges();
	const list = setFind('[data-set-changes]');
	list?.replaceChildren(
		...changes.map(({ label, from, to }) => {
			const line = document.createElement('li');
			line.textContent = `${label} ${from} → ${to}`;
			return line;
		})
	);
	if (list) list.hidden = changes.length === 0;
	const none = setFind('[data-set-none]');
	if (none) none.hidden = changes.length > 0;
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
			for (const field of wrong) setWrong(field, String(faults.get(field.name)));
			wrong[0]?.focus();
			const why = body.get('why');
			setTell(
				`${failed}: ${typeof why === 'string' ? why : `the page answered ${String(res.status)}`}`,
				false
			);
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
	const undo = e.target instanceof Element ? e.target.closest('button[data-set-undo]') : null;
	if (undo !== null) void setPutBack();
});
for (const kind of ['input', 'change'])
	document.addEventListener(kind, (e) => {
		const field = e.target instanceof HTMLInputElement ? e.target : null;
		if (field?.dataset.was === undefined) return;
		if (field.hasAttribute('aria-invalid')) setWrong(field, '');
		setShow();
	});
setShow();
// a link to one setting (`/settings#set-dailyUsd`, as a Pause's banner gives) opens the page with the keyboard in its field
setFields()
	.find((field) => `#${field.id}` === location.hash)
	?.focus();
