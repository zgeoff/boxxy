# Review, verify and merge

After a build, boxxy reviews the pull request, has an agent grade the work on the real app, and merges the pull request through GitHub when every required check is green at its head. An agent comes back only for work that needs one: findings to answer, a conflict, a red check or a failed feature.

The item holds for the owner in these cases:

- a loop has used all its send-backs;
- a step has used all its attempts, such as a merge whose forge stays down;
- a sign-off rule matched, or the changed paths were cut short, and the owner has not approved the
  head;
- a review failed twice in a row, or a verify ended `abandoned` twice in a row;
- the verify agent asks a question;
- the pull request closed with no merge;
- a required check stayed pending past the merge's time limit;
- GitHub refused the merge of a clean, green head;
- the merge has no pull request to read, or no head in it.

```mermaid
flowchart LR
  build -->|built| review
  review -->|"changes-requested, max 3"| build
  review -->|"failed: once more"| review
  review -->|passed| verify
  verify -->|"failed, max 2"| build
  verify -->|verified| merge
  merge -->|"repair, max 3"| build
  merge -->|"stale, max 3"| review
  merge -->|"merged, or a hold"| done(["end or hold"])
```

## Terms

This doc uses the terms of the [core model](./core-model.md) and [the pipeline](../../architecture/work/pipeline.md): item, phase, attempt, recipe, close-out, settle, edge, hold and round. These terms are this doc's own, or have one meaning here:

- **Send-back:** a backward edge, such as `changes-requested: { to: build, max: 3 }`. Its `max` is the number of send-backs the edge allows. The next use of that edge holds the item with `rounds used up`. Each edge counts its own uses since the item's latest `boxxy item retry`.
- **Review number:** 1 plus the item's `changes-requested` reviews since its latest retry. It differs from the item's round, which rises on every send-back.
- **Worker:** what runs an attempt, named by the phase kind. `atc.session` runs an agent session on an agent host, a machine that atc starts. A job worker runs inside the boxxy server and starts no session. The rules limit named `workers` counts agent sessions only.
- **The runner:** the server's loop that claims attempts and, on each tick, reads every live attempt ([attempt lifecycle](../../architecture/work/attempts.md)).
- **The core:** the packages under `modules/` and `libs/`, which do no I/O ([layout](../../architecture/repo/layout.md)).
- **pepys:** the fact store that boxxy writes its facts to, and its queries ([facts and pepys](../../architecture/interfaces/facts-and-pepys.md)).

The review tool is noslop, and the verify tool is wringer. Only their adapters name them.

## The sketches

The sketches in [`sketches/next/review-and-merge/`](./sketches/next/review-and-merge/) hold the contracts. Where this doc and a sketch differ, the sketch stands.

- [`01-usage.ts`](./sketches/next/review-and-merge/01-usage.ts): the lines of the rules file, the phase kinds, how the server builds the adapters, the noslop and wringer adapters, and what the owner sees.
- [`02-types.ts`](./sketches/next/review-and-merge/02-types.ts): the two ports, the job worker, the merge types, the close-outs and the three fact types.
- [`03-flow.ts`](./sketches/next/review-and-merge/03-flow.ts): the job attempt on each tick, the review close-out, the review cause, the merge rule, the merge action, the kept session and the caps.

## Decisions

