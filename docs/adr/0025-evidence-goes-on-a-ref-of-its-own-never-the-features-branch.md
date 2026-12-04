# Evidence goes on a ref of its own, never the Feature's branch

A Workflow with `capture` has Nightjar take screenshots of the app its `serve` command runs, once the Feature's Tickets are built, and show them in the draft pull request as the Feature's Evidence. GitHub offers no API to upload an image into a pull request's body, so Nightjar pushes the screenshots itself, as one commit with no parent holding only the images, to a ref of their own beside the Feature's branch (`factory-evidence/<the branch's name after factory/>`), and the body links each image by that commit's hash. Each build replaces the ref with a force push; Nightjar never pushes there anything but images it took, and never deletes the ref. A Code host that can attach a file to a pull request (Azure Repos) attaches the images instead and pushes no ref. The capture is advisory, like a Step: a screenshot that fails is listed as not taken, and the draft opens.

## Considered Options

- **Commit the screenshots to the Feature's branch.** Rejected: the images would land in the diff, the Review, the check and the merge, and every build would add more.
- **Leave the images out of the pull request.** Rejected: a person reading the pull request is who the Evidence is for; images only in `.factory/` reach the Review and no one else.
- **Upload through GitHub's undocumented attachment endpoint, as the web page does.** Rejected: it is not an API, needs a browser session rather than `gh`'s token, and can change without notice.
- **A ref under `factory/`.** Rejected: `factory/` is Nightjar's branch prefix, and `nightjarDrafts`, `openPulls` and the page read every branch under it as a Feature's.
