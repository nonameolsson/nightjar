// The Settings page's two forms (docs/adr/0067): Your settings (`yourSettings` in src/ui-settings.ts) and Repo settings (`repoForm` in src/ui-repo-settings.ts). Nothing is saved while the person types: each form lists what its Save would change, old and new, and one press of Save posts the changed keys. What the schema refuses is said beside its field.
// Your settings post with the mark of the file the page was drawn from, so a file changed since is left as it is. The answer brings the rows drawn again and the values that undo the save, which Undo posts the same way.
// Repo settings post each value beside the one the page showed, and the answer brings the part drawn again: the link to the pull request, and the form over its branch, which the next save goes into.
type SettingValue = string | number | boolean | null | readonly string[];
type SettingField = HTMLInputElement | HTMLTextAreaElement;
interface SettingChange {
	readonly key: string;
	readonly label: string;
	// the change in words: `$60 → $80`
	readonly said: string;
	// the same the other way round, for an Undo
	readonly back: string;
	readonly was: SettingValue;
	readonly value: SettingValue;
}

// the most changes a phone's Save bar lists without folding them
const SET_SHOWN = 3;

const isSetField = (at: unknown): at is SettingField =>
	at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement;

const setIsOn = (field: SettingField): boolean =>
	field instanceof HTMLInputElement && field.checked;

const setIsList = (value: unknown): value is string[] =>
	Array.isArray(value) && value.every((item) => typeof item === 'string');

const setSame = (a: SettingValue, b: SettingValue): boolean =>
	JSON.stringify(a) === JSON.stringify(b);

function setWas(field: SettingField): SettingValue {
	const was: unknown = JSON.parse(field.dataset.was ?? 'null');
	return typeof was === 'string' ||
		typeof was === 'number' ||
		typeof was === 'boolean' ||
		setIsList(was)
		? was
		: null;
}

// A typed number with its decimal comma as a point, as many languages write it and some phones' keypads only offer it. `1,000` stays as it is, for the schema to refuse: it may as well say a thousand.
const setPoint = (text: string): string =>
	/^[1-9]\d{0,2},\d{3}$/.test(text) ? text : text.replace(/^(\d*),(\d+)$/, '$1.$2');

// The value a save would give the field's key; null takes the key out of the file. A number that does not read as one goes as it was typed, for the schema to refuse. A list is one item on each line.
function setNow(field: SettingField): SettingValue {
	const was = setWas(field);
	if (field instanceof HTMLInputElement && field.dataset.kind === 'boolean') {
		if (field.checked === field.defaultChecked) return was;
		return String(field.checked) === field.dataset.base ? null : field.checked;
	}
	if (field.value === field.defaultValue) return was;
	if (field.dataset.kind === 'list')
		return field.value
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line !== '');
	const text = field.value.trim();
	if (text === '') return null;
	const n = Number(setPoint(text));
	return field.dataset.kind === 'number' && Number.isFinite(n) ? n : text;
}

// What a list gains and loses, as the whole of it twice would hide the one line that changed
function setListSaid(was: readonly string[], now: readonly string[]): string {
	const added = now.filter((item) => !was.includes(item));
	const gone = was.filter((item) => !now.includes(item));
	const parts = [
		...(added.length === 0 ? [] : [`added ${added.join(', ')}`]),
		...(gone.length === 0 ? [] : [`removed ${gone.join(', ')}`])
	];
	return parts.length === 0 ? 'the same in another order or number' : parts.join('; ');
}

function setChange(field: SettingField): SettingChange[] {
	const was = setWas(field);
	const value = setNow(field);
	if (setSame(value, was)) return [];
	const { label = '', unit = '', fallback = '' } = field.dataset;
	const change = { key: field.name, label, was, value };
	if (setIsList(value)) {
		const before = setIsList(was) ? was : [];
		return [{ ...change, said: setListSaid(before, value), back: setListSaid(value, before) }];
	}
	const words = (v: SettingValue, silent: string) =>
		v === null || typeof v === 'object' ? silent : settingText(v, unit);
	const from = words(was, fallback);
	// a key the file must set has no default to fall back to
	const to = words(value, fallback === '' ? 'nothing' : `${fallback} (default)`);
	const by = field.form?.dataset.setForm === 'person' ? 'you' : 'the repo';
	const said = to === from ? `${to} (set by ${by})` : to;
	return [{ ...change, said: `${from} → ${said}`, back: `${said} → ${from}` }];
}

// The keys of an object in the server's JSON answer, none where it is no object
const setEntries = (value: unknown): [string, unknown][] =>
	typeof value === 'object' && value !== null ? Object.entries(value) : [];

interface SettingForm {
	readonly form: HTMLFormElement;
	readonly fields: () => SettingField[];
	readonly fit: () => void;
}

