# See your Features in a GitHub Project

The issues list is flat: a Feature and its Tickets look the same. A GitHub Project (v2) shows the hierarchy. Create one from your profile or organization, link it to the repo, and add the repo's issues. Then make three table views:

| View | Filter | Setup |
| --- | --- | --- |
| Features | `no:parent-issue` | Show **Sub-issues progress** and **Labels**. A Feature's arrow opens its Tickets. |
| Tickets | none | Group by **Parent issue**: each Feature heads its Tickets, with a progress bar. |
| Waiting on you | `label:needs-info,ready-for-human` | Empty while nothing waits. These are the issues that need a person. |

Show a column with the **+** at the right of the headers. A view change is saved only after **View → Save changes**.

A Board's columns come from a single-select field such as Status, never from labels, and the Signals are labels. So Nightjar does not feed a Project's own Status field; use `nightjar ui` for that. With [`issueStatus`](configure.md#issuestatus-show-the-standing-on-the-issue) on, it writes each Feature's Standing to the issue's own status instead (Todo, In progress, In review), which a repository board lays out in columns. Which labels a Feature and its Tickets carry at each point of a build is in [Signals through a build](../ticket-contract.md#signals-through-a-build): a built Ticket, for one, keeps `ready-for-agent` until its pull request merges, and the Ticket being built carries `agent-working` while its Session runs.

Since June 2026, repository **saved views** (the Issues sidebar) keep a filter shared with everyone who has triage access. They are plain queries and show a flat list. Use them for the Signal filters, for example Queued: `is:open label:factory-go -label:agent-working`; the Project is what shows the hierarchy.

Next: [Custom Adapter modules](../custom-adapters.md)
