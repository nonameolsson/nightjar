import { runInNewContext } from 'node:vm';
// Idiomorph for a spec's stand-in page, whose elements are plain objects: it puts the markup in as the page did before it morphed, by setting innerHTML, so a spec holds the page's script to what follows the swap. A spec over a real DOM (happy-dom) runs the real Idiomorph.
export const Idiomorph = {
	morph: (into: { innerHTML: string }, html: string) => {
		into.innerHTML = html;
	}
};

// The DOM's classes for a stand-in page, whose elements are plain objects: one is an Element when it has `closest` or `setAttribute`, an HTMLElement when it has those or a dataset, a details element when it has `open` and a dialog when it has `showModal`, so the page's scripts' instanceof checks hold of the stand-ins a spec gives them.
const kind = (is: (value: object) => boolean) => ({
	[Symbol.hasInstance]: (value: unknown) => typeof value === 'object' && value !== null && is(value)
});
const isElement = (value: object) => 'closest' in value || 'setAttribute' in value;
export const STAND_IN_DOM = {
	Element: kind(isElement),
	HTMLElement: kind((value) => isElement(value) || 'dataset' in value),
	HTMLDetailsElement: kind((value) => 'open' in value),
	HTMLDialogElement: kind((value) => 'showModal' in value),
	HTMLLinkElement: kind((value) => 'href' in value || 'rel' in value),
	HTMLTemplateElement: kind((value) => 'content' in value)
};

// Runs a page's script over a stand-in page: the context the spec gives, with the DOM's classes beneath it, so a spec that names its own keeps it.
export const runInStandIn = (code: string, context: object): unknown =>
	runInNewContext(
		code,
		Object.defineProperties({ ...STAND_IN_DOM }, Object.getOwnPropertyDescriptors(context))
	);
