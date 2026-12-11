# The CLI

`boxxy` is the command a person or an agent runs in a deployment's repo. Each command is one
procedure of boxxy's API contract, so the CLI, the MCP tools and the server share every input,
output and error. The server serves no MCP tool for a procedure whose tool description is `null`, as
[the API contract](./contract.md#tool-names-and-descriptions) says. The CLI adds only what the
server can't do: it reads the deployment's working tree. `boxxy build` and `boxxy check` run on that
tree without a server. Every other command calls the server through the contract's client.

The working tree is the folder the command runs in, which holds the deployment's source files.

Read [the API contract](./contract.md) for the procedures, their effects and their declared errors,
[versions and the evaluator](./versions.md) for the build, the bundle and the hashes, and
[the kit](./kit.md#the-check) for the check and its faults. The commands that call the server are
designed in [developing a deployment](../design/boxxy/dev-loop.md#commands).

## The command tree

`@zgeoff/orpc-cli` generates one command per procedure from the contract, with flags from the input
schema. The CLI's config hides four generated commands, and a hand-written command replaces each
one, because each one reads the working tree: `build`, `check`, `plan` and `draft put`.

The config also renames `boxxy plan` and `boxxy why` to words shorter than their procedures' paths.
`@zgeoff/orpc-cli` refuses a word that is both a command and a group of commands, so `try.file`
keeps its generated name, `boxxy try file`. The CLI runs `boxxy try` with any words but `get` or
`file` after it as `boxxy try file`.

`apps/cli/cli.json` holds the command tree, so a pull request that changes a command shows the
change in its diff. It holds each generated command's usage line, flags and output schema. For the
four hand-written commands, `@zgeoff/orpc-cli` records only the usage line, so a change to their
output shows in [the contract's snapshot](./contract.md#the-snapshot). After you change the contract
or the CLI's config, run `bun run render:cli` to write the file again.
`scripts/cli/write-cli-snapshot.test.ts` fails when the committed file differs from the tree.

`--human` prints the whole result for a person to read. For `boxxy plan`, it prints the wanted runs
the working tree changes, before and after, then each other list of the plan that holds anything:
changed verdicts, runs under a key the flow never reads, inputs that differ, and evaluations that
threw.

`boxxy history pull <item>` prints the item and its history as one line of JSON, the shape
`loadHistory` reads. Redirect it into the fixture file, such as
`boxxy history pull item-412 > fixtures/item-412.json`.

### The try comparison

`boxxy try` prints the filed try as one line of JSON. `boxxy try get <try>` is the generated command
of `try.get`, so it takes `--input` as every generated command does. In place of the generated line,
the CLI prints one JSON line per part of what `try.get` answers, each with a `kind`:

1. `filed`: what `try.file` filed;
2. `settled`: one line per run the try item settled, each followed by a `compared` line with the
   past run under the same key, when the past item settled that key;
3. `state`: whether the try item is live, and its verdict.

`--human` prints the whole answer for a person to read instead.

## The working tree

The CLI reads the files that `git ls-files --cached --others --exclude-standard` lists under the
working tree, so a file that git ignores, such as a local secret, never reaches the server. It
leaves out every symlink, files and folders whose names start with a dot, and every `node_modules`
folder. Outside a git repo, nothing is ignored, and the CLI reads every other file under the working
tree. `plan` and `draft put` send those files to the server as text. The build's hash covers only
the bundle, so a file that the deployment never imports leaves `boxxy build`'s hash as it is.

The server bundles the plug-ins listed in its install. The CLI has no install, so it treats each
package in the deployment's `dependencies` that resolves from the working tree as a plug-in the
deployment may import. A deployment that imports a dependency that isn't a plug-in builds locally,
and the server's put refuses it.

## The local check

`boxxy check` builds the working tree, loads the bundle once in the CLI's own process, and runs the
kit's check on it. The bundle is the deployment's own code on the owner's machine, so the CLI needs
no evaluator process. The check returns every fault at once, and the command exits with 1 when it
finds any. It lists every report and fact binding of the flows as the deployment declares them, so a
fault elsewhere leaves the bindings in the output.

The local check skips the two comparisons that need a server:

- It passes no live version, so it finds no narrowing of a step's outcomes or a flow's `receives`.
- It treats each worker, function, process and reporter that the deployment's own plug-ins declare
  as installed. A recipe that runs a function no plug-in declares is still `unknown-function`.

The server's put applies both comparisons, and it also refuses a recipe's deployment file that the
source lacks, which the local check doesn't look for.

The check's `version` is the build's hash, the same hash `boxxy build` prints. A version's hash also
covers the deployment files, so the server's version hash differs from it.

## Errors

A declared error goes to stderr as `{ "error": { "code", "message", "next", "family" } }`, with
`file` and `line` when the error points at a line of the deployment. Each family has its own exit
code:

| Family        | Exit code |
| ------------- | --------- |
| `refused`     | 1         |
| `usage`       | 2         |
| `unavailable` | 3         |
| `bug`         | 4         |

`@zgeoff/orpc-cli` exits with 1 for every declared error, and nests `next` and the family in the
error's data, so the CLI rewrites each declared error's line and its exit code. A failure that no
procedure declares, such as a refused flag or a server that doesn't answer, keeps the generator's
own line, `{ "error": { "kind", "message" } }`, and its exit code. When the build fails,
`boxxy build` refuses with the declared `build_failed`, whose `next` is `boxxy check`. `boxxy check`
refuses nothing for a failed build: it lists the failure as a `build-failed` fault, with every other
fault it finds.

## The server

The CLI calls the server at the origin in `BOXXY_URL`, under the path `/rpc`. A command that calls
the server refuses with a `usage` failure when `BOXXY_URL` is unset, and `build` and `check` never
read it. When `BOXXY_TOKEN` is set, the CLI sends it as a bearer token in the `Authorization`
header, so the server's authentication middleware can name the caller. When it is unset, the CLI
sends no `Authorization` header.

Only `build` and `check` parse the deployment's `package.json`, to find its plug-ins. `plan` and
`draft put` send the file as text, so a manifest that isn't valid JSON leaves help and the server
commands working.

The CLI's tests call a stand-in server that implements the procedures each test needs from the
contract. Only an app imports `@orpc/server`, the library that serves the contract.
