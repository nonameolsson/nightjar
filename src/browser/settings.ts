// The Settings page's two forms (docs/adr/0067): Your settings (`yourSettings` in src/ui-settings.ts) and Repo settings (`repoForm` in src/ui-repo-settings.ts). Nothing is saved while the person types: each form lists what its Save would change, old and new, and one press of Save posts the changed keys. What the schema refuses is said beside its field.
// Your settings post with the mark of the file the page was drawn from, so a file changed since is left as it is. The answer brings the rows drawn again and the values that undo the save, which Undo posts the same way.
// Repo settings post each value beside the one the page showed, and the answer brings the part drawn again: the link to the pull request, and the form over its branch, which the next save goes into. What was typed while the save ran stays.
// Below the forms are the buttons of the third tab, Notifications, and then the tabs themselves.
type SettingValue = string | number | boolean | null | readonly string[];
type SettingField = HTMLInputElement | HTMLTextAreaElement;
// a change's words, with a command apart to be set as code
type SettingPiece = string | { readonly code: string };
interface SettingChange {
	readonly key: string;
	readonly label: string;
	// the change in words: `$60 → $80`
	readonly said: string;
	// the same words with each command apart
	readonly pieces: readonly SettingPiece[];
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

// A tab's mark that its form holds a change not saved, which stays in sight from the other tab
function setMark(form: HTMLElement, unsaved: boolean): void {
	const panel = form.closest('[role="tabpanel"]');
	const tab = document.getElementById(panel?.getAttribute('aria-labelledby') ?? '');
	const mark = tab?.querySelector<HTMLElement>('[data-set-unsaved]');
	if (mark) mark.hidden = !unsaved;
}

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

const setIsPerson = (field: SettingField): boolean => field.form?.dataset.setForm === 'person';

// The value a save would give the field's key; null takes the key out of the file. A number that does not read as one goes as it was typed, for the schema to refuse. A list is one item on each line; one of Your settings left empty goes back to its default, as every field there does.
function setNow(field: SettingField): SettingValue {
	const was = setWas(field);
	if (field instanceof HTMLInputElement && field.dataset.kind === 'boolean') {
		if (field.checked === field.defaultChecked) return was;
		return String(field.checked) === field.dataset.base ? null : field.checked;
	}
	if (field.value === field.defaultValue) return was;
	if (field.dataset.kind === 'list') {
		const items = field.value
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line !== '');
		return items.length === 0 && setIsPerson(field) ? null : items;
	}
	const text = field.value.trim();
	if (text === '') return null;
	const n = Number(setPoint(text));
	return field.dataset.kind === 'number' && Number.isFinite(n) ? n : text;
}

const setWords = (pieces: readonly SettingPiece[]): string =>
	pieces.map((piece) => (typeof piece === 'string' ? piece : piece.code)).join('');

// What a list of commands gains and loses, as the whole of it twice would hide the one line that changed
function setListSaid(was: readonly string[], now: readonly string[]): SettingPiece[] {
	const each = (head: string, items: readonly string[]): SettingPiece[] =>
		items.flatMap((item, i) => [i === 0 ? head : ', ', { code: item }]);
	const added = each(
		'added ',
		now.filter((item) => !was.includes(item))
	);
	const gone = each(
		'removed ',
		was.filter((item) => !now.includes(item))
	);
	if (added.length > 0 || gone.length > 0)
		return [...added, ...(added.length > 0 && gone.length > 0 ? ['; '] : []), ...gone];
	const sorted = (list: readonly string[]) => JSON.stringify([...list].sort());
	return [
		sorted(was) === sorted(now)
			? 'the same commands, in another order'
			: 'a repeated command added or removed'
	];
}

