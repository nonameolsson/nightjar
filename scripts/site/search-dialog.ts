// The browser half of the docs site's search, written as the plain script the page runs, since scripts/ is checked without the DOM. `searchScript` joins it to the compiled matcher (src/handbook/search.ts, which `nightjar ui`'s Handbook shares) as site-dist/search.js; site-dist/terms.js (src/browser/term-popover.ts) is the site's other script. It shows each Search button, which the page ships hidden, so with JavaScript off there is none; opens one dialog from a button or from ⌘K (Ctrl+K off a Mac); and loads search.json on the first open. It is a template literal, so it uses no `${`, and writes each backslash twice.
import ts from 'typescript';
import { readFileSync } from 'node:fs';

const DIALOG = `
(function () {
	var base = document.currentScript ? document.currentScript.src : location.href;
	var entries = null;
	var failed = false;
	var dialog = null;
	var shut = null;
	var field = null;
	var list = null;
	var lead = null;
	var tail = null;
	var groups = 0;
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
		field.placeholder = 'Search for a command, key, Signal or question';
		field.setAttribute('aria-label', 'Search the docs');
		field.setAttribute('role', 'combobox');
		field.setAttribute('aria-expanded', 'false');
		field.setAttribute('aria-controls', 'search-results');
		field.autocomplete = 'off';
		// a phone has no Escape, and the field's own cross only clears it: shown on a narrow or a touch screen
		shut = document.createElement('button');
		shut.type = 'button';
		shut.className = 'search-close';
		shut.textContent = 'Close';
		shut.addEventListener('click', function () { dialog.close(); });
		var head = document.createElement('div');
		head.className = 'search-head';
		head.append(field, shut);
		list = document.createElement('ul');
		list.id = 'search-results';
		list.setAttribute('role', 'listbox');
		list.setAttribute('aria-label', 'Results');
		// what the dialog says of a search sits outside the list, which holds only results and their groups
		lead = document.createElement('p');
		lead.className = 'note';
		lead.hidden = true;
		tail = document.createElement('p');
		tail.className = 'note';
		tail.hidden = true;
		dialog.append(head, lead, list, tail);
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
				// a search field with text takes the first Escape to clear itself; the dialog closes on the next
				e.preventDefault();
				if (field.value !== '') { field.value = ''; render(); } else dialog.close();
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
		groups = 0;
		field.removeAttribute('aria-activedescendant');
		active = 0;
		lead.textContent = '';
		tail.textContent = '';
		tail.hidden = true;
		if (failed) {
			shown = [];
			say(['Search is not available.']);
			return;
		}
		if (entries === null) {
			shown = [];
			field.setAttribute('aria-expanded', 'false');
			say(typed.trim() === '' ? [] : ['Loading\u2026']);
			return;
		}
		var got = searchFor(entries, typed, 30);
		var searched = got.searched || typed;
		shown = got.hits.map(function (hit) { return hit.entry; });
		field.setAttribute('aria-expanded', shown.length > 0 ? 'true' : 'false');
		var says = [];
		if (got.total === 0) {
			if (typed.trim() !== '') says.push('Nothing matches \u201c' + typed.trim() + '\u201d.');
		} else if (got.searched) says.push('Searching for \u201c' + got.searched + '\u201d.');
		if (got.suggest) says.push(says.length > 0 ? ' Did you mean ' : 'Did you mean ', offer(got.suggest), '?');
		say(says);
		if (got.total === 0) {
			if (typed.trim() !== '') wayOn();
			return;
		}
		var split = got.whole < got.hits.length;
		var into = list;
		got.hits.forEach(function (hit, i) {
			if (split && i === 0 && got.whole > 0) into = group('Every word', false);
			if (split && i === got.whole)
				into = group(i > 0 ? 'Also related to your words:' : got.missing ? 'Nothing mentions \u201c' + got.missing.join(' ') + '\u201d. These hold the rest:' : 'No title or heading holds every word. Closest first:', true);
			var entry = hit.entry;
			var li = document.createElement('li');
			li.id = 'search-result-' + i;
			li.setAttribute('role', 'option');
			li.setAttribute('data-at', String(i));
			li.append(drawn(entry.text, hit.marks, entry.code || []));
			var said = entry.kind === 'heading' ? entry.article : entry.when ? entry.when.charAt(0).toUpperCase() + entry.when.slice(1) : '';
			if (said || hit.term) {
				var where = document.createElement('small');
				if (said) where.append(drawn(said, marksOf(said, searched), []));
				if (hit.term) {
					var code = hit.term.charAt(0) === '\u0060';
					var term = document.createElement(code ? 'code' : 'b');
					term.textContent = code ? hit.term.slice(1, -1) : hit.term;
					where.append(said ? ' \u00b7 mentions ' : 'Mentions ', term);
				}
				li.append(where);
			}
			into.append(li);
		});
		if (got.total > got.hits.length) {
			tail.textContent = 'Showing ' + got.hits.length + ' of ' + got.total + '. Add a word to narrow them.';
			tail.hidden = false;
		}
		mark();
	}

	// where to look when nothing matches
	function wayOn() {
		var link = function (path, words) {
			var a = document.createElement('a');
			a.href = new URL(path, base).href;
			a.textContent = words;
			return a;
		};
		tail.append('Try ', link('troubleshooting/', 'Troubleshooting'), ', ', link('factory-json/', 'every factory.json key'), ' or ', link('cli/', 'every command'), '.');
		tail.hidden = false;
	}

	// a group of results under a label: shown, or read alone
	function group(label, visible) {
		var li = document.createElement('li');
		li.setAttribute('role', 'group');
		if (visible) {
			var p = document.createElement('p');
			p.className = 'note';
			p.id = 'search-tier-' + (++groups);
			p.textContent = label;
			li.setAttribute('aria-labelledby', p.id);
			li.append(p);
		} else li.setAttribute('aria-label', label);
		var ul = document.createElement('ul');
		ul.setAttribute('role', 'none');
		li.append(ul);
		list.append(li);
		return ul;
	}

	// the words put right, a button that searches for them
	function offer(words) {
		var b = document.createElement('button');
		b.type = 'button';
		b.className = 'search-suggest';
		b.textContent = words;
		b.addEventListener('click', function () { field.value = words; render(); field.focus(); });
		return b;
	}

	function say(parts) {
		lead.textContent = '';
		parts.forEach(function (part) { lead.append(part); });
		lead.hidden = parts.length === 0;
	}

	// a run of text as the matcher cuts it: its code as code, the words typed marked
	function drawn(text, marks, code) {
		var span = document.createElement('span');
		var inCode = null;
		segmentsOf(text, marks, code).forEach(function (run) {
			var node = document.createTextNode(run.text);
			if (run.mark) { var m = document.createElement('mark'); m.append(node); node = m; }
			if (!run.code) { inCode = null; span.append(node); return; }
			if (inCode === null) { inCode = document.createElement('code'); span.append(inCode); }
			inCode.append(node);
		});
		return span;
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
