# Issue tracker: Beads

Issues and specs for this repo live in a local Beads database. Use the `bd` CLI for all operations. Run `bd prime` for the full command reference.

## Conventions

- **Actor**: every write must be recorded as `Claude`. `BEADS_ACTOR=Claude` is normally set. If it is missing, pass `--actor Claude` to every `bd` command that writes.
- **Create an issue**: `bd create "<title>" --body-file <file> --silent`. The command prints only the new id. Use `--body-file -` to read the body from stdin.
- **Read an issue**: `bd show <id>`, or `bd show <id> --json`.
- **List issues**: `bd list --status open --json`, with `--label`, `--type` or `--parent` as filters.
- **Make an issue a child of a parent**: `bd create ... --parent <parent-id>`, or `bd update <id> --parent <parent-id>` afterwards. A child id has the form `<parent-id>.<n>`.
- **Comment on an issue**: `bd comment <id> "<text>"`.
- **Apply or remove labels**: `bd update <id> --add-label <label>` and `bd update <id> --remove-label <label>`.
- **Close**: `bd close <id> --reason "<text>"`.
- **Backlog**: a backlog item gets the status "deferred" with `bd defer <id>`. Priority states urgency only.

A child inherits the labels of its parent by default. Pass `--no-inherit-labels` to `bd create` when the child must carry only its own labels.

## When a skill says "publish to the issue tracker"

Create a Beads issue with `bd create`.

## When a skill says "fetch the relevant ticket"

Read it with `bd show <id>`. Comments are part of the output.

## Wayfinding operations

Used by `/wayfinder`. The **map** is one epic, and each ticket is a **child** issue of that epic.

- **Map**: `bd create "<name>" --type epic --labels wayfinder:map --body-file <file> --silent`. The body holds Destination, Notes, Decisions so far, Not yet specified and Out of scope. Find the map with `bd list --label wayfinder:map --type epic`. Update the body with `bd update <map-id> --body-file <file>`.
- **Child ticket**: `bd create "<name>" --parent <map-id> --no-inherit-labels --labels wayfinder:<type> --body-file <file> --silent`. The type is one of `research`, `prototype`, `grilling`, `task`. Without `--no-inherit-labels` the child also gets `wayfinder:map`.
- **Blocking**: `bd dep add <blocked-id> <blocker-id>`. A ticket is unblocked when every blocker is closed.
- **Frontier query**: `bd ready --parent <map-id> --unassigned --json`. The result holds the open, unblocked, unclaimed children. The first one in the list wins.
- **Claim**: `bd update <id> --claim`. This must be the first write of the session. The command sets the assignee and moves the ticket to `in_progress`.
- **Resolve**: `bd comment <id> "<answer>"`, then `bd close <id> --reason "<one-line gist>"`, then append a context pointer (gist and ticket id) to "Decisions so far" in the map body.
- **Rule out of scope**: `bd close <id> --reason "Out of scope: <why>"`, then add one line to "Out of scope" in the map body.
