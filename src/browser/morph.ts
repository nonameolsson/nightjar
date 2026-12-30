// Idiomorph, which the page inlines in a script of its own (`MORPH_SCRIPT` in src/ui.ts); it is the first script on the page, as a live event can arrive while the ones after it still load.
declare const Idiomorph: {
	morph: (
		into: Element,
		html: string,
		config: {
			morphStyle: 'innerHTML';
			callbacks: { beforeNodeMorphed: (old: Node) => boolean };
		}
	) => unknown;
};

// Puts a live event's markup into `into` by changing only what changed, so every element the event leaves as it was stays the same element: the one with focus keeps it (a screen reader hears nothing new), a selection stays selected, and a scroll stays where it was. What a changed element lost, the page's script puts back after: the folds the person opened, focus by its key, and the scrolls it keeps. An element the person is typing in (`data-hold`) is left whole as it is, while the event still draws one like it.
function swapIn(into: Element, html: string): void {
	Idiomorph.morph(into, html, {
		morphStyle: 'innerHTML',
		callbacks: {
			beforeNodeMorphed: (old) => !(old instanceof Element && old.hasAttribute('data-hold'))
		}
	});
}
