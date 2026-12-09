# See your Features in a GitHub Project

The issues list is flat: a Feature and its Tickets look the same. A GitHub Project (v2) shows the hierarchy. Create one from your profile or organization, link it to the repo, and add the repo's issues. Then make three table views:

| View | Filter | Setup |
| --- | --- | --- |
| Features | `no:parent-issue` | Show **Sub-issues progress** and **Labels**. A Feature's arrow opens its Tickets. |
| Tickets | none | Group by **Parent issue**: each Feature heads its Tickets, with a progress bar. |
| Waiting on you | `label:needs-info,ready-for-human` | Empty while nothing waits. These are the issues that need a person. |

Show a column with the **+** at the right of the headers. A view change is saved only after **View → Save changes**.

A Board's columns come from a single-select field such as Status, never from labels, and the Signals are labels. So Nightjar never writes a Project's own Status field with options of your own. What it can write is the issue's native status, which a repository board lays out in columns, and so does a Project whose Status options are named the same (Todo, In progress, In review). Turn it on with [`issueStatus`](configure.md#issuestatus-show-the-standing-on-the-issue): the status then follows the build, as a mirror for people. Nightjar never reads it back, and never writes Done, Not planned or Duplicate, which close the issue: closing stays with the merge.

| The Feature | Its issue status |
| --- | --- |
| On your Shelf | left alone |
| In the Queue, or paused with the Go back on | Todo |
| Being built | In progress |
| Waiting on you (needs info, needs a person, or stopped) | In progress; the label says who waits |
| Its draft pull request open | In review |
| Merged | Done, set by GitHub when the pull request closes the issue |

A Ticket is In progress while its Session runs, In review once its commit is on the open draft, and Todo when it is handed back. A card you drag to another column stays there until Nightjar's next real step. The repo needs issue statuses on, with those three among them: `nightjar doctor` checks. Which labels a Feature and its Tickets carry at each point of a build is in [Signals through a build](../ticket-contract.md#signals-through-a-build): a built Ticket, for one, keeps `ready-for-agent` until its pull request merges, and the Ticket being built carries `agent-working` while its Session runs.

Since June 2026, repository **saved views** (the Issues sidebar) keep a filter shared with everyone who has triage access. They are plain queries and show a flat list. Use them for the Signal filters, for example Queued: `is:open label:factory-go -label:agent-working`; the Project is what shows the hierarchy.

Next: [Custom Adapter modules](../custom-adapters.md)
