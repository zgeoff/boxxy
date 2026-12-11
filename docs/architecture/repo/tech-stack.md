# Tech stack

boxxy runs on Bun and TypeScript. The same agents, shared skills and checks build every zgeoff repo,
such as atc and pepys, so boxxy uses the toolchain those repos share, and a fix to a shared file
reaches all of them. Before you add a dependency or change the repo's tooling, read the reason for
each choice below and what each repo setup file is for.

The choices and the alternatives they beat are in [Decision 0015](../../decisions/0015-stack.md).
The import pins that keep each library in one package are in [Layout](./layout.md), and publishing
is in [How boxxy ships](./release.md).

## Main choices

- **Bun runs the TypeScript source as it is,** with no build step. A published package therefore
  ships its source, and only its type declarations need a build
  ([package manifests](#typescript-and-package-manifests)).
- **The auth database and the store are each one SQLite file,** which only the auth adapter and the
  store adapter open, through Kysely on `bun:sqlite`.
- **The auth adapter's OAuth door runs on Elysia 2,** the HTTP server that `@zgeoff/mcp-auth` serves
  on, and the catalog pins its exact version.
- **[zgeoff/tools](https://github.com/zgeoff/tools) holds the files every zgeoff repo shares,** such
  as CI workflows, git hooks and check scripts, and its repo-sync workflow copies them in
  ([what repo-sync delivers](#what-repo-sync-delivers)).
- **The code splits into apps, modules, adapters, libs, deployed packages, plug-ins and examples,**
  and turbo boundaries and the `zgeoff/import-zones` lint rule enforce the split
  ([layout](./layout.md)).

## Packages

The root `workspaces.catalog` is the one list of external versions, each pinned exactly. In a
package's `package.json`, write `"catalog:"` for an external dependency and `"workspace:*"` for
another `@boxxy/*` package.

| Area                  | Packages                                                                          | Why                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Runtime               | Bun, at the `.bun-version`; `engines.node >=24`                                   | Bun runs the source with no build step; the npm that Node bundles does the publish                                            |
| Compiler              | `tsrs`                                                                            | a Rust port of the TypeScript 7 compiler; it typechecks and emits declarations                                                |
| TypeScript            | `typescript` 7                                                                    | the optional peer that Elysia resolves                                                                                        |
| Strict config         | `@tsconfig/strictest`                                                             | the strictest shared base                                                                                                     |
| Lint                  | `oxlint`, `@zgeoff/oxlint-config`, `tsrs`                                         | the shared rules, the import pins among them; `tsrs-lint`, which `tsrs` ships, runs the type-aware rules in fast mode         |
| Format                | `oxfmt`, `@zgeoff/oxfmt-config`, `@zgeoff/format-codemod`                         | the shared format; the codemod sets the blank lines between statements                                                        |
| Package boundaries    | `turbo`                                                                           | `turbo boundaries` fails a dependency between the wrong package kinds                                                         |
| OAuth server          | `@zgeoff/mcp-auth`                                                                | the OAuth door, passkey sign-in and service tokens of the owner's MCP endpoint                                                |
| HTTP server           | `elysia`, with its peers `typebox`, `exact-mirror` and `openapi-types`            | the peers are pinned in the catalog                                                                                           |
| Database              | `kysely` on `bun:sqlite` through `@zgeoff/kysely-bun-sqlite`, Kysely's `Migrator` | one local file, and migrations shipped in the package                                                                         |
| Validation            | `zod` 4                                                                           | every schema at a boundary                                                                                                    |
| API contract          | `@orpc/contract` 2, in the contract lib only; `@zgeoff/orpc-cli`                  | one contract that the server serves and that the CLI is generated from                                                        |
| Launch prompts        | `liquidjs`, in the prompt-template lib only                                       | a recipe's prompt is a Liquid template, and one lib sets the strict modes and allowed tags                                    |
| Agent sessions        | `@anthropic-ai/claude-agent-sdk`, in the SDK worker plug-in only                  | the design names it: it runs Claude Code with structured output, resumable sessions and per-model usage                       |
| Control flow          | `ts-pattern`, `tiny-invariant`                                                    | exhaustive branches on unions, and guards for states only a bug reaches                                                       |
| Tests                 | `bun test` through `@zgeoff/rig`, `@zgeoff/bun-test-extended`, `@zgeoff/testing`  | rig runs each kind of test in its own lane with its own limits; the shared matchers and test helpers                          |
| HTTP mocking          | `msw`, with its peer `@mswjs/interceptors`, through `@zgeoff/testing/fetch`       | a test answers an outside service's requests; the root test preload starts the one network, which fails an unanswered request |
| Git hooks and commits | `lefthook`, gitleaks, `@commitlint/cli`, `@zgeoff/commitlint-config`              | fix staged files, scan for secrets, and enforce Conventional Commits, which release-please reads                              |
| Repo checks           | `@zgeoff/chex`, `@zgeoff/diet`, `knip`, `@zgeoff/agent-hooks`                     | the test layout and docs checks; dead code; the skills an agent loads before an edit                                          |
| Verify                | `@wringer/core`, `@wringer/gunshi`, in `scripts/verify/` only                     | `bun verify`, which drives the example deployment on a local server and records a verdict per feature                         |

Return an expected failure as one variant of a union type, so boxxy needs no result library.

## Repo setup files

| File                                               | What it does                                                                                          |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `.bun-version`                                     | the Bun version CI and `packageManager` use                                                           |
| `bunfig.toml`                                      | Bun's install and test settings                                                                       |
| `tsconfig.base.json`, `tsconfig.json`              | the shared compiler options, and the root files' typecheck                                            |
| `turbo.json`                                       | the boundaries tags, and what each may depend on                                                      |
| `.oxlintrc.json`                                   | the lint rules, the import pins among them                                                            |
| `oxfmt.config.ts`, `.formatignore`                 | the formatter config, and the files the codemod skips                                                 |
| `lefthook.yml`                                     | the git hooks                                                                                         |
| `rig.config.ts`                                    | empty, so rig runs its built-in lanes; a lane that differs goes here                                  |
| `knip.json`                                        | the dead-code check's entries per workspace                                                           |
| `audit-ignores.json`                               | each ignored advisory, with its package, reason and expiry                                            |
| `review.json`                                      | the config of noslop, the review tool; it lists the synced files so noslop skips them                 |
| `release-please-config.json` and its manifest      | one release component per package ([one version](./release.md#one-version-for-every-package))         |
| `.claude/settings.json`, `.claude/skill-gate.json` | wire the agent hooks, and map file globs to the skills an agent loads before an edit                  |
| `.github/workflows/`                               | `main.yml` checks `main`, packs the packages and releases, and `repo-sync.yml` pulls the shared files |

- **`bunfig.toml`** installs with an isolated linker and saves exact versions. Its
  `minimumReleaseAge` refuses a version until it has been on npm for a set time, as a guard against
  a hijacked release. Renovate bumps a first-party package, such as `@zgeoff/rig`, as soon as it
  publishes, so `minimumReleaseAgeExcludes` lists every first-party package boxxy installs.
- **`lefthook.yml`** fixes the staged files and runs gitleaks before a commit, and commitlint on the
  message. Before a push it runs `prose` and `boundaries`, then the pre-push baseline that
  `@zgeoff/chex` ships, which `lefthook.yml` extends from `node_modules`. The baseline runs each job
  under the memory cap of `@zgeoff/diet`.

CI runs the shared checks in the `pr / checks` job of `pr.yml`, which repo-sync delivers. The
`BUN_CHECK_SCRIPTS` repo variable, set in GitHub, lists the root scripts the job runs:
`audit deadcode format:check lint:full typecheck boundaries check:test-layout prose test verify:lint`.
The job also runs each docs check that `check:docs` lists, as a separate step. The type-aware lint
and the dead-code check run only in CI, which keeps them off an agent's host, where memory may be
short. Locally, run `typecheck`, `lint` and `test`.

### What repo-sync delivers

repo-sync delivers the entries every repo takes, plus the opt-in entries boxxy's `repo-sync.yml`
lists in `include`:

- `.github/workflows/pr.yml`, whose `pr / checks` job the repo's GitHub ruleset requires;
- `.github/workflows/audit-fix.yml` and `.github/workflows/repo-sync-guard.yml`;
- `scripts/run-knip.sh`, for the dead-code check;
- the PR template, the issue templates, `.editorconfig` and `socket.yml`.

`repo-sync.yml` lists `memory-cap` in `skip`, because diet replaces that entry. The chex baseline
comes from the `@zgeoff/chex` package. repo-sync overwrites a synced file on the next sync, so
change it in zgeoff/tools. To set up a new repo, follow the one-time steps in the zgeoff/tools
[downstream repo setup runbook](https://github.com/zgeoff/tools/blob/main/docs/runbooks/downstream-repo-setup.md).

Repo-sync delivers `.claude/hooks/start.ts` through the `hook-start` entry of zgeoff/tools.
`.claude/settings.json` runs this stub before each edit and around each shell command, and the stub
hands each hook call to `@zgeoff/agent-hooks`. Edit boxxy's own gate rules in
`.claude/skill-gate.json`: the `skill-gate-rules` entry of zgeoff/tools lists boxxy in its `except`,
so repo-sync never overwrites that file.

## TypeScript and package manifests

boxxy uses no project references. Each package's `tsconfig.json` extends one root
`tsconfig.base.json`, which extends `@tsconfig/strictest`, emits nothing and resolves imports the
way a bundler does. A package's `typecheck` runs `tsrs --fast --noEmit`, and its `build` writes only
the declarations of `src`, without the tests, into `dist`.

Every package's `package.json` is written for publishing. Its `exports` point `types` at `dist` and
`default` at the TypeScript source. A workspace checkout has no `dist` until a build runs, so the
typechecker falls through to `default` and a sibling package typechecks against the source. A
published package carries the built `dist`, so a consumer reads the declarations. Only Bun can run a
published package, because Node refuses to strip types from a file under `node_modules`.
`engines.node` is the oldest Node version whose bundled npm can publish the package with trusted
publishing. Each package also ships its own README, license and the changelog release-please writes,
and sets `description`, `homepage` and `bugs`.