- **Review, verify and merge are pipeline phases.** A send-back is a backward edge, so the pipeline engine counts the send-backs, holds the item and sends the hold's notice to the owner. The [rules dry run](./rules.md) covers the three steps.
- **The review runs in an agent session on an agent host.** The agent host's image pins noslop, and the boxxy server's pod is too small to run reviews. A server restart also leaves a running review alone. The session runs one command and sends its output as the close-out. The agent judges nothing.
- **Only the server posts the review.** The server checks the result against the pull request's head, posts it as the noslop App, and reads the open findings. The App's keys stay in the server's pod.
- **The merge runs on a job worker.** The runner reads a merge attempt on each tick, as it reads every live attempt. A webhook never starts a merge.
- **An agent never decides a merge.** `decideMerge` in `modules/train` is pure, and the runner calls it on each read of a merge attempt.
- **boxxy reads required checks from its rules and the branch.** It takes the union of `merge.checks` in the rules file, the base branch's required status checks and the checks that the item's latest `built` close-out cites as evidence. The loader accepts an empty `merge.checks`, and a rules file may leave the key out. No check name is shared by every repo, so the rules list only the checks they add to what the branch requires. On a branch that requires no check, with an empty `merge.checks` and no cited check, a merge waits for no check.
- **Each repo's own `main` ruleset sets most of what a merge needs.** boxxy adds the checks in `merge.checks`, the checks the `built` close-out cites, its own review record and the owner's sign-off: a merge needs a review that passed at the head, every required check green there, and an approval at that head when a sign-off rule matched. boxxy's own repo requires `pr / checks` and `verify / gate` in its ruleset, so its merges wait for both. A repo with no verify setup merges on its other required checks.
- **The squash merge makes the pull request's title the commit subject.** The merge call sends the title as `commit_title` and leaves the message to GitHub's default.
- **boxxy decides "reviewed at this head" from its own review close-out.** boxxy never reads noslop's GitHub check, because that check passes at a head that no review has read.
- **The owner picks who grades, with a recipe field.** The verify phase always runs as its own agent attempt. A verify recipe with `session: builder` wakes the build's kept session, so the builder grades its own work. `session: fresh` starts a new session.

## The review gate

`ReviewGate` has two methods ([`02-types.ts`](./sketches/next/review-and-merge/02-types.ts)), and the port holds no tool name:

- `buildCommand(round)` is pure. The review phase kind puts its command line in the session's input.
- `accept(round, result)` runs in the server. It checks and posts the tool's result, and returns a `GateReading`: the head it covers, its open findings by severity, and its token cost.

A review goes like this:

1. The core picks the review number and its cause with `buildRoundCause` ([`03-flow.ts`](./sketches/next/review-and-merge/03-flow.ts), section C). The cause reads the item's whole history, across retries, so a retry on the same pull request keeps a confirmation pass a confirmation pass. The cause is `first` for the first review of a pull request, and for the first review after a retry onto a new pull request; `rework` after a `changes-requested` review, or `recheck` after a repair, a `stale` send-back, a failed verify or a failed review.
2. A session on an agent host runs the command in its clone of the repo, and sends the tool's raw result with `boxxy attempt close-out`. noslop fetches the pull request's base and head into that clone itself.
3. The server's `attempt.closeOut` procedure runs `closeOutCall` from `modules/dispatch`. It refuses a call from another session, hashes the raw result, and answers a repeat of a stored result as a repeat. Otherwise it passes the result to `accept`, before it takes the store's lock, because `accept` posts to GitHub.
4. The procedure stores the `ReviewCloseOut` that holds the reading, through the phase kind's parser, as for any close-out. The attempt settles `passed`, `changes-requested` or `failed`.

Rules of the review:

