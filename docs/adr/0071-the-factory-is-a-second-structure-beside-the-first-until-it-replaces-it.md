# The factory is a second structure beside the first, until it replaces it

`nightjar ui` spreads what waits on a person over many places. Today, the Board, the Table and the Overview list the same Features in four shapes, answering one leads to another page, and on Measures or the Survey only a count says that something waits. A clickable prototype compared four directions, and one was picked: every Feature a window on one wall, and under it one list and the open Feature. Changing the page a person works in every day to that structure in one step would leave them no way back if it does not hold up in real use.

So the page gets a second structure, **the factory**, at `/factory`, beside the first. It is built in four stages: the wall and answers in place, the Logbook in the Feature, the pages about the work, then the rest and the switch.

- **It replaces the first structure, or it goes.** The factory is not an eighth view, and not a page to keep beside the others. While both stand, today's page is the default, and it changes in one place: a line at the sidebar's foot that opens the factory.
- **It is not a look.** This amends ADR 0063 on one point: a look never changes the page's structure. Quiet, Dusk and Dusk 2 dress the first structure. The factory wears Dusk 2 (ADR 0068) whichever look the person chose, and follows their theme. A look is a taste, which each browser keeps for good; a structure is Nightjar's to choose, and there is one in the end.
- **It works out nothing twice.** The wall is worked out by one pure module, `src/ui-wall.ts`, which takes each Standing from the one rule and each Cause from the one fold (ADR 0024, ADR 0030). The rule for what is in Your move moved there from the page, and Today reads it too, so the two structures cannot count differently.
- **It is made to come out in one piece.** The page, its browser script and its styles are modules of their own, and only `src/ui.ts` names the page. Taking the factory away is taking away those files, a line in the sidebar and its routes.

**What ends the time with both.** Stage 4 does, once the factory has been used for real work for a while. If it holds up, it becomes the page `nightjar ui` opens, and Today, the Board, the Table, the Overview, the Fleet, the drawer and the sidebar go. If it does not, the factory goes. Neither is kept as a setting.

## Considered Options

- **Change today's page step by step.** Rejected: the wall, the list and the open Feature only answer the problem together, and a page half changed is worse than either.
- **A fourth look.** Rejected: a look would then decide where a person answers, and every page, spec and Article would have to hold for two structures for good.
- **An eighth view in the sidebar.** Rejected: it adds one more list of the same Features to the views it is meant to replace.
- **A flag that swaps the page.** Rejected: a person could not go back in the middle of their work, and would have to restart the page to compare.

## Consequences

- Until stage 4, a change to what a Feature says is looked at in both structures. Shared words live in modules both import (`src/ui-wall.ts`, `src/ui-reads.ts`), never in one page for the other to reach up to.
- The factory needs no value in Quiet or Dusk, but every colour it uses is a token with a value in Dusk 2's light and dark, held to WCAG AA by a spec.
- Stage 4 decides what a person on the Quiet look gets.
