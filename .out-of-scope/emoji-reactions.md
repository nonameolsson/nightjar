# Emoji reactions as receipts

Nightjar does not put emoji reactions on issues, comments or pull requests to show that it saw something or finished with it.

## Why this is out of scope

Nightjar already says these things in words, in one place each:

| Moment | Where Nightjar says it |
| --- | --- |
| A Build takes the Feature | The Status note |
| The draft opens | The Status note, with a link |
| A Feedback round is running | The Status note, with how many replies it answers |
| The round answered a comment | A reply to that comment, naming the commit |

A reaction would repeat them with less in it. The one moment with no mark on the comment itself is a comment the round left unanswered. There a person needs the reason, which a 😕 can't give, so that gap gets a reply instead (#1586).

Reactions also don't work the same everywhere:

- GitHub's REST API has none for a submitted review, so a request for changes, which can start a Feedback round, could get no receipt that way.
- Without a Nightjar App (ADR 0051), a reaction shows as the person's own. A 👍 from Nightjar would read as their approval.
- The set is fixed on GitHub, and Azure Repos threads have none (ADR 0020).

What is lost: while a round runs, a person can't see on each comment that it was picked up. The Status note gives only the count.

## Prior requests

- #1125: "Grill: emoji reactions as receipts on issues and comments"