function setChange(field: SettingField): SettingChange[] {
	const was = setWas(field);
	const value = setNow(field);
	if (setSame(value, was)) return [];
	const { label = '', unit = '', fallback = '' } = field.dataset;
	const change = { key: field.name, label, was, value };
	// a list of Your settings is short and in an order that counts, so it is said whole, old and new
	if (setIsList(value) && !setIsPerson(field)) {
		const before = setIsList(was) ? was : [];
		const pieces = setListSaid(before, value);
		const back = setWords(setListSaid(value, before));
		return [{ ...change, pieces, said: setWords(pieces), back }];
	}
	const words = (v: SettingValue, silent: string) => {
		if (v === null) return silent;
		return typeof v === 'object' ? v.join(', ') : settingText(v, unit);
	};
	const from = words(was, fallback);
	// a key the file must set has no default to fall back to
	const to = words(value, fallback === '' ? 'nothing' : `${fallback} (default)`);
	const by = setIsPerson(field) ? 'you' : 'the repo';
	const note = to === from ? ` (set by ${by})` : '';
	// a command is code; the words that stand for a default or for nothing are not
	const piece = (v: SettingValue, text: string): SettingPiece =>
		field.dataset.code !== undefined && typeof v === 'string' ? { code: text } : text;
	const pieces = [piece(was, from), ' → ', piece(value, to), note];
	return [{ ...change, pieces, said: setWords(pieces), back: `${to}${note} → ${from}` }];
}

// The keys of an object in the server's JSON answer, none where it is no object
const setEntries = (value: unknown): [string, unknown][] =>
	typeof value === 'object' && value !== null ? Object.entries(value) : [];

interface SettingForm {
	readonly form: HTMLFormElement;
	readonly fields: () => SettingField[];
	readonly fit: () => void;
	readonly tell: (text: string, ok: boolean) => void;
}

