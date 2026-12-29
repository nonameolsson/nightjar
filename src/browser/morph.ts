// Idiomorph, which the page inlines in a script of its own (`MORPH_SCRIPT` in src/ui.ts); it is the first script on the page, as a live event can arrive while the ones after it still load.
declare const Idiomorph: {
	morph: (
		into: Element,
		html: string,
		config: {
			morphStyle: 'innerHTML';
			callbacks?: { beforeNodeMorphed: (now: Node) => boolean };
		}
	) => unknown;
};

// Puts a live event's markup into `into` by changing only what changed, so every element the event leaves as it was stays the same element: the one with focus keeps it (a screen reader hears nothing new), a selection stays selected, and a scroll stays where it was. What a changed element lost, the page's script puts back after: the folds the person opened, focus by its key, and the scrolls it keeps.
// `keep` is an element the markup has a place for and leaves empty, as its content comes another way: it stays whole, and nothing in it is looked at.
function swapIn(into: Element, html: string, keep?: Element): void {
	Idiomorph.morph(into, html, {
		morphStyle: 'innerHTML',
		...(keep === undefined ? {} : { callbacks: { beforeNodeMorphed: (now) => now !== keep } })
	});
}
