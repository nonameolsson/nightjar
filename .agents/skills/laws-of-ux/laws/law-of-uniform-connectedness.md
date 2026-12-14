# Law of Uniform Connectedness

Elements joined by a visual connection (a line, an arrow, a shared frame) are seen as more related than elements that are not.

## Apply

- Connect the steps of a sequence with a line (a stepper, a timeline).
- Join related controls into one connected unit (a segmented control, a button group).
- Draw connectors between related items in diagrams and flows; let the connection carry the relation, not just placement.
- Connect a tooltip or popover to its anchor with a pointer.

## Look for

- A sequence (steps, a timeline, a pipeline) shown as separate items with nothing connecting them, so order or dependency is unclear.
- Connected-looking elements that are not related (a decorative line that runs through unrelated items).
- A segmented control or button group whose segments are spaced apart, so it reads as separate buttons.
- Popovers with no visual link to what opened them.

## Severity

- **High**: a connection implies a relation that does not exist, or a dependency the person must know about is not shown.
- **Medium**: sequence or dependency is unclear without connection.
- **Low**: grouping that a connection would make clearer.

## Fix

- Add connectors for sequences and dependencies; remove decorative lines that cross groups.
- Join grouped controls into one connected shape.

## Not a violation

- Items whose relation is already clear from proximity or region, where a connector would add noise.

## Further reading

- [Law of Uniform Connectedness on Laws of UX](https://lawsofux.com/law-of-uniform-connectedness/): the law, its origin, and the research behind it.
