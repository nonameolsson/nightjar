// The docs pages' own script, site-dist/docs/page.js, written as the plain script the page runs, since scripts/ is checked without the DOM. It adds only what a page can do without: the Copy buttons, which the page ships hidden; the eye beside "On this page", which keeps pace with the reader; the open page in view in the sidebar; and Escape, or a link to a heading, closing the Contents list. With JavaScript off the page reads the same without them. It is a template literal, so it uses no `${` and no backslash.
export const pageScript = (): string => `(function () {
	var all = function (selector, within) { return Array.from((within || document).querySelectorAll(selector)); };

	all('.copy').forEach(function (button) {
		var code = button.parentElement.querySelector('code');
		button.hidden = false;
		button.addEventListener('click', function () {
			var say = function (word) {
				button.textContent = word;
				setTimeout(function () { button.textContent = 'Copy'; }, 1800);
			};
			// refused, or no clipboard: select the code, so the reader can copy it
			var select = function () { getSelection().selectAllChildren(code); say('Selected'); };
			if (!navigator.clipboard) return select();
			navigator.clipboard.writeText(code.textContent).then(function () { say('Copied'); }, select);
		});
	});

	var contents = document.querySelector('.contents');
	if (contents) {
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
	var at = -1;
	function pace(force) {
		var now = 0;
		marks.forEach(function (h, i) { if (h && h.getBoundingClientRect().top < 140) now = i; });
		if (innerHeight + scrollY > document.documentElement.scrollHeight - 120) now = marks.length - 1;
		if (now === at && !force) return;
		at = now;
		links.forEach(function (a, i) { a.toggleAttribute('data-now', i === now); });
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
