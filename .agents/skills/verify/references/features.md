# Features

## Items

- [file-item](feature-file-item.md): The owner files an item, then reads, edits, notes and closes it
- [item-relations](feature-item-relations.md): A relation between two items keeps the blocked one
  from starting

## Dispatch

- [claim-settle](feature-claim-settle.md): The runner claims a ready item, a session closes out, and
  the attempt settles
- [session-commands](feature-session-commands.md): A session reads its attempt and the items of its
  repo, and records notes and evidence
- [plan-ordering](feature-plan-ordering.md): Expedite and defer set which item the runner claims
- [runner-pause](feature-runner-pause.md): A paused runner claims nothing
- [rules-dry-run](feature-rules-dry-run.md): The owner sees where each open item would stand under a
  rules file

## Holds

- [held-items](feature-held-items.md): An item filed as held waits until the owner releases it
- [hold-recovery](feature-hold-recovery.md): A close-out that needs the owner holds the item, and a
  retry lifts the hold
- [hold-notice](feature-hold-notice.md): A held item sends one notice to the notice session

## Merge

- [merge](feature-merge.md): A reviewed pull request merges, and the item reads done
- [owner-signoff](feature-owner-signoff.md): The owner signs off a pull request that edits a matched
  path, before it merges

## Reports

- [report-cost](feature-report-cost.md): A merged item reports its cost and stage times

## Public door

- [owner-mcp](feature-owner-mcp.md): An agent signs in to the public door as a service client, and
  calls the owner's tools
