# 0021: Server middleware names and checks each caller

Date: 2026-12-09

## Decision

Every call to the server runs through a list of middleware that the server install passes to `startServer`. A middleware is a function of the call and the rest of the chain. One that authenticates sets the call's caller. One that authorises refuses the call. Any of them may act on the answer, through ordinary boxxy calls.

- boxxy keeps no person, role or permission of its own. A caller is a name that a middleware sets, and it becomes `by` on each fact the call writes.
- The server refuses a call that leaves the chain with no caller, and records each refusal as a `call.refused` fact.
- Middleware lives in the server install and in plug-ins' `/server` entries, never in a deployment. A change to it is not versioned, and no draft can try it.
- Middleware reaches boxxy only through its calls, never through the store.

## Rejected alternatives

| Option                                          | Why not                                                                                       |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| an owner auth port that answers `owner` or not  | it knows one person, so every agent sends as the owner, and it has no place to refuse a call  |
| an auth port that names the caller, plus a hook | two ports for one job, and the hook needs its own rules for what it may do after a call       |
| roles and permissions in boxxy's core           | it binds one owner's idea of who may do what into a core that knows no person                 |

## Why

The owner's two uses both need to know who called: a go-ahead that only the owner may give, and an agent that must not act as the owner. boxxy's core knows only a caller's name, and each server install decides the rest in its own code. One chain of middleware does authentication, authorisation and any work after a call, so a server install that needs more than a check writes another middleware.
