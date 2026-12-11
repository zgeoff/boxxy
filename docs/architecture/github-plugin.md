# The GitHub plug-in

`@boxxy/github` merges a pull request for a flow. It declares one step, `merge`, and one function,
`merge-job`, that the server hosts. The job carries no rule about when a merge is wanted: the flow
decides which heads and checks must hold, and puts them in the step's input. The job then merges
only when GitHub reports that the pull request's current head equals every head in `heads` and that
every required check is green at that head. An agent never decides a merge.

```mermaid
flowchart LR
  flow[a flow's merge step] -->|"heads, checks"| job[merge-job]
  job -->|"try, or repo outside repos"| blocked[blocked, no call]
  job -->|"read"| port[GitHub port]
  port --> rule[the merge rule]
  rule -->|"clean, green, every head"| merge[merge at the head]
  rule --> answer[stale, repair, stalled or closed]
```

Read [the kit](./kit.md#functions-and-processes) for how a plug-in declares and hosts a function,
and [the server](./server.md) for how the server takes a plug-in's server entry. The step's outcomes
and their values are in [`merge.ts`](../../plugins/github/src/merge.ts).

## The merge rule

The job answers from its latest reading of the pull request. When the head is not every head in
`heads`, the job reads no checks and answers `stale`, so a failed check read never hides a stale
head. While a required check is pending, or has no run at the head, the job reads the pull request
again every half minute, until one minute before the recipe's timeout. When a check is still pending
at that deadline, or ended neither green nor red, the job answers `stalled` with the check names. To
run the merge again, list `stalled` in the recipe's `again`; each run spends one of the recipe's
`attempts`.

At any reading, the job answers `stale` for a new head and `repair` for a red check at once. For a
check that ended neither green nor red, the job answers `stalled` at once only when no other
required check is pending or without a run. At the deadline, the job answers `stalled` with every
required check that isn't green, including a check with no run. When the recipe has no timeout, the
job has no deadline. It reads again for as long as a required check is pending or has no run, and
only `stop` ends the wait before then. The job counts the timeout from its own start, a moment after
dispatch starts the attempt, and the minute it leaves before the timeout covers that gap.

The required checks are the input's `checks` together with the checks the base branch requires, from
its rulesets and its classic protection. The job reads a `neutral` or `skipped` run as green, as
GitHub does. When more than one source reports a check's name, such as two Apps, or a check run and
a commit status, the worst state counts, so a green result never hides a red or pending one. For a
red check, the job answers `repair` with the check's name.

The job also answers `repair` for a conflict. GitHub reports the mergeable state as unknown until it
works out whether the head merges, and it works that out again after each push to the base branch.
The job merges while the state is unknown, because GitHub refuses a head that conflicts. GitHub can
also refuse a merge that another merge beat, or an App with no write permission. After a refusal,
the job reads the pull request again and answers from that reading, such as `repair` for a conflict
or `merged` for a merge that landed first. When the second reading still allows a merge, the job
answers `refused` with GitHub's message.

GitHub merges only while the pull request's head is the commit the merge names. So a push between
the read and the merge makes GitHub refuse it, and the job reads again and answers `stale` with the
new head. For a pull request already merged at every head in `heads`, the job answers `merged`, so a
merge that runs again, such as a new attempt after a restart left the first one `gone`, merges
nothing twice. When `stop` or the recipe's timeout aborts an attempt before its merge call, the job
sends no merge and the attempt fails. The job never aborts a merge call already sent, because then
nobody could tell whether GitHub merged.

## Where the job refuses to write

On a try, the job answers `blocked` with the reason `try` before any call to GitHub, so a try never
lands code. For a pull request in a repo outside the configuration's `repos`, the job answers
`blocked` the same way. For a repo the App is not installed on, or a pull request GitHub doesn't
hold, the job also answers `blocked`, with the reason.

## Touched

After a read, the job reports the pull request in `touched` in every answer, as
`github:pull_request:` with GitHub's own id, so the record joins the attempt to the pull request.
The `fn` worker copies `touched` into the attempt's reading. Keep the id GitHub's own, never the
pull request's number, because a number repeats across repos.

## The GitHub port

The job reaches GitHub through a port with two adapters: one on GitHub's REST API, and an in-memory
fake for the job's tests. The port also lists and closes a try's pull requests: the open pull
requests labelled `try` from branches under `try/<try id>/`. It lists only pull requests from
branches of the repo itself, never from a fork. It deletes each branch before it closes the pull
request, so after a failed delete the pull request stays open and the next list finds it again. It
also lists and deletes each branch under `try/<try id>/`, with or without a pull request, through
GitHub's matching-refs call.

The adapter acts as a GitHub App. For each call it signs a JWT with the App's private key, looks up
the App's installation on the call's repo, and mints that installation's token. It holds no token
between calls, so a key the owner rotates takes effect at the server's restart and a revoked
installation fails the next call. The server install resolves the private key while it parses its
configuration, and passes the plug-in the plain value and the `fetch` the adapter calls. Keep the
key and the JWT out of every error message: each error message holds only the method, the path and
the status.

## The server entry

A plug-in imports only libs and other plug-ins, so the server entry declares the shape it returns
from lib types, as [the JSONL sink and reporter](./jsonl-plugins.md#the-server-entry) do. When you
change the server's plug-in type, change this shape in the same pull request.

The server entry's `endTry` closes each of the try's pull requests and deletes its branch, then
deletes each branch of the try that has no pull request open, such as one whose pull request the
worker never opened. It works through the port. A close or a delete that fails stops the call, and
the try's remaining pull requests and branches stay until the server calls `endTry` again on its
next pass.

The plug-in's tests answer GitHub's REST calls from MSW handlers. The root test preload starts the
one MSW network of the test process, so a test anywhere in the repo that calls an outside host
without a handler fails.
