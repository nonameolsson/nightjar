# Dusk 2 is a look that takes the site's sizes and shapes too

Dusk (ADR 0063) gives `nightjar ui` the site's colours and typefaces, and keeps Quiet's sizes and spacing. The page is then the site's in hue, but it still reads as a dense tool. A person asked for a look with the rest of the site on it: its type sizes, its spacing and its shapes.

So the look switch has a third choice, **Dusk 2**. It starts from Dusk and adds what the showcase page and the docs do beyond colour: a head that is the sky with the page's name set large, 15 to 17px text, wider gaps, tables ruled in Ink, pill tags and bold buttons.

- **It departs from ADR 0063 on one point.** That ADR says a look changes tokens and not the page, with one set of sizes. Dusk 2 changes sizes, spacing and the shape of a box. It still adds no markup, no words and no control, and keeps the order of everything on the page. Every mark keeps its shape and its hue, so state reads the same in all three looks.
- **It is laid over Dusk, not copied from it.** `src/styles/dusk.css` is written for both looks (`[data-look^="dusk"]`), and `src/styles/dusk2.css` holds only what differs. A fix to Dusk reaches Dusk 2.
- **The scales keep their names.** Each `--space` and `--text` step of ADR 0052 has a second value under Dusk 2. A rule written with the steps follows the look with no rule of its own.
- **Butter says what waits on you.** Where Quiet washes a box in amber, Dusk 2 lights it, half or whole. What stands on it takes hues chosen to read there.

## Considered Options

- **Change Dusk itself.** Rejected: a person who picked Dusk for its colours would lose the dense page to an upgrade.
- **A third switch, for density.** Rejected: larger Quiet and dense Dusk 2 would be more looks to hold to contrast and overflow, and nobody asked for them.
- **The site's own stylesheet, loaded on the page.** Rejected: it is written for the site's markup, and the page is served whole with no second sheet.

## Consequences

- Less fits on a screen in Dusk 2 than in the other two. Quiet stays the default.
- A change to the page is looked at in three looks, light and dark. A box measured in pixels for Quiet's text may cut Dusk 2's, so it takes a step or a `rem`.
- A rule added to `dusk.css` holds in Dusk 2 as well, unless `dusk2.css` says otherwise.
- Specs hold Dusk 2 to the same steps as Quiet, to equal scheme and held dark colours, and to WCAG AA on Paper, the sky and the lit field.
