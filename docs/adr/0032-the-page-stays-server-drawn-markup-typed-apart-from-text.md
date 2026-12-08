# The page stays server-drawn, its markup typed apart from text

`nightjar ui` draws every page on the server as one string of HTML and swaps a live page's content in from an event stream. Its scripts are small and run beside that markup. The page shows text that Nightjar did not write: Tracker titles and bodies, branch names, a Session's words. So the page's one real risk is a value that reaches the markup unescaped. Its one rough edge was that a swap replaced the content and lost the element with focus.

The page keeps this shape. Three things hold it:

- **Markup has a type.** `src/html.ts` brands markup as `Html`. `html`, the tagged template every page is written with, takes only `Html`, a number, or a string the program wrote itself (a literal type). A `string` from anywhere else is a type error until it goes through `escape`. A page's own script is a `Script`, which only `src/browser-script.ts` makes, and `scriptElement` inlines it; rendered Markdown is built with `html` too, so no string is ever named as markup. `escape` takes no `Html`, so markup is never escaped twice. At run time an `Html` is the string it holds, so specs, the event stream and the Feature detail panel still deal in strings. Typing the page this way found two values escaped twice, so a person saw their tags.
- **The browser's scripts are TypeScript.** Each lives in `src/browser/` as a classic script, checked with the scripts its page runs beside it, and inlined from `dist/browser/` (or from the source, run from a checkout). The page keeps a strict Content-Security-Policy with inline scripts and no bundle to serve.
- **A swap changes only what changed.** `swapIn` morphs the new content into the old with idiomorph. The element with focus, a selection and the scroll stay as they were. The scripts' own restore of folds and filters stays, since a morph without keys can still replace a node.

## Considered Options

- **A component framework (React, Svelte, Solid).** Rejected. It adds a build for the browser, a bundle to serve and a second way to draw what the server already draws. Its gains are re-rendering in the browser and escaping by default. The page needs neither: it is drawn whole on the server, and the `Html` type gives the second.
- **Escape every value at run time, unless it is marked as markup.** Rejected. It changes what every drawing function returns from a string to an object, through hundreds of specs that read the page as a string. It still needs a mark for markup, which is the same discipline with the check moved from the compiler to run time.
- **A UI library of components.** Rejected. The page has one stylesheet held to `DESIGN.md`, and a library's look and markup would fight it.
- **Keep the scripts as strings in the `.ts` modules.** Rejected. Nothing checked them: a misspelled name, or two pages' scripts both declaring one, failed only in the browser.
