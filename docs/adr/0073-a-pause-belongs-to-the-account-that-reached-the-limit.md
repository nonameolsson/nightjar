# A Pause belongs to the account that reached the limit

A Pause on a limit of the Claude login is kept in the login's config folder (ADR 0019). A folder can be signed in to another account, and a saved token wins over whatever the folder is signed in to. So a person who switched accounts was still held, for days, by the limit of the account they had left, and only moving the file by hand let the run go on. The limit is the account's, not the folder's. So the stored Pause now also says whose it is, and it holds only a run on that account.

- **Whose a Pause is.** A known Claude account is its email and organization, and two are the same when both match, ignoring case in the email. The same email in two organizations is two accounts, as each has its own limits. On a saved token Claude names no account, so the Pause keeps a short one-way fingerprint of the token (the start of its SHA-256), never the token.
- **What holds a run.** One rule, `holdsRun` in `src/login-pause.ts`, which everything that reads, stores, lifts or forgets the Pause goes by:

| The Pause was stored by | The run is on | It holds the run |
| --- | --- | --- |
| a known account | the same account | yes |
| a known account | another known account | no |
| a token | the same token | yes |
| a token | another token, or a known account | no, but one on the Usage reserve holds |
| a known account | a token | no, but one on the Usage reserve holds |
| nobody named (an older file, or an older `claude`) | any | yes |
| anyone | an account that is not known and has no token | yes |

- **Why the Usage reserve holds where the two cannot be told apart.** A token may be of the very account that stored the Pause. On Claude's own limit or paid overage, going on by mistake costs one Session that Claude refuses at once, and the Pause is stored again. On the Usage reserve Claude would not refuse it: that Session would spend the room the person keeps for themselves, which is why ADR 0019 starts none to look.
- **A Pause that does not hold a run is left alone.** The run says once, as it starts, that it goes on past it, and neither lifts nor forgets it, so it still holds a run on its own account. When the run reaches a limit itself, its Pause takes the file's place, whichever ends later. Between runs on one account the longer Pause still stands.
- **The page of a run that is going shows only a Pause that holds that run.** `.factory/status.json` keeps for it the token's fingerprint and the path of the Pause's file the run goes by, as a run with `--profile` is on another folder than the page would look in. With no run going, the page shows the stored Pause, as before.

This amends ADR 0019, where a Pause was the config folder's and held every run on it. The rest of it stands.

## Considered Options

- **A file per account in the folder.** Rejected: a person who goes back to an account whose Pause was replaced loses one refused Session, which does not earn a folder of files to clean up.
- **Forget the Pause when the folder is signed in to another account.** Rejected: the Pause is still true for a run back on its own account.
- **Hold a token's run on every Pause, as the two may be one account.** Rejected: the run would again be held for days by an account the person left, and a wrong guess costs one refused Session.
- **Tell whose a token is from its limits or its folder.** Rejected: both are guesses, and a wrong one holds a run or spends a reserve.

## Consequences

- The file holds a person's email and organization, so it is for their own machine, as the config folder already is. The Pause's words (`pauseWords`), which also go to the Tracker and the Logbook, do not name the account.
- A run takes its account as it starts. One whose folder is signed in to another account while it waits goes on waiting until it is started again.
- The file holds one Pause. When two accounts in one folder are both at a limit, only the latest to reach it is remembered.
