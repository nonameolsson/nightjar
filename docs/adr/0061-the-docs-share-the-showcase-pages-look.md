# The docs share the showcase page's look

The docs site took its colors and type from `nightjar ui`: one gray and white page style for both. When the showcase page took the site's root (ADR 0060), a reader who followed its link to the docs landed on what looked like another project.

So the docs are drawn in the showcase page's world: its pink evening, oxblood night, butter yellow morning and blue factory, its two typefaces, and the nightjar on the roof. `scripts/site/style.css` is their one stylesheet, and `DESIGN.md` stays the design of `nightjar ui` alone.

- **The look carries meaning.** Each group of the index belongs to a part of the night, which colors its pages' heads (`skyOf` in `scripts/site/drawings.ts`): you write in the evening, Nightjar builds at night, you look in the morning, and the reference is the factory itself.
- **The text stays quiet.** The color is at the head of a page and on the start page. The Article under it is dark text on a plain background, in light and dark.
- **The Articles do not change.** They stay plain Markdown (ADR 0041). The start page is drawn from the index, `docs/articles/README.md`. A group it has no special place for is drawn as the ordinary ones are, so adding or renaming one needs no change here.
- **It works with JavaScript off.** Every page is whole as served. The scripts add search, a term's definition, the Copy buttons and the mark beside "On this page".

## Considered Options

- **Keep `nightjar ui`'s tokens and restyle the showcase page to match.** Rejected: the showcase page has to win over someone who has never met Nightjar, and `DESIGN.md` is made for a tool that is open all day.
- **The stylesheet inlined in each page, as before.** Rejected: it is larger now, and one linked file is loaded once for all pages.

## Consequences

- The Handbook in `nightjar ui` shows the same Articles in `DESIGN.md`'s look, so one Article has two looks.
- The bird is drawn twice, in `website/index.html`, where it is animated, and in `scripts/site/bird.svg`. Change both.