function setUp(form: HTMLFormElement): SettingForm {
	const person = form.dataset.setForm === 'person';
	let busy = false;
	// what puts back the last save, and its changes the other way round
	let undo: { values: object; lines: string[] } | null = null;

	const find = (selector: string) => form.querySelector<HTMLElement>(selector);
	const button = (selector: string) => form.querySelector<HTMLButtonElement>(selector);
	const fields = () =>
		Array.from(form.querySelectorAll('[data-set-rows] [data-was]')).filter(isSetField);
	const changes = () => fields().flatMap(setChange);

	// A tab stop on the Save bar's words while they are too tall for it and scroll, so the keyboard reaches their end
	const fit = () => {
		const words = find('.set-words');
		if (words === null) return;
		if (words.scrollHeight > words.clientHeight) {
			words.tabIndex = 0;
			words.setAttribute('role', 'group');
			words.setAttribute('aria-label', 'Changes and result');
		} else for (const name of ['tabindex', 'role', 'aria-label']) words.removeAttribute(name);
	};

	// "No unsaved changes." stands only while there is neither a change to list nor a word on the last press
	const idle = () => {
		const none = find('[data-set-none]');
		const list = find('[data-set-changes]');
		const said = find('[data-set-said]')?.textContent ?? '';
		if (none && list) none.hidden = !list.hidden || said !== '';
		fit();
	};

	// What the last press did, '' for nothing; it takes Reload away, which only a file changed since brings back
	const tell = (text: string, ok: boolean) => {
		const said = find('[data-set-said]');
		if (said === null) return;
		said.textContent = text;
		said.dataset.ok = String(ok);
		const reload = button('button[data-set-reload]');
		if (reload) reload.hidden = true;
		idle();
		// the newest words are the last, so a bar that scrolls shows them
		const words = find('.set-words');
		if (words && text !== '') words.scrollTop = words.scrollHeight;
	};

	// the list of what Save would change, and whether there is anything to press Save or Undo for
	const show = () => {
		const now = changes();
		const list = find('[data-set-changes]');
		list?.replaceChildren(
			...now.map(({ label, said }) => {
				const line = document.createElement('li');
				const name = document.createElement('b');
				name.textContent = label;
				line.append(name, ` ${said}`);
				return line;
			})
		);
		if (list) list.hidden = now.length === 0;
		// a long list folds behind its count where the window is narrow (src/styles/phone.css); a short one is always shown
		const more = button('button[data-set-more]');
		if (more) {
			more.hidden = now.length <= SET_SHOWN;
			more.textContent = `${String(now.length)} changes`;
			if (more.hidden) more.setAttribute('aria-expanded', 'false');
		}
		idle();
		const save = button('button[data-set-save]');
		if (save) {
			// drawn disabled for a browser that runs no script; from here it keeps the keyboard's focus, and says it is off instead
			save.disabled = false;
			save.setAttribute('aria-disabled', String(busy || now.length === 0));
		}
		const back = button('button[data-set-undo]');
		if (back) {
			back.hidden = undo === null;
			back.setAttribute('aria-disabled', String(busy));
		}
	};

	// the schema's words on one field, tied to it for a screen reader; '' takes them away
	const wrong = (field: SettingField, words: string) => {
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
	};

	// The rows as the file now holds them. What the person typed that was not part of what was `sent` stays, and so does the field they are in.
	const redraw = (rows: string, sent: ReadonlyMap<string, unknown>) => {
		const list = find('[data-set-rows]');
		if (list === null) return;
		const typed = new Map(
			fields()
				.filter((f) => {
					const now = setNow(f);
					return !setSame(now, setWas(f)) && !(sent.has(f.name) && sent.get(f.name) === now);
				})
				.map((f) => [f.name, { text: f.value, on: setIsOn(f) }])
		);
		const at = list.contains(document.activeElement) ? document.activeElement?.id : undefined;
		list.innerHTML = rows;
		for (const field of fields()) {
			const kept = typed.get(field.name);
			if (kept === undefined) continue;
			field.value = kept.text;
			if (field instanceof HTMLInputElement) field.checked = kept.on;
		}
		if (at !== undefined) document.getElementById(at)?.focus({ preventScroll: true });
	};

	// Posts the body and gives the answer once it says it is saved, else null. A refusal is said, and changes nothing on the page but the words beside each field it names.
	const post = async (
		body: object,
		going: string,
		failed: string
	): Promise<ReadonlyMap<string, unknown> | null> => {
		busy = true;
		show();
		tell(going, true);
		let saved: ReadonlyMap<string, unknown> | null = null;
		try {
			const res = await fetch(form.action, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			const answer = new Map(setEntries(await res.json().catch(() => null)));
			if (res.ok && answer.get('ok') === true) saved = answer;
			else {
				const faults = new Map(setEntries(answer.get('faults')));
				const refused = fields().filter((f) => faults.has(f.name));
				for (const field of refused) {
					const words = String(faults.get(field.name));
					wrong(field, person ? `Needs ${words}.` : words);
				}
				refused[0]?.focus();
				const why = answer.get('why');
				tell(
					`${failed}: ${typeof why === 'string' ? why : `the page answered ${String(res.status)}`}`,
					false
				);
				// the file moved under the page, and only a reload shows what it holds now
				const reload = button('button[data-set-reload]');
				if (reload) reload.hidden = res.status !== 409;
				fit();
			}
		} catch {
			tell(`${failed}: the page did not answer. Is \`nightjar ui\` still running?`, false);
		}
		busy = false;
		show();
		return saved;
	};

	const savePerson = async (
		values: object,
		done: string,
		failed: string,
		undoLines: string[] | null
	): Promise<boolean> => {
		const saved = await post({ held: form.dataset.held, changes: values }, 'Saving…', failed);
		if (saved === null) return false;
		const held = saved.get('held');
		const rows = saved.get('rows');
		if (typeof held === 'string') form.dataset.held = held;
		if (typeof rows === 'string') redraw(rows, new Map(setEntries(values)));
		undo =
			undoLines === null
				? null
				: { values: Object.fromEntries(setEntries(saved.get('undo'))), lines: undoLines };
		tell(done, true);
		show();
		return true;
	};

	const saveRepo = async (now: readonly SettingChange[]) => {
		const { pull } = form.dataset;
		const saved = await post(
			{ changes: Object.fromEntries(now.map(({ key, was, value }) => [key, { was, value }])) },
			pull === undefined ? 'Opening a draft pull request…' : `Saving to pull request #${pull}…`,
			pull === undefined ? 'No pull request was opened' : 'Nothing was saved'
		);
		const part = saved?.get('part');
		const whole = form.closest<HTMLElement>('[data-set-part]');
		if (typeof part !== 'string' || whole === null) return;
		whole.innerHTML = part;
		// the form drawn again is over the pull request's branch, for the next save
		const next = whole.querySelector<HTMLFormElement>('form[data-set-form]');
		if (next) setForms.push(setUp(next));
		// the button the person pressed is gone, so the keyboard goes to what it made
		whole.querySelector<HTMLElement>('[data-set-pull]')?.focus();
	};

	const save = async () => {
		if (busy) return;
		const now = changes();
		if (now.length === 0) {
			tell('Nothing to save: no setting has changed.', true);
			return;
		}
		if (!person) {
			await saveRepo(now);
			return;
		}
		await savePerson(
			Object.fromEntries(now.map(({ key, value }) => [key, value])),
			`Saved: ${now.map(({ label, said }) => `${label} ${said}`).join('; ')}.`,
			'Nothing was saved',
			now.map(({ label, back }) => `${label} ${back}`)
		);
	};

	const putBack = async () => {
		if (busy || undo === null) return;
		const back = await savePerson(
			undo.values,
			`Put back: ${undo.lines.join('; ')}.`,
			'Nothing was put back',
			null
		);
		// the button the person pressed is gone, so the keyboard goes to the one beside it
		if (back) button('button[data-set-save]')?.focus();
	};

	form.addEventListener('submit', (e) => {
		e.preventDefault();
		void save();
	});
	form.addEventListener('click', (e) => {
		const target = e.target instanceof Element ? e.target : null;
		const more = target?.closest('button[data-set-more]');
		if (more) {
			more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') !== 'true'));
			fit();
		}
		if (target?.closest('button[data-set-undo]')) void putBack();
		if (target?.closest('button[data-set-reload]')) location.reload();
	});
	for (const kind of ['input', 'change'])
		form.addEventListener(kind, (e) => {
			const field = isSetField(e.target) ? e.target : null;
			if (field?.dataset.was === undefined) return;
			if (field.hasAttribute('aria-invalid')) wrong(field, '');
			// an edit makes the last press's words old; `change` also fires as the keyboard leaves a field, so it clears nothing
			if (e.type === 'input' && !busy) tell('', true);
			show();
		});
	show();
	return { form, fields, fit };
}

const setForms = Array.from(document.querySelectorAll<HTMLFormElement>('form[data-set-form]')).map(
	setUp
);
// the browser asks before it drops a change that is not saved; a form whose save took it off the page has none
window.addEventListener('beforeunload', (e) => {
	const unsaved = setForms.some(
		({ form, fields }) => form.isConnected && fields().flatMap(setChange).length > 0
	);
	if (unsaved) e.preventDefault();
});
window.addEventListener('resize', () => {
	for (const { fit } of setForms) fit();
});
// a link to one setting (`/settings#set-dailyUsd`, as a Pause's banner gives) opens the page with the keyboard in its field, what it holds selected, so typing replaces it
const setLinked = setForms
	.flatMap(({ fields }) => fields())
	.find((field) => `#${field.id}` === location.hash);
setLinked?.focus();
if (setLinked?.type === 'text') setLinked.select();
