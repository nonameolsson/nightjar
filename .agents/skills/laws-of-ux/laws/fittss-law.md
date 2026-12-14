# Fitts's Law

The time to reach a target grows with its distance and shrinks with its size. Small, far-away targets are slow and error-prone to hit.

## Apply

- Give every interactive target a hit area of at least 24×24 CSS px (WCAG 2.2, 2.5.8). Aim for 44×44 px on touch and for primary actions.
- Grow the hit area with padding, not the icon: a 16 px icon in a 32 px button is fine.
- Put an action near where the eye and pointer already are: next to the thing it acts on, or at the end of the form it submits.
- Make the whole row or card clickable when it has one obvious destination, not only its title text.
- Use the screen edges and corners for frequent targets on desktop (they are infinitely deep for a mouse); keep primary actions in thumb reach on mobile.
- Keep destructive actions away from frequent ones, so a near miss does no harm.

## Look for

- Icon-only buttons, close (×) buttons, checkboxes, radio buttons and inline links whose hit area is under 24×24 px. In code: `width`/`height`/`padding` on the clickable element, an `svg` of 12–16 px with no padding, a click handler on a `span` or `svg` instead of a `button` or `a`.
- A label that does not toggle its checkbox or radio (no `<label for>` or wrapping `label`).
- Targets under 24 px with less than 24 px between their centres (WCAG 2.5.8's spacing exception does not hold).
- A primary action far from the content it completes: a Save at the top of a long form only, a confirm button on the opposite side of a dialog from the focus.
- Only the text inside a row or card is clickable while the row highlights on hover.
- Delete, Discard or Sign out placed next to a frequent action with no gap.
- Menus and dropdowns that close when the pointer crosses a gap on its way to a submenu.

## Severity

- **High**: a destructive action can be hit by a near miss of a frequent one; a needed target is too small to hit reliably on touch (under 24 px with no spacing).
- **Medium**: frequent targets under 24 px; the main action far from the content; a row that looks clickable but only its text is.
- **Low**: secondary targets between 24 and 44 px on touch; slightly long pointer travel.

## Fix

- Add padding or a `::before` hit area to reach 24 px, 44 px on touch.
- Use a real `button`/`a`, and wrap inputs in their `label`.
- Move the action next to its content, or repeat it at the end of a long form.
- Put space (at least 8 px, better a separate region) between destructive and frequent actions.

## Not a violation

- Small inline links inside a sentence of body text (WCAG exempts them).
- A target under 24 px whose centre is 24 px or more from every other target's (WCAG 2.5.8's spacing exception), such as a small id link alone in a 40 px table row. Measure the spacing before you report the size.
- Dense expert tables where rows are reached by keyboard and a larger hit area would cost the comparison the table exists for; note the trade-off instead.

## Further reading

- [Fitts's Law on Laws of UX](https://lawsofux.com/fittss-law/): the law, its origin, and the research behind it.
- [Understanding WCAG 2.2: Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
