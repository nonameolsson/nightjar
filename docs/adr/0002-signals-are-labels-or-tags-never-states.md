# Signals are labels or tags, never tracker states

Every team's process has its own states, and Nightjar must never move items on someone else's board. So a Signal is always a label or tag under a name the repo configures, and Nightjar never reads or writes a tracker state.

One exception: Nightjar closes a Feature it made itself, such as the report that the base is red (ADR 0029), through the Tracker's optional `closeFeature`. That moves the item to the completed state of its type (GitHub: closed as completed; Azure DevOps: the state its process files under Completed) and nowhere else, never to a state that rules it out. A Signal is still never a state, and Nightjar still never reads a state to decide anything.

A person may also close an issue their Shortlist proposes to close from the page, as done or as not planned, through the optional `closeItem` (ADR 1658). The page does it only on their press.

A repo may also opt in, with `factory.json`'s `issueStatus`, to Nightjar writing each Feature's Standing to the item's own status as a mirror for people (ADR 0043).
