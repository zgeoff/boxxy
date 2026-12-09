# boxxy's architecture

These docs describe the parts of boxxy that are built. boxxy is being rebuilt to the
[boxxy design](../design/boxxy/README.md), and each part moves from the design into a doc here once
its code is on `main`. Start with the part you're changing, and read the repo docs before you add a
package.

## The data

A fact says one thing that happened to an item, a run, an attempt or a deployment version. Read
[the facts](./facts.md) for the fact types, their published schemas, and the rules that keep a
consumer on an older version working. Read the [record design](../design/boxxy/record.md) for the
stream of facts and its delivery to consumers.

## The API

Every command a person or an agent runs is one procedure in boxxy's API contract. Read
[the API contract](./contract.md) for how procedures are named, what each one's effect means, and
the errors a call can answer.

## Declarations

A deployment and a plug-in declare their steps, workers, recipes, functions, processes, flows, item
types and sources with the kit, and a deployment declares its limits and pools with it too. Read
[the kit](./kit.md) for what the types refuse, and how a recipe runs a function or a process.

## The repo

- [Layout](./repo/layout.md) covers the packages, which package may import which, and where a file
  goes.
- [Tech stack](./repo/tech-stack.md) covers the libraries and the repo's setup files.
- [How boxxy ships](./repo/release.md) covers the npm release of every `@boxxy/*` package at one
  version.
- [Verify maps](./repo/verify-maps.md) covers what a verify verdict proves.
