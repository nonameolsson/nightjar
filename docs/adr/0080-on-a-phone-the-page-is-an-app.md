# On a phone the page is an app

On a phone `nightjar ui` was the wide page made narrow. Its bar at the top had room for one view, so every other page was two taps away, both out of a thumb's reach. The run header took up to six lines before the first Feature, the text was 13px, and the page scrolled as one on some phones and in a box on others. A person opens it on a phone to see what waits on them and to give the Go, often with one hand.

So at 760px and below, in every look, the page takes the shape phone apps share: one scroll between two bars.

- **A tab bar at the foot has four places and More.** Today, the Board, the Fleet and Measures are the tabs. The Table and the Overview show the Board's Features in other shapes, and the Survey is rarely read on a phone, so they are in More with the pages. The order is the sidebar's.
- **The bar at the top says where you are.** It holds the view's name, the repo and the run's state. The accounts, the next poll and the times of the reads wait behind a chevron. A read that failed is always shown, as the page must not look fresher than it is. A page of its own shows one step back instead of its whole trail.
- **What opens over the page is a sheet from the foot.** More, a Feature's drawer and How this works share one form, and a swipe down puts each away. A swipe is never the only way out: each has a Close, and a tap beside it does it too. While one is open the page under it is inert, as a dialog's is.
- **A short window keeps its room.** At 480px of height or less, as a phone on its side or a page at 400% zoom, the bar at the top scrolls away and the tab bar is one 44px line.
- **It is the same markup.** The shell is one stylesheet (`src/styles/app.css`) and one script (`src/browser/phone.ts`). The page draws the button for the run's details, a Close in each sheet and one attribute for them. A wide window draws as it did.

The Docs keep their own bar, which has a way back and the Contents. The factory (ADR 0072) keeps its own phone layout. If it replaces today's page, this shell goes with that page.

## Considered Options

- **All seven views in a bar that scrolls sideways.** Rejected: a tab out of sight is not found, and five is what fits at a finger's width on a 320px phone.
- **A menu button at the top, with a panel from the side.** Rejected: it hides every place behind a tap at the far corner from the thumb.
- **A native app.** Rejected: the page already installs from the browser, and a second program would have to follow every change to the first.
- **A page of its own for phones.** Rejected: two pages would drift apart in what they say.

## Consequences

- A new view goes into More on a phone unless it takes a tab's place.
- What sticks to the window's foot stands on `--dock`, or the tab bar covers it.
- Quiet and Dusk have a second type scale at this width, which DESIGN.md lists.
