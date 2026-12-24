<div align="center">
  <h1>@boxxy/cli</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/cli"><img src="https://img.shields.io/npm/v/@boxxy/cli" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/cli** builds and checks a deployment locally and calls the server for drafts, tries and
items.

## Install

Use Bun 1.5 or newer and Git.

```bash
bun add --dev @boxxy/cli
```

## Usage

Run `boxxy build` and `boxxy check` from the deployment's root. Both commands run without a server.

```console
$ boxxy check
{"version":"3f9c…","faults":[],"bindings":[]}
```

List server items with `boxxy item list`. To see each live item that waits on a message, run
`boxxy item watch --awaiting`. It prints one JSON line for each item already waiting, then one per
change until you press Ctrl-C. To hear about items that end, run `boxxy item watch --ended`, which
prints one JSON line for each item that ends, with its sequence. Add `--since N` to first print each
ending after sequence N, so a restart misses nothing. To read what an ended item ended with, run
`boxxy item get <key> --result`. For the shape of each line, see the
[flow replay doc](../../docs/architecture/work/flow-replay.md#watching-the-items-that-end). Add
`--human` for a readable line per event.

Before you manage the public door's passkeys, clients and grants with `boxxy auth`, read the
[access control doc](../../docs/architecture/system/access-control.md#managing-the-public-door). To
see the command groups, run `boxxy auth --help`. To see the commands in a group, add its name, as in
`boxxy auth client --help`.

## Features

- **[Local checks](../../docs/architecture/deployment/versions.md#admission-and-live-contracts):**
  Check a deployment before sending it to the server.
- **[Refusals](../../docs/architecture/overview.md#from-a-request-to-a-claim):** Look for a
  suggested command in `next`.

## Configuration

Set `BOXXY_URL` to the server's origin. For bearer authentication, set `BOXXY_TOKEN`. See the
[environment settings](./src/main.ts).

## Documentation

Read the [boxxy documentation](../../docs/README.md).
