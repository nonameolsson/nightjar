// The browser half of the docs site's search, written as the plain script the page runs, since scripts/ is checked without the DOM. `searchScript` joins it to the compiled matcher (src/handbook/search.ts, which `nightjar ui`'s Handbook shares) as site-dist/search.js, the site's only script. It shows each Search button, which the page ships hidden, so with JavaScript off there is none; opens one dialog from a button or from ⌘K (Ctrl+K off a Mac); and loads search.json on the first open. It is a template literal, so it uses no `${`, and writes each backslash twice.
import ts from 'typescript';
import { readFileSync } from 'node:fs';

const DIALOG = `
(function () {
	var base = document.currentScript ? document.currentScript.src : location.href;
	var entries = null;
	var failed = false;
	var dialog = null;
	var field = null;
	var list = null;
	var shown = [];
	var active = 0;
	var returnTo = null;

	function load() {
		if (entries !== null || failed) return Promise.resolve();
		return fetch(new URL('search.json', base))
			.then(function (r) { if (!r.ok) throw new Error('search.json'); return r.json(); })
			.then(function (data) { entries = data; })
			.catch(function () { failed = true; });
	}

	function build() {
		dialog = document.createElement('dialog');
		dialog.className = 'search-dialog';
		dialog.setAttribute('aria-label', 'Search the docs');
		field = document.createElement('input');
		field.type = 'search';
		field.placeholder = 'Search titles, headings and key terms';
		field.setAttribute('aria-label', 'Search titles, headings and key terms');
		field.setAttribute('role', 'combobox');
		field.setAttribute('aria-expanded', 'true');
		field.setAttribute('aria-controls', 'search-results');
		field.autocomplete = 'off';
		list = document.createElement('ul');
		list.id = 'search-results';
		list.setAttribute('role', 'listbox');
		list.setAttribute('aria-label', 'Results');
		dialog.append(field, list);
		document.body.append(dialog);
		field.addEventListener('input', render);
		field.addEventListener('keydown', function (e) {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				if (shown.length === 0) return;
				active = (active + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length;
				mark();
			} else if (e.key === 'Enter') {
				e.preventDefault();
				if (shown[active]) go(shown[active]);
			} else if (e.key === 'Escape') {
				// a search field with text takes the first Escape to clear itself, which leaves the dialog open
				e.preventDefault();
				dialog.close();
			}
		});
		list.addEventListener('click', function (e) {
			var li = e.target instanceof Element ? e.target.closest('li[data-at]') : null;
			if (li && shown[Number(li.getAttribute('data-at'))]) go(shown[Number(li.getAttribute('data-at'))]);
		});
		dialog.addEventListener('close', function () {
			if (returnTo && returnTo.isConnected) returnTo.focus();
			returnTo = null;
		});
		dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });
	}

	function go(entry) {
		location.href = new URL(entry.url, base).href;
	}

	function mark() {
		Array.prototype.forEach.call(list.querySelectorAll('li[data-at]'), function (li) {
			var on = Number(li.getAttribute('data-at')) === active;
			li.setAttribute('aria-selected', on ? 'true' : 'false');
			if (on) {
				field.setAttribute('aria-activedescendant', li.id);
				li.scrollIntoView({ block: 'nearest' });
			}
		});
	}

	function render() {
		var typed = field.value;
		list.textContent = '';
		field.removeAttribute('aria-activedescendant');
		active = 0;
		if (failed) {
			shown = [];
			addNote('Search is not available.');
			return;
		}
		var got = entries === null ? { hits: [], total: 0, loose: false } : searchFor(entries, typed, 30);
		shown = got.hits.map(function (hit) { return hit.entry; });
		if (got.total === 0) {
			if (typed.trim() !== '') addNote('Nothing matches \\u201c' + typed.trim() + '\\u201d');
			return;
		}
		if (got.loose) addNote('Nothing holds every word. These hold some of them.');
		got.hits.forEach(function (hit, i) {
			var entry = hit.entry;
			var li = document.createElement('li');
			li.id = 'search-result-' + i;
			li.setAttribute('role', 'option');
			li.setAttribute('data-at', String(i));
			var text = document.createElement('span');
			var at = 0;
			hit.marks.forEach(function (m) {
				text.append(entry.text.slice(at, m[0]));
				var mk = document.createElement('mark');
				mk.textContent = entry.text.slice(m[0], m[1]);
				text.append(mk);
				at = m[1];
			});
			text.append(entry.text.slice(at));
			li.append(text);
			var said = entry.kind === 'heading' ? entry.article : entry.when;
			if (hit.term) said = (said ? said + ' \\u00b7 ' : '') + 'mentions ' + hit.term;
			if (said) {
				var where = document.createElement('small');
				where.textContent = said;
				li.append(where);
			}
			list.append(li);
		});
		if (got.total > got.hits.length) addNote('Showing ' + got.hits.length + ' of ' + got.total + '. Add a word to narrow them.');
		mark();
	}

	function addNote(text) {
		var li = document.createElement('li');
		li.className = 'note';
		li.textContent = text;
		list.append(li);
	}

	function open() {
		if (dialog === null) build();
		if (dialog.open) return;
		returnTo = document.activeElement;
		field.value = '';
		render();
		dialog.showModal();
		field.focus();
		load().then(render);
	}

	var mac = /Mac|iPhone|iPad/.test(navigator.platform);
	document.addEventListener('keydown', function (e) {
		if ((mac ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
			e.preventDefault();
			open();
		}
	});
	Array.prototype.forEach.call(document.querySelectorAll('.search-open'), function (button) {
		button.hidden = false;
		button.addEventListener('click', open);
		var key = button.querySelector('kbd');
		if (key) key.textContent = mac ? '\\u2318K' : 'Ctrl K';
	});
})();
`;

// The matcher's source, compiled to a script with its `export`s dropped: it has no import, so it runs as it is.
function matcher(): string {
	const source = readFileSync(new URL('../../src/handbook/search.ts', import.meta.url), 'utf8');
	const { outputText } = ts.transpileModule(source, {
		compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
	});
	return outputText.replace(/^export /gm, '');
}

// site-dist/search.js: the matcher and the dialog in one scope.
export const searchScript = (): string => `${matcher()}\n${DIALOG}`;
