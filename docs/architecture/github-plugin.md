# The GitHub plug-in

`@boxxy/github` merges a pull request for a flow. It declares one step, `merge`, and one function,
`merge-job`, that the server hosts. The job carries no rule about when a merge is wanted: the flow
decides which heads and checks must hold, and puts them in the step's input. The job then applies
one rule to what GitHub reports, so it merges only when the pull request's current head equals every
head in `heads` and every required check is green at that head. An agent never decides a merge.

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
and their values are declared in [`merge.ts`](../../plugins/github/src/merge.ts). Read
[the plug-ins design](../design/boxxy/plugins.md#github) for the end of a try, which is not built
yet.

## The merge rule

The job answers on one reading of the pull request. When the head is not every head in `heads`, the
reading skips the checks and the job answers `stale`, so a failed check read never hides a stale
head. The job never waits for a check, so a required check that is pending, has no run at the head,
or ended neither green nor red answers `stalled` with the names. To run the merge again, list
`stalled` in the recipe's `again`, and each run spends one of the recipe's `attempts`. A wait inside
the job would run past the recipe's timeout, and dispatch settles a timed-out attempt with no
outcome.

The required checks are the input's `checks` together with the checks the base branch requires, from
its rulesets and its classic protection. The job reads a `neutral` or `skipped` run as green, as
GitHub does. When more than one source reports a check's name, such as two Apps, or a check run and
a commit status, the worst state counts, so a green result never hides a red or pending one. A red
check answers `repair` with its name.

A conflict also answers `repair`. GitHub reports the mergeable state as unknown until it has worked
out whether the head merges, which it does again after each push to the base branch, and the job
merges anyway, because GitHub refuses a head that conflicts. GitHub can also refuse a merge that
another merge beat, or an App with no write permission. After a refusal, the job reads the pull
request again and answers from that reading, such as `repair` for a conflict or `merged` for a merge
that landed first. When the second reading still allows a merge, the job answers `refused` with
GitHub's message.

GitHub merges only while the pull request's head is the commit the merge names. So a push between
the read and the merge makes GitHub refuse it, and the job reads again and answers `stale` with the
new head. A pull request already merged at every head in `heads` answers `merged`, so a merge that
runs again, such as a new attempt after a restart left the first one `gone`, merges nothing twice.
When `stop` or the recipe's timeout aborts an attempt before its merge call, the job sends no merge
and the attempt fails. The job never aborts a merge call already sent, because then nobody could
tell whether GitHub merged.

## Where the job refuses to write

A try answers `blocked` with the reason `try` before any call to GitHub, so a try never lands code.
A pull request in a repo outside the configuration's `repos` answers `blocked` the same way. A repo
the App is not installed on, or a pull request GitHub doesn't hold, also answers `blocked`, with the
reason.

## Touched

Every answer after a read reports the pull request in `touched` as `github:pull_request:` with
GitHub's own id, so the record joins the attempt to the pull request. The `fn` worker copies
`touched` into the attempt's reading. Keep the id GitHub's own, never the pull request's number,
because a number repeats across repos.

## The GitHub port

The job reaches GitHub through a port with two adapters: one on GitHub's REST API, and an in-memory
fake for the job's tests. The port also lists and closes a try's pull requests, which the end of a
try will call. It lists only pull requests from branches of the repo itself, never from a fork. It
deletes each branch before it closes the pull request, so after a failed delete the pull request
stays open and the next list finds it again.

The adapter acts as a GitHub App. For each call it signs a JWT with the App's private key, looks up
the App's installation on the call's repo, and mints that installation's token. It holds no token
between calls, so a key the owner rotates takes effect at the server's restart and a revoked
installation fails the next call. The server install resolves the private key while it parses its
configuration, and passes the plug-in the plain value and the `fetch` the adapter calls. Keep the
key and the JWT out of every error message: each error names the method, the path and the status
only.

## The server entry

A plug-in imports only libs and other plug-ins, so the server entry declares the shape it returns
from lib types, as [the JSONL sink and reporter](./jsonl-plugins.md#the-server-entry) do. When you
change the server's plug-in type, change this shape in the same pull request.

The plug-in's tests answer GitHub's REST calls from MSW handlers. The root test preload starts the
one MSW network of the test process, so a test anywhere in the repo that calls an outside host
without a handler fails.