- **A review needs a pull request.** When the item has none, the review's input holds no command, and the server rejects its close-out. The server reads the noslop App's keys from `NOSLOP_GITHUB_APP_ID`, `NOSLOP_GITHUB_APP_PRIVATE_KEY` and `NOSLOP_GITHUB_APP_INSTALLATION_ID`, and refuses to start when only some are set. Without the keys or a `github` section, it rejects every review close-out.
- **Each reading carries its head.** When the result is for another head than the pull request's current head, or it read no part of that head, the reading is `not-covered`, and the review settles `failed`.
- **A forge that refuses the App fails the review with the reason.** When GitHub answers the gate's post or read with a 4xx status, such as 404 for a repo the noslop App is not installed on, `accept` returns a `not-covered` reading whose `reason` holds the status and GitHub's message. The close-out stores it, so the owner reads the reason in the item's attempts, and the review settles `failed`, not `closeout-missing`. A send of the same result would get the same answer. A rate limit (429, or a 403 with a `retry-after` header, with `x-ratelimit-remaining: 0` or with "rate limit" in its message), a 5xx answer or no answer makes `accept` throw: the session's close-out call gets an error and sends again.
- **A repo names its noslop App in `github.app`, or no later review covers the head.** Set `github.app`, in the noslop config on the pull request's base branch, to the slug of the App that posts the reviews. The review session reads with a read-only token, and with that token noslop trusts only the comments of the App that `github.app` names. noslop never reads the slug from a flag or a variable. With no App named, the session's noslop reads none of the earlier findings, `fixed` answers or summary, and `noslop findings` fails. A first review still covers the head. A later review settles `failed`, as the `--fixes-only` rule below says.
- **The server's own noslop read decides the reading's status.** The server calls noslop's `check` with the App's keys, so noslop trusts the App's comments, and the answer of `check` alone decides the status. The session's `noslop findings` list adds only each finding's severity and path, and `closedWithoutFix`, the count of findings closed without a fix. When that list fails and the gate still posts the review, as for a first review, the reading counts each open finding that the review result leaves out as high severity, with no path, and counts `closedWithoutFix` as 0.
- **A failed review runs once more.** A failed call, an unreadable result or a `not-covered` reading settles `failed`. The edge `again` runs the review as a `recheck` with the same review number. A second failed review in a row holds the item with `attempts used up`.
- **Four reviews, then a hold.** The edge is `changes-requested: { to: build, max: 3, resume: true }`, so the fourth `changes-requested` holds the item with `rounds used up`.
- **The first review is full, and every later review runs `--fixes-only`.** A later review checks the builder's answers to the open findings and raises no new finding. The command runs `noslop findings` right after the `--fixes-only` run. When no `fixed` answer got a verdict, the `--fixes-only` run read nothing at the head. That happens when the builder answered every finding `not-a-defect`, when a repair added no answer, and when noslop could read no earlier review. The command then acts on the `noslop findings` result:
  - When `noslop findings` succeeds, the command runs a plain review, which reads what changed since the last review, so the review covers the head.
  - When `noslop findings` fails, the command runs no plain review, because a plain review that read no earlier review covers the whole pull request again. `accept` reads the result as `not-covered`, with noslop's error in the reading's `reason`, and the review settles `failed`. When noslop's error names `github.app`, the reason tells the owner to set `github.app`. A `findings` failure from another cause, such as a network error, also settles the review `failed`.
- **boxxy counts the change that a later review skips.** Each review after the first records `unrelatedLines` in its close-out: the changed lines between the earlier review's head and this head, in files that had no open finding at the earlier review. The server reads the changed files from GitHub's compare, and the pure `countUnrelatedLines` counts them. pepys's stage-time query sums the field over the item's reviews, so it shows how much unrelated change reaches a `--fixes-only` review.
- **The review session gets the read-only clone token.** It is the token that the atc daemon clones with, with `Contents: read` and `Pull requests: read`, and noslop reads it as `GH_TOKEN`. atc withholds the daemon's variables from sessions, so the review recipe reaches the token through a broker profile. The recipe names a review agent: an atc agent whose broker profile holds the token, so its sessions hold a placeholder in `GH_TOKEN` and the broker adds the token on the way out. Build and design sessions never get it, because the server lists the review agent in `spawn.agents` and sets `requireScopedAgent` on the review phase. [The pipeline](../../architecture/work/pipeline.md#recipes-and-skills) lists what the rules loader then refuses, among them a review recipe with `session: builder`, since a review with no kept build session starts fresh on the review agent, and the item keeps that session for the next build.
- **boxxy trusts the review session as it trusts any session.** Only the review attempt's own session can close it out. noslop's check before a post matches the result's head and config to the pull request, and never checks that the review's calls ran.
- **The builder answers findings in the review tool.** The rework build's input carries the open counts and `answerHint`, a text from the adapter with where the findings are and how to answer them. The core never reads a finding's text.

Section 4 of [`01-usage.ts`](./sketches/next/review-and-merge/01-usage.ts) maps noslop's commands and output to the port.

## The verifier

The `verify` phase runs an agent session that drives the real app with the repo's verify CLI and records a verdict for each changed feature. Its input is the pull request and its head. The agent reads the change and picks the features it touches; on a wringer release with a gate, wringer picks them from the paths the pull request changed. The agent closes out with one of four outcomes:

