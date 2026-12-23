// The docs pages' own script, site-dist/docs/page.js, written as the plain script the page runs, since scripts/ is checked without the DOM. It adds only what a page can do without: the Copy buttons, which the page ships hidden, and their result said to a screen reader; a tab stop only on the code and tables that scroll, each table named by its heading; the eye beside "On this page", which keeps pace with the reader, and unfolds the section being read in a long list; the open page in view in the sidebar; and Escape, or a link to a heading, closing the Contents list, which keeps the page under it out of reach while it is open. With JavaScript off the page reads the same without them. It is a template literal, so it uses no `${` and no backslash.
export const pageScript = (): string => `(function () {
	var all = function (selector, within) { return Array.from((within || document).querySelectorAll(selector)); };

	// on the page before it speaks, or a screen reader does not hear it
	var said = document.createElement('p');
	said.className = 'said';
	said.setAttribute('role', 'status');
	document.body.append(said);

	all('.copy').forEach(function (button) {
		var code = button.parentElement.querySelector('code');
		button.hidden = false;
		button.addEventListener('click', function () {
			var say = function (word) {
				button.textContent = word;
				said.textContent = word;
				setTimeout(function () { button.textContent = 'Copy'; said.textContent = ''; }, 1800);
			};
			// refused, or no clipboard: select the code, so the reader can copy it
			var select = function () { getSelection().selectAllChildren(code); say('Selected'); };
			if (!navigator.clipboard) return select();
			navigator.clipboard.writeText(code.textContent).then(function () { say('Copied'); }, select);
		});
	});

	// the keyboard scrolls a box from its own tab stop, so only one with something to scroll keeps it
	var headings = all('h1, .article h2, .article h3');
	var headingOf = function (box) {
		var over = headings.filter(function (h) { return h.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING; }).pop();
		return over ? over.getAttribute('aria-label') || over.textContent : '';
	};
	var fit = function (box) {
		var scrolls = box.scrollWidth > box.clientWidth;
		if (scrolls) box.tabIndex = 0;
		else if (box !== document.activeElement) box.removeAttribute('tabindex');
		if (!box.matches('.scroll')) return;
		if (scrolls) {
			box.setAttribute('role', 'region');
			box.setAttribute('aria-label', 'Table: ' + headingOf(box));
		} else {
			box.removeAttribute('role');
			box.removeAttribute('aria-label');
		}
	};
	var boxes = all('.code pre, .scroll');
	// it also runs as it starts to watch, and as a folded box opens
	var watch = new ResizeObserver(function (seen) { seen.forEach(function (s) { fit(s.target); }); });
	boxes.forEach(function (box) { watch.observe(box); });
	document.fonts.ready.then(function () { boxes.forEach(fit); });

	var contents = document.querySelector('.contents');
	if (contents) {
		// the open list covers the page, so Tab must not go on under it
		var under = all('.skip, main, .board');
		var cover = function () {
			var covers = contents.open && contents.offsetParent !== null;
			under.forEach(function (part) { part.inert = covers; });
		};
		contents.addEventListener('toggle', cover);
		// a window made wide hides the list, still open
		addEventListener('resize', cover);
		addEventListener('keydown', function (e) {
			if (e.key !== 'Escape' || !contents.open) return;
			contents.open = false;
			contents.querySelector('summary').focus();
		});
		contents.addEventListener('click', function (e) {
			if (e.target.closest('a[href^="#"]')) contents.open = false;
		});
	}

	var side = document.querySelector('.sidebar');
	var here = side && side.querySelector('[aria-current]');
	if (here && here.offsetParent !== null) {
		var low = here.getBoundingClientRect().bottom - side.getBoundingClientRect().top;
		if (low > side.clientHeight - 60) side.scrollTop = low - side.clientHeight / 2;
	}

	var toc = document.querySelector('.toc');
	if (!toc) return;
	var eye = toc.querySelector('i');
	var links = all('a', toc);
	var marks = links.map(function (a) { return document.getElementById(decodeURIComponent(a.hash.slice(1))); });
	// a long list shows a section's own entries only while it is read
	var folds = toc.classList.contains('long');
	var section = -1;
	var parts = links.map(function (a) {
		if (!a.parentElement.matches('.sub')) section++;
		return section;
	});
	var at = -1;
	function pace(force) {
		var now = 0;
		marks.forEach(function (h, i) { if (h && h.getBoundingClientRect().top < 140) now = i; });
		if (innerHeight + scrollY > document.documentElement.scrollHeight - 120) now = marks.length - 1;
		if (now === at && !force) return;
		at = now;
		links.forEach(function (a, i) {
			a.toggleAttribute('data-now', i === now);
			if (folds) a.parentElement.toggleAttribute('data-open', parts[i] === parts[now]);
		});
		var link = links[now];
		if (link.offsetParent === null) return;
		eye.hidden = false;
		eye.style.transform = 'translateY(' + (link.offsetTop + 4) + 'px)';
		if (link.offsetTop < toc.scrollTop + 40 || link.offsetTop > toc.scrollTop + toc.clientHeight - 80)
			toc.scrollTop = link.offsetTop - toc.clientHeight / 2;
	}
	var ticking = false;
	addEventListener('scroll', function () {
		if (ticking) return;
		ticking = true;
		requestAnimationFrame(function () { ticking = false; pace(false); });
	}, { passive: true });
	addEventListener('resize', function () { pace(true); });
	pace(true);
})();
`;