// A link to the pull request a refusal speaks of, after its words
function setPullLink(after: HTMLElement, url: string): void {
	const link = document.createElement('a');
	link.className = 'ext';
	link.href = url;
	link.target = '_blank';
	link.rel = 'noreferrer noopener';
	link.dataset.place = 'pull';
	const tab = document.createElement('span');
	tab.className = 'sr';
	tab.textContent = ' (opens in a new tab)';
	link.append('Open the pull request', tab);
	after.append(' ', link);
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
			...now.map(({ label, pieces }) => {
				const line = document.createElement('li');
				const name = document.createElement('b');
				name.textContent = label;
				const words = pieces.map((piece) => {
					if (typeof piece === 'string') return piece;
					const code = document.createElement('code');
					code.textContent = piece.code;
					return code;
				});
				line.append(name, ' ', ...words);
				return line;
			})
		);
		if (list) list.hidden = now.length === 0;
		setMark(form, now.length > 0);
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
		const discard = button('button[data-set-discard]');
		if (discard) {
			discard.hidden = now.length === 0;
			discard.setAttribute('aria-disabled', String(busy));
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
		const wasSent = (key: string, now: SettingValue) =>
			sent.has(key) && JSON.stringify(sent.get(key)) === JSON.stringify(now);
		const typed = new Map(
			fields()
				.filter((f) => {
					const now = setNow(f);
					return !setSame(now, setWas(f)) && !wasSent(f.name, now);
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
				const url = answer.get('url');
				const line = find('[data-set-said]');
				if (line && typeof url === 'string' && /^https?:\/\//i.test(url)) setPullLink(line, url);
				// the file moved under the page, and only a reload shows what it holds now; Repo settings' answer says whether one helps
				const reload = button('button[data-set-reload]');
				const helps = person ? res.status === 409 : answer.get('reload') === true;
				if (reload) reload.hidden = !helps;
				const words = find('.set-words');
				if (words) words.scrollTop = words.scrollHeight;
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
		// the fields stay live while the save runs: what differs from what was sent was typed since
		const sent = new Map(now.map(({ key, value }) => [key, value]));
		const typed = fields()
			.filter((f) => {
				const known = sent.has(f.name) ? (sent.get(f.name) ?? null) : setWas(f);
				return !setSame(setNow(f), known);
			})
			.map((f) => ({ name: f.name, text: f.value, on: setIsOn(f) }));
		const active = document.activeElement;
		const at = isSetField(active) && form.contains(active) ? active.id : '';
		whole.innerHTML = part;
		const note = document.querySelector('[data-tab="repo-settings"] [data-set-note]');
		if (note)
			note.textContent = whole.querySelector<HTMLElement>('[data-note]')?.dataset.note ?? '';
		// the form drawn again is over the pull request's branch, for the next save
		const next = whole.querySelector<HTMLFormElement>('form[data-set-form]');
		for (const { name, text, on } of typed) {
			const field = next?.querySelector(`[name="${name}"]`);
			if (!isSetField(field)) continue;
			field.value = text;
			if (field instanceof HTMLInputElement) field.checked = on;
		}
		const drawn = next ? setUp(next) : null;
		if (drawn) setForms.push(drawn);
		// the button the person pressed is gone, so the keyboard goes to what says it saved; one typing in a field stays there, and the bar says it
		const field = at === '' ? null : document.getElementById(at);
		if (field) {
			field.focus({ preventScroll: true });
			drawn?.tell('Saved. What you typed since is not saved yet.', true);
		} else whole.querySelector<HTMLElement>('[data-set-saved]')?.focus();
	};

	// A required key cleared is refused here, with nothing posted; true once one is
	const lacks = (now: readonly SettingChange[]): boolean => {
		const missing = fields().filter(
			(f) => f.dataset.needed !== undefined && now.some((c) => c.key === f.name && c.value === null)
		);
		if (missing.length === 0) return false;
		for (const field of missing) wrong(field, field.dataset.needed ?? '');
		missing[0]?.focus();
		const names = missing.map((f) => f.dataset.label ?? f.name).join(', ');
		const failed =
			form.dataset.pull === undefined ? 'No pull request was opened' : 'Nothing was saved';
		tell(`${failed}: give ${names} a value`, false);
		return true;
	};

	const save = async () => {
		if (busy) return;
		const now = changes();
		if (now.length === 0) {
			tell('Nothing to save: no setting has changed.', true);
			return;
		}
		if (!person) {
			if (!lacks(now)) await saveRepo(now);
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
		if (target?.closest('button[data-set-discard]') && !busy) {
			form.reset();
			for (const field of fields()) wrong(field, '');
			tell('', true);
			show();
			// Discard is gone with the changes, so the keyboard goes to the button beside it
			button('button[data-set-save]')?.focus();
		}
	});
	// Enter in a command's box saves, as in any one-line field
	form.addEventListener('keydown', (e) => {
		const box = e.target instanceof HTMLTextAreaElement ? e.target : null;
		if (box?.dataset.line === undefined || e.key !== 'Enter' || e.isComposing) return;
		e.preventDefault();
		void save();
	});
	for (const kind of ['input', 'change'])
		form.addEventListener(kind, (e) => {
			const field = isSetField(e.target) ? e.target : null;
			if (field?.dataset.was === undefined) return;
			// a command's box wraps but holds one line: a pasted line break becomes a space
			if (field.dataset.line !== undefined && /[\r\n]/.test(field.value))
				field.value = field.value.replace(/[\r\n]+/g, ' ');
			if (field.hasAttribute('aria-invalid')) wrong(field, '');
			// an edit makes the last press's words old; `change` also fires as the keyboard leaves a field, so it clears nothing
			if (e.type === 'input' && !busy) tell('', true);
			show();
		});
	show();
	return { form, fields, fit, tell };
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

// Notifications for the device in hand (`notificationsPart` in src/ui-notifications.ts, docs/adr/0074): whether it is on, the button that turns it on, and the test. The browser holds the address and Nightjar the list, so it is on where the list holds the id of the browser's address. Nothing asks for permission, or gives the browser the service worker, before the press.
const notifyId = async (address: string): Promise<string> => {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(address));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

// The browser's address for this page, null where it has none
async function notifyHeld(): Promise<PushSubscription | null> {
	const worker = await navigator.serviceWorker.getRegistration('/');
	return (await worker?.pushManager.getSubscription()) ?? null;
}

async function notifyPost(path: string, body: object): Promise<ReadonlyMap<string, unknown>> {
	const res = await fetch(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(body)
	}).catch(() => null);
	if (res === null)
		return new Map([['why', 'the page did not answer. Is `nightjar ui` still running?']]);
	const answer = new Map(setEntries(await res.json().catch(() => null)));
	if (!answer.has('ok')) answer.set('why', `the page answered ${String(res.status)}`);
	return answer;
}

function notifyUp(part: HTMLElement): void {
	const find = (selector: string) => part.querySelector<HTMLElement>(selector);
	const on = find('[data-notify-on]');
	const test = find('[data-notify-test]');
	const devices: unknown = JSON.parse(part.dataset.devices ?? '[]');
	const known = new Set<unknown>(Array.isArray(devices) ? devices : []);
	let key = part.dataset.key ?? '';
	// the id of this device where it is on
	let id: string | null = null;
	let busy = false;

	const tell = (text: string, ok: boolean) => {
		const said = find('[data-notify-said]');
		if (said === null) return;
		said.textContent = text;
		said.dataset.ok = String(ok);
	};
	const show = (state: string, can = true) => {
		const line = find('[data-notify-state]');
		if (line) line.textContent = state;
		if (on) on.hidden = !can || id !== null;
		if (test) test.hidden = !can || id === null;
	};
	const showNow = () => show(`Notifications are ${id === null ? 'off' : 'on'} for this device.`);

	// Asks the browser for an address for Nightjar's key, in place of one it has: that one may be for another key, or one its push service has dropped
	const newAddress = async (worker: ServiceWorkerRegistration) => {
		await (await worker.pushManager.getSubscription())?.unsubscribe();
		return worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
	};

	const turnOn = async () => {
		// asked first: Safari takes the question only while the press is fresh
		const allowed = await Notification.requestPermission();
		if (allowed !== 'granted') {
			tell(
				allowed === 'denied'
					? 'Not turned on: your browser refuses Notifications from this page. Allow them for it in the browser’s own settings, then press again.'
					: 'Not turned on: your browser was not told to allow it. Press again to be asked again.',
				false
			);
			return;
		}
		tell('Turning it on…', true);
		await navigator.serviceWorker.register(SERVICE_WORKER_PATH, { scope: '/' });
		const worker = await navigator.serviceWorker.ready;
		const old = await worker.pushManager.getSubscription();
		const was = old === null ? undefined : await notifyId(old.endpoint);
		let got = await newAddress(worker);
		const add = () => {
			const { p256dh, auth } = got.toJSON().keys ?? {};
			return notifyPost(DEVICES_PATH, { address: got.endpoint, p256dh, auth, key, was });
		};
		let answer = await add();
		// Nightjar was started again since the page was drawn, or another page added the first device: once more, for the key it goes by now
		const other = answer.get('key');
		if (typeof other === 'string') {
			key = other;
			got = await newAddress(worker);
			answer = await add();
		}
		const added = answer.get('id');
		if (typeof added !== 'string') {
			// an address Nightjar did not keep is of no use to anyone
			await got.unsubscribe();
			tell(`Not turned on: ${String(answer.get('why'))}`, false);
			return;
		}
		known.add(added);
		id = added;
		showNow();
		tell('Turned on. Send a test to see one arrive.', true);
		// the button the person pressed is gone, so the keyboard goes to the next one
		test?.focus();
	};

	const sendTest = async () => {
		tell('Sending a test…', true);
		const answer = await notifyPost(DEVICE_TEST_PATH, { id });
		if (answer.get('ok') === true) {
			tell('Sent. It arrives in a few seconds.', true);
			return;
		}
		if (answer.get('gone') === true) {
			known.delete(id);
			id = null;
			showNow();
			on?.focus();
		}
		tell(`The test was not sent: ${String(answer.get('why'))}`, false);
	};

	const press = (button: HTMLElement | null, act: () => Promise<void>, failed: string) => {
		button?.addEventListener('click', () => {
			if (busy) return;
			busy = true;
			for (const b of [on, test]) b?.setAttribute('aria-disabled', 'true');
			void act()
				.catch((fault: unknown) => {
					tell(`${failed}: ${fault instanceof Error ? fault.message : String(fault)}`, false);
				})
				.finally(() => {
					busy = false;
					for (const b of [on, test]) b?.removeAttribute('aria-disabled');
				});
		});
	};
	press(on, turnOn, 'Not turned on');
	press(test, sendTest, 'The test was not sent');

	if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
		show('This browser cannot turn Notifications on from this page.', false);
		return;
	}
	showNow();
	void notifyHeld()
		.then(async (held) => {
			if (held === null) return;
			const mine = await notifyId(held.endpoint);
			if (!known.has(mine) || busy) return;
			id = mine;
			showNow();
		})
		// a browser that will not say is off, and a press says why
		.catch(() => undefined);
}

for (const part of document.querySelectorAll<HTMLElement>('[data-notify]')) notifyUp(part);

// The page's tabs (`settingsTabs` in src/ui-settings-parts.ts), by the usual tab pattern: one Tab stop, the arrow keys, Home and End. The open tab is in the address, so a reload, a shared link or the Handbook's way back opens it again.
const setTabs = () => Array.from(document.querySelectorAll<HTMLElement>('.set-tabs [role="tab"]'));
const setPanel = (tab: Element) => document.getElementById(tab.getAttribute('aria-controls') ?? '');

function setOpen(open: HTMLElement): void {
	for (const tab of setTabs()) {
		const on = tab === open;
		tab.setAttribute('aria-selected', String(on));
		tab.tabIndex = on ? 0 : -1;
		const panel = setPanel(tab);
		if (panel) panel.hidden = !on;
	}
	// nothing could measure a Save bar's words while its tab was closed
	for (const { fit } of setForms) fit();
}

function setPick(tab: HTMLElement): void {
	setOpen(tab);
	history.replaceState(null, '', `#${tab.dataset.tab ?? ''}`);
	// with the tabs held to the top of a scrolled page, the other part starts at its own top
	const panel = setPanel(tab);
	const under = tab.getBoundingClientRect().bottom;
	if (panel && panel.getBoundingClientRect().top < under) panel.scrollIntoView({ block: 'start' });
}

// Opens the tab the address names, or the one that holds the setting it names (`/settings#set-dailyUsd`, as a Pause's banner gives), with the keyboard in its field, what it holds selected, so typing replaces it. An address that names nothing here leaves the tab as it is.
function setFollow(): void {
	const name = location.hash.slice(1);
	const named = document.getElementById(name);
	const tab = setTabs().find(
		(t) => t.dataset.tab === name || setPanel(t)?.contains(named) === true
	);
	if (!tab) return;
	setOpen(tab);
	if (!isSetField(named)) return;
	named.focus();
	if (named.type === 'text') named.select();
}

document.addEventListener('click', (e) => {
	const tab =
		e.target instanceof Element ? e.target.closest<HTMLElement>('.set-tabs [role="tab"]') : null;
	if (tab) setPick(tab);
});
document.addEventListener('keydown', (e) => {
	const tabs = setTabs();
	const at = tabs.findIndex((t) => t === e.target);
	// a key pressed with another is the browser's own, as Alt and the left arrow go back
	if (at < 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
	const to = new Map([
		['ArrowRight', (at + 1) % tabs.length],
		['ArrowLeft', at - 1],
		['Home', 0],
		['End', -1]
	]).get(e.key);
	const next = to === undefined ? undefined : tabs.at(to);
	if (!next) return;
	e.preventDefault();
	setPick(next);
	next.focus();
});
addEventListener('hashchange', setFollow);
setFollow();