| Outcome | Edge |
| --- | --- |
| `verified` | on to merge |
| `failed`, with the failing features | back to build, `max: 2`, and the rework build's input carries the features; the third `failed` holds the item with `rounds used up` |
| `blocked`, with a question | hold, and the question reaches the owner |
| `abandoned` | runs once more; a second `abandoned` in a row holds the item with `attempts used up` |

In a repo on a wringer release with a gate, any release before 0.6.0, the verdict reaches the merge in three steps. A repo that requires `verify / gate` holds the merge on step 2, and step 3 only records the reading:

1. The verify agent runs the journeys, writes wringer's report into the pull request body with `bun verify publish`, and then closes out `verified`, which moves the item on to merge.
2. The CI check `verify / gate` reads that report and fails a change whose features lack a fresh verdict. The gate computes wringer's fingerprint of the change, which needs a checkout, and the server has none.
3. The merge job calls `Verifier.readAt(pullRequest, head)`. The wringer adapter builds the `VerifyReading` from the latest `verify / gate` run at the head and the data comment of the report in the body, which holds one claim for each recorded verdict. A head with no gate check run that passed or failed reads `not-covered`, never `verified`; a cancelled or skipped run gave no verdict. A commit status of the gate's name never counts, because any token that may write statuses can post one. `decideMerge` does not gate on this reading, and the close-out records it. A repo that wants the gate to hold a merge requires `verify / gate` in its ruleset, and the merge waits for that check like any other.

