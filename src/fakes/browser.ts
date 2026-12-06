// Idiomorph for a spec's stand-in page, whose elements are plain objects: it puts the markup in as the page did before it morphed, by setting innerHTML, so a spec holds the page's script to what follows the swap. A spec over a real DOM (happy-dom) runs the real Idiomorph.
export const Idiomorph = {
	morph: (into: { innerHTML: string }, html: string) => {
		into.innerHTML = html;
	}
};
