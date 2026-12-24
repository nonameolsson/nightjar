// A tab stop on a box of code or a table that scrolls sideways, and only while it does, so the keyboard can reach what is cut off in a browser that gives such a box none of its own. A Survey table is a region named by what it holds (`data-scrolls`). The page's script calls `fitScrollers` again after each live swap, which draws boxes anew.
const SCROLL_BOXES = '.prose pre, .prose table, .wf-paste pre, .swide';
function fitScroller(box: HTMLElement): void {
	const scrolls = box.scrollWidth > box.clientWidth;
	const named = box.dataset.scrolls;
	if (scrolls) {
		box.tabIndex = 0;
		if (named !== undefined) {
			box.setAttribute('role', 'region');
			box.setAttribute('aria-label', named);
		}
		// one with focus keeps its tab stop until focus leaves it
	} else if (box !== document.activeElement) {
		box.removeAttribute('tabindex');
		if (named !== undefined) {
			box.removeAttribute('role');
			box.removeAttribute('aria-label');
		}
	}
}
// a box is seen again as its size changes, which a view that opens and a window that narrows both do
const scrollerSizes = new ResizeObserver((seen) => {
	for (const { target } of seen) if (target instanceof HTMLElement) fitScroller(target);
});
function fitScrollers(): void {
	for (const box of document.querySelectorAll<HTMLElement>(SCROLL_BOXES)) {
		scrollerSizes.observe(box);
		fitScroller(box);
	}
}
fitScrollers();
