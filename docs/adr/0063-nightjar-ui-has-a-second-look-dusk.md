# `nightjar ui` has a second look, Dusk, that a person may choose

The showcase page and the docs share a world of their own: a pink evening, an oxblood night, a blue factory, butter yellow windows and a nightjar on the roof (ADR 0061). `nightjar ui` stayed apart from it, in the quiet greys of `DESIGN.md`. A person who liked the site's look had no way to have it on the page they keep open.

So the page has two looks. **Quiet** is `DESIGN.md`'s own and the default. **Dusk** is the site's world on the same page. A switch at the sidebar's foot picks one, beside the switch for System, Light and Dark, and each browser keeps its choice as `nightjar-look`.

- **A look and a theme are two choices.** Dusk has a light set of colours, the evening, and a dark one, the night, so each look works with System, Light and Dark.
- **A look changes tokens, not the page.** Dusk is one file, `src/styles/dusk.css`: the same colour tokens with other values, two typefaces, heavier names, and what the sidebar's foot draws. The sizes, the spacing and every mark's shape are the same, so what a person learned in one look holds in the other. (Dusk 2, a third look, changes sizes and spacing too: ADR 0068. No look changes the page's structure, so the factory, a second structure, is not a look: ADR 0072.)
- **State keeps its hues.** Amber still says it is your move, red a fault, green done, blue building. The places in the sidebar give up their hues for one ink, as pink, butter and blue already carry the look. Butter yellow means the window that is lit: where you are, what waits on you, or the choice a switch holds.
- **The bird says whether Nightjar builds.** It is awake while a run builds and asleep while none does, in both schemes, so the look's one picture is true. It repeats the run header's words and never replaces them. The page carries it as one hidden mark in the sidebar's foot, the only markup Dusk adds.
- **Its files come from the page's own address.** Dusk needs two typefaces and the bird, 74 KB. `nightjar ui` serves them under `/look/`, and the content security policy lets the page load fonts and images from itself. A browser asks for them only while Dusk is on. The package copies them from `website/fonts/` and `scripts/site/bird.svg` as it is built, so each has one source.

## Considered Options

- **Dusk in place of Quiet.** Rejected: `DESIGN.md` is made for a tool that is open all day, and a person who likes it should not lose it to an upgrade.
- **Dusk as a fourth choice beside System, Light and Dark.** Rejected: it would have one scheme alone, or need two entries and still not follow the machine.
- **A key in the person's config.** Rejected: it is a taste, not a setting of the factory, and the theme is already kept by the browser.
- **The typefaces inlined in the stylesheet.** Rejected: every page would carry them for a person who never turns Dusk on.

## Consequences

- A new colour token needs a value in four sets: Quiet's light and dark, and Dusk's. A spec fails when Dusk lacks one, and holds Dusk to WCAG AA.
- A rule that writes a hue anywhere but through a token breaks Dusk as it breaks dark.
- A change to the site's colours or its bird is a change to consider in Dusk too.
