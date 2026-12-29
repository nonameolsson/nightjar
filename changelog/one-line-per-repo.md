## 2026-12-29 — Fixed — A repo listed twice in the sidebar

A repo that Nightjar built in from two folders is now listed once in `nightjar ui`, in the sidebar and in the Fleet.

This happened when a run had started in your own checkout and another run had built the same repo in Nightjar's clone. The Fleet's spend and shelf for the repo now cover both folders, and a Feature's Logbook opens from the folder that holds it.
