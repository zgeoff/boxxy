# 0019: The server config scopes each credentialed agent

Date: 2026-11-19
Updated: 2026-12-10

## Decision

Some agent sessions need a credential that others must never hold, such as a review session's clone
token or a live check's prod credentials for one repo. Each session runs as an agent, and the worker
plug-in gives it the credentials of that agent's entry: a broker profile on a worker host, or an
environment in `worker-agent-sdk`'s configuration. Set where each such agent may run in the server
config. Pick the agent a step uses in the deployment, through the settings of the step's recipe.

- The server config lists each agent whose entry holds a credential, with the steps it may
  run and, optionally, the repos. With no repos, the agent may run in any repo.
- An agent that the server config doesn't list may run any step in any repo. The operator therefore
  keeps every credential in a listed agent's entry, because boxxy can't read what an entry holds.
- The server config can require that every recipe for a step names an agent listed for that step.
  A review step can set it, so every review runs on a read-only review agent.
- An agent that checks a live system lists one step and one repo, and its entry holds only that
  repo's credentials.
- The server refuses a deployment that would run a listed agent outside its steps or repos. The
  worker plug-in checks the same scope before each start, so a server config change after the claim
  can't move a credential either.

## Rejected alternatives

| Option                                                          | Why not                                                                                                              |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| the grant in the deployment, such as a field on a repo's entry  | anyone who merges a deployment pull request could grant prod credentials, and a merge reaches the server with no deploy |
| one live agent that holds every repo's prod credentials         | each live session would hold keys to systems its item never touches                                                  |
| a second list for live agents, beside the list of review agents | two lists with two checks, for one rule, can come to disagree                                                        |
| a credential made for each item                                 | it needs a service that issues credentials, and a way to say what each prod system's credential may do               |

## Why

The deployment repo changes by pull request and reaches the server with no server deploy. The
server config changes only when the server deploys. A grant in the server config therefore needs a
deploy. The choice of which agent a step uses stays in the deployment, where the deployment check
refuses a pull request that would run an agent outside its scope.

## Changes

- 2026-12-08: the scope lists steps, where it listed phases, and the deployment took the place of
  the rules file. An agent's entry is a broker profile or a worker plug-in's environment. The
  choice is unchanged.
- 2026-12-10: a try writes to the real repo on try branches, so a try's agent has no scope of its
  own.
