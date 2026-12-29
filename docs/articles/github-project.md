# See your Features in a GitHub Project

See which Tickets belong to which Feature, and which issues wait on you.

GitHub's issues list is flat: a Feature and its Tickets look the same there. A GitHub Project can show each Feature with its Tickets below it.

## Set it up

1. On GitHub, create a Project from your profile or organization.
2. Link it to the repo, and add the repo's issues.
3. Make the three table views below. To show a column, press the **+** to the right of the headers.
4. Save each view with **View → Save changes**. GitHub does not save it by itself.

| View | Filter | How to set it up |
| --- | --- | --- |
| Features | `no:parent-issue` | Show the columns **Sub-issues progress** and **Labels**. Press a Feature's arrow to see its Tickets. |
| Tickets | none | Group by **Parent issue**. Each Feature is then a heading with a progress bar, and its Tickets are below it. |
| Waiting on you | `label:needs-info,ready-for-human` | Nothing more to set. The view is empty when nothing waits on you. |

The labels are Nightjar's [Signals](learn/signals-and-the-go.md): they say where each issue is in a build. [Signals through a build](../ticket-contract.md#signals-through-a-build) lists which label you see when. For example, a finished Ticket keeps [`ready-for-agent`](reference/signals.md#ready-for-agent) until its pull request merges.

## Use a board with columns

A Project's board makes its columns from a field such as Status, not from labels. So Nightjar's labels can't move a card.

To have cards move as Nightjar builds, turn on [`issueStatus`](configure.md#issuestatus-show-the-standing-on-the-issue). Nightjar then sets the status of the issue itself. The columns follow it in two places:

- a repository board
- a Project whose Status options have the same names: Todo, In progress and In review

Nightjar never changes a Project's own Status field, so other options there stay as they are. [Watching from afar](learn/watching.md#standing-where-each-feature-stands) says which status each step of a build gets.

## Save a filter for your team

For a quick list, you can save a filter as a **saved view** in the sidebar of the repo's Issues page. Everyone with triage access to the repo sees it. A saved view is a flat list, so use the Project to see which Tickets belong to a Feature.

For example, this filter shows the Features that wait for a build to start:

```text
is:open label:factory-go -label:agent-working
```

Next: [Custom Adapter modules](../custom-adapters.md)
