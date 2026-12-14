// The browser half of a term's link (src/handbook/terms.ts), written as the plain script the page runs, since scripts/ is checked without the DOM: site-dist/terms.js, which a page loads only when it links a term. A term's link names its definition, a hidden `<p>` at the page's foot, as its description, so with JavaScript off the link goes to the dictionary and a screen reader still says what the word means. With it on, the definition shows beside the word: after a moment's pointing, at once on keyboard focus, and on the first tap of a touch screen, whose second tap follows the link. It stays while the pointer is over it, and Escape, a tap elsewhere, a scroll or leaving the word hides it (WCAG 1.4.13). It is a template literal, so it uses no `${`, and writes each backslash twice.
const POPOVER = `
(function () {
	var tip = null;
	var current = null;
	var showing = null;
	var hiding = null;
	var touched = false;

	function make() {
		tip = document.createElement('div');
		tip.className = 'term-tip';
		tip.setAttribute('role', 'tooltip');
		tip.hidden = true;
		document.body.append(tip);
		tip.addEventListener('pointerenter', function () { clearTimeout(hiding); });
		tip.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') hideSoon(); });
	}

	function term(node) {
		return node && node.closest ? node.closest('a.term') : null;
	}

	function show(link) {
		clearTimeout(showing);
		clearTimeout(hiding);
		var def = document.getElementById(link.getAttribute('aria-describedby') || '');
		if (!def) return;
		if (tip === null) make();
		tip.replaceChildren.apply(tip, Array.from(def.cloneNode(true).childNodes));
		tip.hidden = false;
		current = link;
		place(link);
	}

	function place(link) {
		var box = link.getBoundingClientRect();
		var gap = 6;
		var width = tip.offsetWidth;
		var height = tip.offsetHeight;
		var left = Math.min(Math.max(8, box.left), document.documentElement.clientWidth - width - 8);
		var below = box.bottom + gap + height <= innerHeight || box.top - gap - height < 0;
		var top = below ? box.bottom + gap : box.top - gap - height;
		tip.style.left = Math.max(8, left) + scrollX + 'px';
		tip.style.top = top + scrollY + 'px';
	}

	function hide() {
		clearTimeout(showing);
		clearTimeout(hiding);
		if (tip !== null) tip.hidden = true;
		current = null;
	}

	function hideSoon() {
		clearTimeout(showing);
		clearTimeout(hiding);
		hiding = setTimeout(hide, 200);
	}

	document.addEventListener('pointerover', function (e) {
		var link = term(e.target);
		if (!link || e.pointerType === 'touch') return;
		clearTimeout(hiding);
		if (link === current) return;
		clearTimeout(showing);
		showing = setTimeout(function () { show(link); }, 300);
	});
	document.addEventListener('pointerout', function (e) {
		var link = term(e.target);
		if (!link || e.pointerType === 'touch' || link.contains(e.relatedTarget)) return;
		hideSoon();
	});
	document.addEventListener('pointerdown', function (e) {
		touched = e.pointerType === 'touch';
		if (touched && current !== null && !term(e.target) && !(tip && tip.contains(e.target))) hide();
	});
	document.addEventListener('click', function (e) {
		var link = term(e.target);
		if (!link || !touched || link === current) return;
		// the first tap shows what the word means; the second goes to the dictionary
		e.preventDefault();
		show(link);
	});
	document.addEventListener('focusin', function (e) {
		var link = term(e.target);
		if (link && !touched) show(link);
	});
	document.addEventListener('focusout', function (e) {
		if (term(e.target) === current && !touched) hide();
	});
	document.addEventListener('keydown', function (e) {
		if (e.key === 'Escape' && current !== null) hide();
	});
	addEventListener('scroll', function () { if (touched && current !== null) hide(); }, { passive: true });
	addEventListener('resize', function () { if (current !== null) place(current); });
})();
`;

// site-dist/terms.js
export const termScript = (): string => POPOVER;
