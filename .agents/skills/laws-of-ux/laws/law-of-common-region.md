# Law of Common Region

Elements inside a shared, clearly bounded area are seen as a group. A border or a background ties things together.

## Apply

- Use a card, panel or shaded region to group things that belong together and need to be separated from what surrounds them.
- Make the region's boundary match the group exactly: everything inside belongs, everything outside does not.
- Use regions sparingly: a region inside a region inside a region is noise. Spacing alone often groups well enough (see Proximity).

## Look for

- A region that holds unrelated things, or a group split across two regions.
- Actions for an item placed outside its card.
- Nested boxes several levels deep (cards in panels in cards) where spacing would group as well.
- Regions with boundaries too faint to see in one theme (a border or background that disappears in dark mode, or with contrast under 3:1 when the boundary is needed to understand the grouping).
- A selected or focused item whose highlight region does not cover the whole item.

## Severity

- **High**: a region groups an action with the wrong item.
- **Medium**: a group is split across regions; a needed boundary is invisible in a theme.
- **Low**: needless nesting of regions.

## Fix

- Redraw regions around true groups; move actions inside their card.
- Flatten nested boxes; use spacing for inner groups.
- Raise boundary contrast where the boundary carries meaning.

## Not a violation

- A faint boundary that is decorative only, where spacing already groups the content.

## Further reading

- [Law of Common Region on Laws of UX](https://lawsofux.com/law-of-common-region/): the law, its origin, and the research behind it.