[verify maps](../../architecture/repo/verify-maps.md#the-verify-phase-of-a-pipeline) owns what the grading agent does and what the merge step reads. A repo with a gate runs `verify / gate` again when someone edits the pull request's body, because the report lives in the body ([evidence](../../architecture/work/attempts.md#evidence)).

## The merge step

The merge phase runs on the job worker `merge.forge`. The server builds that worker only when its configuration has a `github` section, so rules with a merge step load only on such a server. On each read, at most once every 30 seconds per attempt, the job reads:

- the pull request's state, head, base branch and mergeable state;
- the latest run of each check at the head, and the required checks of the base branch;
- the verify reading at the head, which the close-out records;
- the item's latest settled review;
- the changed paths and the owner's verdict, when the rules hold a sign-off rule that covers the repo ([owner sign-off at merge](../../architecture/work/pipeline.md#owner-sign-off-at-merge)).

`decideMerge`, in section D of [`03-flow.ts`](./sketches/next/review-and-merge/03-flow.ts), then finishes the attempt, waits, or asks GitHub to merge. It checks these rows from the top, and the first match wins:

| What the job reads | Result | Then |
| --- | --- | --- |
| no pull request on the item, none on the forge at the link, or one with no commit | `blocked`, with the reason | hold |
| merged, by boxxy or anyone | `merged` | the item ends |
| closed with no merge | `closed` | hold |
| a send-back verdict of the owner at this head | `changes-requested` | back to build, with its own `max` |
| the latest review did not pass at this head | `stale` | back to review, `max: 3` |
| a conflict with the base | `repair` | back to build, `max: 3` |
| a required check failed at this head | `repair` | back to build, `max: 3` |
| a check pending, skipped or missing, within the time limit | wait | read again |
| a check pending, skipped or missing, past the time limit | `stalled` | hold |
| GitHub refused a merge of this clean, green head | `refused` | hold |
| a sign-off rule matched or the changed paths were cut short, and no approval at this head | `needs-signoff` | the sign-off hold |
| a merge request sent at this head, past the time limit | `stalled` | hold |
| a merge request sent at this head less than 5 minutes ago | wait | read again |
| the review passed at this head and every required check green | merge request | read again |

- **The time limit is 240 minutes per merge attempt, from its claim.** A send-back ends the attempt, so the next merge attempt starts its own 240 minutes. The send-back caps bound the total. When the forge gives no answer past the limit, the attempt times out, as [Job attempts](#job-attempts) says, so with `maxAttempts: 2` a forge that stays down holds the item with `attempts used up` after two attempts.
- **A read that no later read can change ends the attempt `blocked`.** When the item has no pull request, the forge answers not-found for the link, or the pull request has no commit, the job reads that as an unreadable merge, and `decideMerge` finishes `blocked` with the reason. The close-out holds no head and no verify reading. When a forge call throws, the read throws too, and the next tick reads again.
- **Only `success` is green.** A check counts as green only when its latest run at the head concluded `success`. A skipped, neutral or cancelled run never counts.

### Races and repeats

- **boxxy merges only the head it read.** The merge call passes `sha: head`, and GitHub refuses it when the head moved. The next read sees the new head, and the item goes back to review.
- **The runner marks the request before the call.** In one store change, under the attempt's lease, the runner sets `actedAt` and `actedHead` and writes `boxxy.merge.requested`. Then it calls GitHub. When the store refuses the change, because another runner holds the lease, the runner sends no call.
- **A lost answer is safe.** When the call gets no answer, the next read sees the merge, or waits 5 minutes and sends the call again at the same head. A second call never merges twice, because GitHub merges only at `sha`.
- **boxxy writes one merge fact per merge.** The settle of a `merged` attempt moves the pull request row to merged, with the settle's time as `mergedAt`, and writes `boxxy.pull_request.merged`. The [pull request watch](../../architecture/interfaces/github.md#the-pull-request-watch) may have done both first. The row's state lets only the first writer through: the settle skips a row that is not open. When GitHub shows the merge with no merge commit yet, the settle leaves the row open, and the watch records the merge once GitHub gives the commit.
- **A webhook never changes boxxy state.** A replayed webhook reaches pepys only.
- **A merge by hand ends the item.** The merge job reads `merged` and settles. When the item held before the merge, `boxxy item retry <item> --phase merge` runs the merge job, which reads the merge.

The GitHub adapter calls GitHub as the boxxy App, whose [permissions](../../architecture/interfaces/github.md#the-github-adapter) cover the merge, the checks, and the branch and its rules. The noslop App posts reviews only. The base branch's required checks are the union of the checks that its rulesets require and the checks that its classic branch protection enforces. The adapter reads the classic checks from the branch itself, and a required-checks rule it cannot parse makes the read throw.

### The merge train

`decideMerge` takes a `MergeUnit`, a list of pull requests with their heads. `MergeAnswer` holds `queued`, GitHub's answer when a merge queue takes a pull request, which the direct merge call never gives. A rule over units of several pull requests can therefore take the place of `decideMerge` with the same outcomes, and the rules file's merge step and its edges stay as they are. The [merge train](./merge-train.md) describes that rule.

## Job attempts

A merge attempt uses the attempt states `starting`, `running`, `closing`, `succeeded` and `failed`, and the one module that writes attempt state. Section A of [`03-flow.ts`](./sketches/next/review-and-merge/03-flow.ts) holds the changes of state.

- **The runner routes each attempt by its worker.** The claim stores the phase kind's worker on the attempt row. On each tick the runner looks the name up in the server's `WorkerRegistry`: a session worker's attempt goes through the reconcile table, and a job's attempt goes through `runJobReading` in `modules/dispatch/src/jobs/`. The claim of a job attempt starts nothing.
- **A job reads, then moves.** Its first read moves it from `starting` to running and writes `boxxy.attempt.job_started`. A read that throws moves nothing, so throw from a job only when the outside system gave no answer. Past the step's time limit, counted from the claim, a read that throws moves the attempt to `closing` with `timed-out` and writes `boxxy.attempt.timed_out`, from `starting` or running. The move is a compare-and-set on `readAt` and `actedAt`, as the `act` mark is, so another runner's read that moved the row meanwhile wins. The attempt settles in the same tick as `timed-out`, with the engine outcome `lost`, as a session attempt's time limit does. `lost` acts as `again`, so the step runs a new attempt, and the item holds with `attempts used up` after `maxAttempts` in a row. The rules need no key for it. A read that can never succeed returns a reading that the drive finishes on, such as the merge's unreadable merge. A `wait` sets `readAt` and `waitReason`, an `act` sets `actedAt`, `actedHead` and `readAt`, and the job reads again only `jobReadSeconds` (30) after `readAt`. The `act` mark is a compare-and-set on `readAt` and `actedAt` of the row the drive decided on: when another runner's read or mark changed either one, the mark fails and the runner sends no call, so two runners that read one job at once send one call. The drive gets `actRetryMinutes` (5) in its context, for the wait before it sends an unanswered action again.
- **A finished job settles in the same tick.** The drive's close-out goes through the phase kind's parser. When the parser refuses it, the attempt settles `closeout-unsettleable`, and the runner logs the problems.
- **A merge holds a `jobs` seat.** The `workers` limit, at 7, counts the phases that run agent sessions, review included. The `jobs` limit, at 20, counts merges, so a merge that waits on CI never holds a session's seat.
- **The runner writes the merge close-out.** Its actor is `boxxy:runner:<runner_id>`, and it goes through the phase kind's parser and the `closed_out` fact, as an agent's close-out does.
- **The loader checks each worker name.** The server passes the loader the names of the workers it built, and the loader refuses a phase kind that names any other worker.

## Facts and pepys

The fact catalog of 30 types holds three for these steps: `boxxy.attempt.job_started`, `boxxy.merge.requested` and `boxxy.merge.answered` ([`02-types.ts`](./sketches/next/review-and-merge/02-types.ts), the last section). The item is the entity of each one. Apart from the facts that every attempt and pull request writes, such as `boxxy.attempt.timed_out` and `boxxy.pull_request.merged`, the rest that pepys reads about these steps reaches it in `boxxy.attempt.closed_out`:

- each review's head, open counts, token cost and `unrelatedLines`;
- each verify close-out, with its grader;
- each merge close-out, with the verify reading.

pepys's stage-time query reads the review outcomes `passed` and `changes-requested`. For an item with a merge phase, the query starts the merge step when the runner claims the item's first merge attempt after its latest passed review. For an item with no merge attempt after that review, the merge step starts at the review's end. The query also returns the sum of the item's `unrelatedLines` ([`boxxy_stage_time`](../../architecture/interfaces/facts-and-pepys.md#how-long-an-item-spent-in-each-stage)). A review's close-out carries tokens per model, and pepys prices them as it prices telemetry.

pepys compares the two graders by recipe. The owner gives one item kind the `session: builder` recipe and another the `session: fresh` recipe. When the build's kept session is gone, a `session: builder` attempt runs on a fresh session, and its `started` fact carries `resumeFallback: true`, so a comparison can leave it out. When the fresh start's reply is lost, the runner's reconcile writes `reconciled` in place of `started`, and that fact carries the same flag.

## The review tool in production

[The review gate](#the-review-gate) runs noslop in a review session on a worker machine, and the server posts the result as the noslop GitHub App. The deployment needs these:

- The noslop CLI in the worker image, at the version of boxxy's `@noslop/cli` pin. Codex, noslop's default model CLI, has no sign-in on a worker machine, so the review session runs noslop with `--adapter claude`.
- The read-only clone token in the review session, as `GH_TOKEN`, which noslop reads to fetch the pull request. It is the token the atc daemon clones with, with `Contents: read` and `Pull requests: read`. atc withholds the daemon's variables from sessions, so the review recipe names a review agent, an atc agent whose broker profile holds the token, and the server lists it in `spawn.agents`. Build and design sessions never get it: [the review gate](#the-review-gate) holds the rule that keeps it to review sessions.
- The App's keys in the server pod alone, and never in a worker session.
- The App, installed on every repo that the server starts workers for.
- To check the setup, run a live boxxy review round and look for a `noslop` check run, posted by the App, at the pull request's head.

## What the owner sees

Section 5 of [`01-usage.ts`](./sketches/next/review-and-merge/01-usage.ts) shows both views. `boxxy item get` shows the latest review at each head with its open counts, the verify reading and its grader, the merge attempt's wait reason, and the send-backs each loop has used. `boxxy runner status` lists each live merge with its wait reason and age. A hold reaches the owner's notice session through the [notice port](../../architecture/work/pipeline.md#when-an-item-needs-the-owner).

## Acceptance

| Behaviour | Evidence |
| --- | --- |
| An item whose required checks are green at its head merges with no person. | A journey test of the CLI against the real server with a fake forge: the merge job calls `mergeAtHead` at the head it read, and the store holds `boxxy.merge.requested`, `boxxy.merge.answered` and one `boxxy.pull_request.merged`. |
| A red check sends the item to a repair build, and a fourth repair holds it with a notice. | The same journey with a red check, and a `decideMerge` test row for each row of the merge table. |
| A merge with no pull request, a pull request the forge does not hold, or one with no commit holds the item with the reason, and a forge that does not answer is read again. | Tick tests in `apps/server` with the merge job and a fake forge, one per case: after two ticks the attempt settled `blocked` with the reason and the item waits on `merge-blocked`; with the forge down it stays `starting`. |
| A merge whose read throws past the time limit times out, and the item holds after the step's last attempt. | Tick tests with the forge down: each merge attempt settles `timed-out` with the outcome `lost`, and after two the item waits on `attempts used up`; a running merge whose reads start to throw times out too. |
| Each loop holds after its last send-back, with a notice. | An `advance` test over the rules lines in section 1 of `01-usage.ts`, one row per backward edge. |
| A refused merge of a clean, green head holds the item, and a request with no answer is sent again. | `decideMerge` test rows with `acted` set: `not-mergeable` gives `refused`, no answer after 5 minutes gives a new request, and past the time limit gives `stalled`. |
| Each review after the first records the changed lines outside the files that had findings. | `countUnrelatedLines` test rows, a close-out procedure test with a fake forge compare, and a pepys query test that reads `unrelatedLines`. |
| Only a review session gets the read-only clone token. | Rules loader tests in `collect-scope-rejections`: the loader refuses a review recipe on an unscoped agent, and a recipe outside the agent's scope. |
| A review never passes a head that it did not read. | Review adapter tests: the later-review command runs a plain review after a `--fixes-only` run that judged no fix, and none when `noslop findings` fails; `accept` reads such a run as `not-covered` and posts nothing, with noslop's error as the reason when `findings` failed; and a result for an old head reads `not-covered`. |
| A server restart during a review never holds the item or starts a second review. | A CLI test that stops the server after `accept` posts and before the close-out is stored: the session's second close-out settles the same attempt. A second test repeats a stored close-out, and `accept` does not run. |
| A passed review needs noslop's check to pass. | A review adapter test: `check` answers `failure` with no open finding, and the reading is blocked `unreadable`, and the review settles `failed`. |
| A review that GitHub refuses the App fails with the reason, and a rate limit sends again. | Review adapter tests: a 404 on the post and a 403 on `check` read `not-covered` with the status in `reason`, and a 429 throws. |
| A repo whose noslop config names no App still gets a first review, and a later review there fails with a reason that asks for `github.app`. | Review adapter tests: on a review that is not `--fixes-only`, `findings` exited 1 with no list, `check` finds nothing open, and the reading is `passed`; on a `--fixes-only` run that judged no fix, a failed `findings` gives a `not-covered` reading whose reason holds noslop's error. |
| A review close-out from any other session is refused. | The close-out procedure's caller test, as for every attempt. |
| The core holds no tool name. | `turbo boundaries` and the import-zones lint: no file in `modules/` or `libs/` imports a review or verify adapter. |

## Left to the implementer

- The folder names of the two adapters, inside the layout's rule of one package per outside system.
- The shell form of the review command, and the name of the file it writes.
- The wording of `answerHint`, the wait reasons and the `runner.status` lines.

## Open questions

- **Whether a second post of one result is safe.** When the server crashes after `accept` posts and before the close-out is stored, the session sends the close-out again, and `accept` posts again. noslop's docs do not say whether a repeat post adds comments. The owner checks it in the first live run on a real repo. The verdict stays right either way, because it comes from the open findings.
- **The GitHub permissions.** The owner checks in the first live run that the permissions in [Races and repeats](#races-and-repeats) are enough to merge and to read rules, classic branch protection, checks and statuses.
