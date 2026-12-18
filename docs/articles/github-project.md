# See your Features in a GitHub Project

The issues list is flat: a Feature and its Tickets look the same. A GitHub Project (v2) shows the hierarchy. Create one from your profile or organization, link it to the repo, and add the repo's issues. Then make three table views:

| View | Filter | Setup |
| --- | --- | --- |
| Features | `no:parent-issue` | Show **Sub-issues progress** and **Labels**. A Feature's arrow opens its Tickets. |
| Tickets | none | Group by **Parent issue**: each Feature heads its Tickets, with a progress bar. |
| Waiting on you | `label:needs-info,ready-for-human` | Empty while nothing waits. These are the issues that need a person. |

Show a column with the **+** at the right of the headers. A view change is saved only after **View → Save changes**.

A Board's columns come from a single-select field such as Status, never from labels, and the Signals are labels. So Nightjar never writes a Project's own Status field with options of your own. What it can write is the issue's native status, which a repository board lays out in columns, and so does a Project whose Status options are named the same (Todo, In progress, In review). Turn it on with [`issueStatus`](configure.md#issuestatus-show-the-standing-on-the-issue): the status then follows the build, as a mirror for people. Which status each Standing and each Ticket writes is in [Watching from afar](learn/watching.md#standing-where-each-feature-stands), the one place it is written. Which labels a Feature and its Tickets carry at each point of a build is in [Signals through a build](../ticket-contract.md#signals-through-a-build): a built Ticket, for one, keeps [`ready-for-agent`](reference/signals.md#ready-for-agent) until its pull request merges, and the Ticket being built carries [`agent-working`](reference/signals.md#agent-working) while its Session runs.

Since June 2026, repository **saved views** (the Issues sidebar) keep a filter shared with everyone who has triage access. They are plain queries and show a flat list. Use them for the Signal filters, for example Queued: `is:open label:factory-go -label:agent-working`; the Project is what shows the hierarchy.

Next: [Custom Adapter modules](../custom-adapters.md)
