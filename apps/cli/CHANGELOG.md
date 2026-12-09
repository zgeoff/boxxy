# Changelog

## [0.4.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.4.0...@boxxy/cli@0.4.1) (2026-12-09)

### Features

- describe each feature as a map, on the new wringer
  ([#445](https://github.com/zgeoff/boxxy/issues/445))
  ([dea6df2](https://github.com/zgeoff/boxxy/commit/dea6df21611b06e77b777a07237162a9ce548c66))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.4.1
    - @boxxy/git-subprocess bumped to 0.4.1
    - @boxxy/model bumped to 0.4.1
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.4.1
    - @boxxy/dispatch bumped to 0.4.1
    - @boxxy/rules bumped to 0.4.1
    - @boxxy/server bumped to 0.4.1
    - @boxxy/store-sqlite bumped to 0.4.1
    - @boxxy/verifier-wringer bumped to 0.4.1

## [0.4.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.14...@boxxy/cli@0.4.0) (2026-12-08)

### ⚠ BREAKING CHANGES

- bump oxlint-config and reach git through an adapter
  ([#434](https://github.com/zgeoff/boxxy/issues/434))

### Code Refactoring

- bump oxlint-config and reach git through an adapter
  ([#434](https://github.com/zgeoff/boxxy/issues/434))
  ([d19bc45](https://github.com/zgeoff/boxxy/commit/d19bc45b21e435d766c0c5912555ddb3379e5207))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.4.0
    - @boxxy/git-subprocess bumped to 0.4.0
    - @boxxy/model bumped to 0.4.0
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.4.0
    - @boxxy/dispatch bumped to 0.4.0
    - @boxxy/rules bumped to 0.4.0
    - @boxxy/server bumped to 0.4.0
    - @boxxy/store-sqlite bumped to 0.4.0

## [0.3.14](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.13...@boxxy/cli@0.3.14) (2026-12-05)

### Features

- file a build's open item in the repo it names ([#433](https://github.com/zgeoff/boxxy/issues/433))
  ([c8e2be2](https://github.com/zgeoff/boxxy/commit/c8e2be2e625b39ddd0e77bb8bfc6a0d45d8b7902))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.14
    - @boxxy/model bumped to 0.3.14
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.14
    - @boxxy/dispatch bumped to 0.3.14
    - @boxxy/rules bumped to 0.3.14
    - @boxxy/server bumped to 0.3.14
    - @boxxy/store-sqlite bumped to 0.3.14

## [0.3.13](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.12...@boxxy/cli@0.3.13) (2026-12-02)

### Bug Fixes

- **closeout:** let triage leave the acceptance list to design
  ([#391](https://github.com/zgeoff/boxxy/issues/391))
  ([9c5989e](https://github.com/zgeoff/boxxy/commit/9c5989e278fb37bc4581bb05d05aa41ecc4d3011))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.13
    - @boxxy/model bumped to 0.3.13
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.13
    - @boxxy/dispatch bumped to 0.3.13
    - @boxxy/rules bumped to 0.3.13
    - @boxxy/server bumped to 0.3.13
    - @boxxy/store-sqlite bumped to 0.3.13

## [0.3.12](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.11...@boxxy/cli@0.3.12) (2026-12-02)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.12
    - @boxxy/model bumped to 0.3.12
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.12
    - @boxxy/dispatch bumped to 0.3.12
    - @boxxy/rules bumped to 0.3.12
    - @boxxy/server bumped to 0.3.12
    - @boxxy/store-sqlite bumped to 0.3.12

## [0.3.11](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.10...@boxxy/cli@0.3.11) (2026-12-01)

### Features

- **dispatch:** give a retry what the failed attempt left
  ([#377](https://github.com/zgeoff/boxxy/issues/377))
  ([f465cbe](https://github.com/zgeoff/boxxy/commit/f465cbe1ccce966727abdef51f34c525df28afa6))
- **dispatch:** save each attempt's transcript before cleanup forgets it
  ([#373](https://github.com/zgeoff/boxxy/issues/373))
  ([92bf3ce](https://github.com/zgeoff/boxxy/commit/92bf3ced3a7081641093be9d909e550b3e88b552))
- let a build cite a check that has not finished
  ([#379](https://github.com/zgeoff/boxxy/issues/379))
  ([4b5f9fc](https://github.com/zgeoff/boxxy/commit/4b5f9fc2372e5726a0eb70ed66320bdc4dc5ab48))

### Bug Fixes

- **cli:** point builders at test and live-check evidence only
  ([#367](https://github.com/zgeoff/boxxy/issues/367))
  ([5630a40](https://github.com/zgeoff/boxxy/commit/5630a403a0b8ce55a2df5e4e2a8d98cdda9247af))
- **contract:** name --limit and --after in the list usage lines
  ([#296](https://github.com/zgeoff/boxxy/issues/296))
  ([401ba8f](https://github.com/zgeoff/boxxy/commit/401ba8fa5c7c5a7e274c0863e7d75510e9a190ef))
- **model:** count the pull request of any build toward an ended item
  ([#366](https://github.com/zgeoff/boxxy/issues/366))
  ([b800217](https://github.com/zgeoff/boxxy/commit/b80021792aff7eb13f0f8d4cd235359daad3afb0))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.11
    - @boxxy/model bumped to 0.3.11
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.11
    - @boxxy/dispatch bumped to 0.3.11
    - @boxxy/rules bumped to 0.3.11
    - @boxxy/server bumped to 0.3.11
    - @boxxy/store-sqlite bumped to 0.3.11

## [0.3.10](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.9...@boxxy/cli@0.3.10) (2026-11-29)

### Features

- **dispatch:** record why a session ended, and iso runner times
  ([#332](https://github.com/zgeoff/boxxy/issues/332))
  ([fb2eac1](https://github.com/zgeoff/boxxy/commit/fb2eac18f514b8bf837bef15d06806a24739eacc))
- **server:** give item_get and item_list a short default view
  ([#330](https://github.com/zgeoff/boxxy/issues/330))
  ([b52bc09](https://github.com/zgeoff/boxxy/commit/b52bc090ba5e75c2890d031a9db946df81250305))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.10
    - @boxxy/model bumped to 0.3.10
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.10
    - @boxxy/dispatch bumped to 0.3.10
    - @boxxy/rules bumped to 0.3.10
    - @boxxy/server bumped to 0.3.10
    - @boxxy/store-sqlite bumped to 0.3.10

## [0.3.9](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.8...@boxxy/cli@0.3.9) (2026-11-29)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.9
    - @boxxy/model bumped to 0.3.9
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.9
    - @boxxy/dispatch bumped to 0.3.9
    - @boxxy/rules bumped to 0.3.9
    - @boxxy/server bumped to 0.3.9
    - @boxxy/store-sqlite bumped to 0.3.9

## [0.3.8](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.7...@boxxy/cli@0.3.8) (2026-11-28)

### Features

- **api:** return attempt summaries and add attempt get for the full row
  ([#315](https://github.com/zgeoff/boxxy/issues/315))
  ([dc30b65](https://github.com/zgeoff/boxxy/commit/dc30b65de0920b37706bcd756a06c71fd1af08df))
- **dispatch:** delete the attempt of a spawn refused for capacity
  ([#317](https://github.com/zgeoff/boxxy/issues/317))
  ([0363488](https://github.com/zgeoff/boxxy/commit/036348894af5a545706aa711044a642a74936526))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.8
    - @boxxy/model bumped to 0.3.8
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.8
    - @boxxy/dispatch bumped to 0.3.8
    - @boxxy/rules bumped to 0.3.8
    - @boxxy/server bumped to 0.3.8
    - @boxxy/store-sqlite bumped to 0.3.8

## [0.3.7](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.6...@boxxy/cli@0.3.7) (2026-11-28)

### Bug Fixes

- **verify:** flag only the features a change can reach
  ([#302](https://github.com/zgeoff/boxxy/issues/302))
  ([0b16994](https://github.com/zgeoff/boxxy/commit/0b1699489464d0507486dbb3516e1649da213a24))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.7
    - @boxxy/model bumped to 0.3.7
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.7
    - @boxxy/dispatch bumped to 0.3.7
    - @boxxy/rules bumped to 0.3.7
    - @boxxy/server bumped to 0.3.7
    - @boxxy/store-sqlite bumped to 0.3.7

## [0.3.6](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.5...@boxxy/cli@0.3.6) (2026-11-22)

### Features

- record check and verdict evidence from github ([#288](https://github.com/zgeoff/boxxy/issues/288))
  ([cc6eec2](https://github.com/zgeoff/boxxy/commit/cc6eec2de0b20f58439fa7b3b978561dc9c4949b))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.6
    - @boxxy/model bumped to 0.3.6
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.6
    - @boxxy/dispatch bumped to 0.3.6
    - @boxxy/rules bumped to 0.3.6
    - @boxxy/server bumped to 0.3.6
    - @boxxy/store-sqlite bumped to 0.3.6

## [0.3.5](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.4...@boxxy/cli@0.3.5) (2026-11-22)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.5
    - @boxxy/model bumped to 0.3.5
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.5
    - @boxxy/dispatch bumped to 0.3.5
    - @boxxy/rules bumped to 0.3.5
    - @boxxy/server bumped to 0.3.5
    - @boxxy/store-sqlite bumped to 0.3.5

## [0.3.4](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.3...@boxxy/cli@0.3.4) (2026-11-22)

### Features

- number each item with a short reference ([#279](https://github.com/zgeoff/boxxy/issues/279))
  ([a02557f](https://github.com/zgeoff/boxxy/commit/a02557f9b2e9655843ebe874e725ee414a8ea2f9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.4
    - @boxxy/model bumped to 0.3.4
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.4
    - @boxxy/dispatch bumped to 0.3.4
    - @boxxy/rules bumped to 0.3.4
    - @boxxy/server bumped to 0.3.4
    - @boxxy/store-sqlite bumped to 0.3.4

## [0.3.3](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.2...@boxxy/cli@0.3.3) (2026-11-20)

### Features

- wire owner sign-off into the merge job ([#226](https://github.com/zgeoff/boxxy/issues/226))
  ([22516cd](https://github.com/zgeoff/boxxy/commit/22516cd4f3b38f66ad26f01dc447087f6ce800e2))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.3
    - @boxxy/model bumped to 0.3.3
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.3
    - @boxxy/dispatch bumped to 0.3.3
    - @boxxy/rules bumped to 0.3.3
    - @boxxy/server bumped to 0.3.3
    - @boxxy/store-sqlite bumped to 0.3.3

## [0.3.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.1...@boxxy/cli@0.3.2) (2026-11-19)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.2
    - @boxxy/model bumped to 0.3.2
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.2
    - @boxxy/dispatch bumped to 0.3.2
    - @boxxy/rules bumped to 0.3.2
    - @boxxy/server bumped to 0.3.2
    - @boxxy/store-sqlite bumped to 0.3.2

## [0.3.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.3.0...@boxxy/cli@0.3.1) (2026-11-19)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.1
    - @boxxy/model bumped to 0.3.1
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.1
    - @boxxy/dispatch bumped to 0.3.1
    - @boxxy/rules bumped to 0.3.1
    - @boxxy/server bumped to 0.3.1
    - @boxxy/store-sqlite bumped to 0.3.1

## [0.3.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.12...@boxxy/cli@0.3.0) (2026-11-18)

### Features

- **rules:** add step gates, skips and criterion tags
  ([#183](https://github.com/zgeoff/boxxy/issues/183))
  ([bc4033f](https://github.com/zgeoff/boxxy/commit/bc4033f20dec573d0d3dad7a22eafa5887dc5087))
- **runner:** record each pause and resume, and notice a long pause
  ([#173](https://github.com/zgeoff/boxxy/issues/173))
  ([dc2d9c6](https://github.com/zgeoff/boxxy/commit/dc2d9c6eab4d67d8a9cc218e6d3d4e8645e94fb2))
- **ships:** add the ship watch and the shipped wait
  ([#185](https://github.com/zgeoff/boxxy/issues/185))
  ([75e3a90](https://github.com/zgeoff/boxxy/commit/75e3a905760d5b3932805090f3137a8bc052637f))

### Bug Fixes

- **dispatch:** record why atc refused a no-capacity attempt
  ([#176](https://github.com/zgeoff/boxxy/issues/176))
  ([f8f6607](https://github.com/zgeoff/boxxy/commit/f8f6607e19e05cb7a62b52875a57ef11d246849f))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.3.0
    - @boxxy/model bumped to 0.3.0
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.3.0
    - @boxxy/dispatch bumped to 0.3.0
    - @boxxy/rules bumped to 0.3.0
    - @boxxy/server bumped to 0.3.0
    - @boxxy/store-sqlite bumped to 0.3.0

## [0.2.12](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.11...@boxxy/cli@0.2.12) (2026-11-18)

### Bug Fixes

- **cli:** create .agents/skills when a workspace lacks it
  ([#156](https://github.com/zgeoff/boxxy/issues/156))
  ([ec07183](https://github.com/zgeoff/boxxy/commit/ec071839c94bdb2402df1a0fe7ac6e4bfb938db2))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.12
    - @boxxy/model bumped to 0.2.12
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.2.12
    - @boxxy/dispatch bumped to 0.2.12
    - @boxxy/rules bumped to 0.2.12
    - @boxxy/server bumped to 0.2.12
    - @boxxy/store-sqlite bumped to 0.2.12

## [0.2.11](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.10...@boxxy/cli@0.2.11) (2026-11-17)

### Bug Fixes

- **cli:** install skills into .agents/skills and keep committed skills
  ([#148](https://github.com/zgeoff/boxxy/issues/148))
  ([a9afeaf](https://github.com/zgeoff/boxxy/commit/a9afeaf9b6cba7deb9140f11a699ebb644790ca8))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.11
    - @boxxy/model bumped to 0.2.11
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.2.11
    - @boxxy/dispatch bumped to 0.2.11
    - @boxxy/rules bumped to 0.2.11
    - @boxxy/server bumped to 0.2.11
    - @boxxy/store-sqlite bumped to 0.2.11

## [0.2.10](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.9...@boxxy/cli@0.2.10) (2026-11-16)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.10
    - @boxxy/model bumped to 0.2.10
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.2.10
    - @boxxy/dispatch bumped to 0.2.10
    - @boxxy/rules bumped to 0.2.10
    - @boxxy/server bumped to 0.2.10
    - @boxxy/store-sqlite bumped to 0.2.10

## [0.2.9](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.8...@boxxy/cli@0.2.9) (2026-11-15)

### Features

- **verify:** add owner mcp journey and a prod target
  ([#123](https://github.com/zgeoff/boxxy/issues/123))
  ([2b6eb85](https://github.com/zgeoff/boxxy/commit/2b6eb8523aacc9ee8bd0175ca4454695a9146cde))
- **verify:** move to wringer 0.3 and add four journeys
  ([#117](https://github.com/zgeoff/boxxy/issues/117))
  ([274d32b](https://github.com/zgeoff/boxxy/commit/274d32b7a8a72dd4f6680620deba0e91edcc1d65))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.9
    - @boxxy/model bumped to 0.2.9
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.2.9
    - @boxxy/dispatch bumped to 0.2.9
    - @boxxy/rules bumped to 0.2.9
    - @boxxy/server bumped to 0.2.9
    - @boxxy/store-sqlite bumped to 0.2.9

## [0.2.8](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.7...@boxxy/cli@0.2.8) (2026-11-13)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.8
    - @boxxy/model bumped to 0.2.8
  - devDependencies
    - @boxxy/dispatch bumped to 0.2.8
    - @boxxy/rules bumped to 0.2.8
    - @boxxy/server bumped to 0.2.8
    - @boxxy/store-sqlite bumped to 0.2.8

## [0.2.7](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.6...@boxxy/cli@0.2.7) (2026-11-13)

### Features

- **auth:** move the mcp oauth server to @zgeoff/mcp-auth
  ([#103](https://github.com/zgeoff/boxxy/issues/103))
  ([889da8e](https://github.com/zgeoff/boxxy/commit/889da8ec9bfceeb239e225c255d244054d2a9bda))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.7
    - @boxxy/model bumped to 0.2.7
  - devDependencies
    - @boxxy/dispatch bumped to 0.2.7
    - @boxxy/rules bumped to 0.2.7
    - @boxxy/server bumped to 0.2.7
    - @boxxy/store-sqlite bumped to 0.2.7

## [0.2.6](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.5...@boxxy/cli@0.2.6) (2026-11-13)

### Features

- **cli:** name the evidence kind of a long log in the session guide
  ([ef764d7](https://github.com/zgeoff/boxxy/commit/ef764d7a3b408ba35b8ce333c512a16031d9a43d))
- **server:** let the notice session register itself
  ([97140bc](https://github.com/zgeoff/boxxy/commit/97140bc254b2c34adf5ebda91799991aa4cffcd1))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.6
    - @boxxy/model bumped to 0.2.6
  - devDependencies
    - @boxxy/dispatch bumped to 0.2.6
    - @boxxy/rules bumped to 0.2.6
    - @boxxy/server bumped to 0.2.6
    - @boxxy/store-sqlite bumped to 0.2.6

## [0.2.5](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.4...@boxxy/cli@0.2.5) (2026-11-13)

### Features

- **api:** let a session list and read the items of its repo
  ([c1ff07c](https://github.com/zgeoff/boxxy/commit/c1ff07c940a9b3554e454c973c246cf671b093ec))
- **cli:** name the item reads in the session guide and verify them
  ([3803e8b](https://github.com/zgeoff/boxxy/commit/3803e8b2c185509f5fd9c475d08ea681725598c8))
- **cli:** tell a session where its input is and how to cite evidence
  ([286934c](https://github.com/zgeoff/boxxy/commit/286934cafdee2b7344b75a8e5eca9e503f34410d))
- **server:** let the owner set and clear the security mark
  ([baa4439](https://github.com/zgeoff/boxxy/commit/baa4439a5d98eea4b177bf7e3d9b33db153627e8))

### Bug Fixes

- **cli:** keep the server-starting test helpers out of the tarball
  ([bcbf3ad](https://github.com/zgeoff/boxxy/commit/bcbf3ade494eb11ab513c57c45221310b40f57e2))

### Reverts

- restore the system-tests package
  ([3fa7e41](https://github.com/zgeoff/boxxy/commit/3fa7e41906f18190c0a813dce547ce66908194ab))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.5
    - @boxxy/model bumped to 0.2.5

## [0.2.4](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.3...@boxxy/cli@0.2.4) (2026-11-13)

### Features

- **dispatch:** file, list and release held items
  ([8b43b30](https://github.com/zgeoff/boxxy/commit/8b43b305c89d1f3dcced47779634441830f3f3fd))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.4
    - @boxxy/model bumped to 0.2.4

## [0.2.3](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.2...@boxxy/cli@0.2.3) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.3
    - @boxxy/model bumped to 0.2.3

## [0.2.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.1...@boxxy/cli@0.2.2) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.2
    - @boxxy/model bumped to 0.2.2

## [0.2.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.2.0...@boxxy/cli@0.2.1) (2026-11-12)

### Features

- **item:** add the item body and build the launch prompt from it
  ([#94](https://github.com/zgeoff/boxxy/issues/94))
  ([ad95f62](https://github.com/zgeoff/boxxy/commit/ad95f621adc62bec07a941c79cfbc8942fcbc2f1))
- **server:** serve the owner mcp tools on a public oauth door
  ([#91](https://github.com/zgeoff/boxxy/issues/91))
  ([ebacd1c](https://github.com/zgeoff/boxxy/commit/ebacd1c1f7d86567326a405ce273992faed3f046))
- **system-tests:** add the verify harness and three journeys
  ([#93](https://github.com/zgeoff/boxxy/issues/93))
  ([732cc7f](https://github.com/zgeoff/boxxy/commit/732cc7f7b920bc5bd09f86d7d2e353302734ee30))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.1
    - @boxxy/model bumped to 0.2.1

## [0.2.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.9...@boxxy/cli@0.2.0) (2026-11-12)

### Bug Fixes

- **cli:** check the skills folder just before each skill's copy
  ([b3364ec](https://github.com/zgeoff/boxxy/commit/b3364ec892da80c115e35e6469e560a24299b411))
- **cli:** keep the skills git from inheriting repository variables
  ([5d19e23](https://github.com/zgeoff/boxxy/commit/5d19e23216371126f1dcbdc544388ea5b4cf55e1))
- **cli:** read a help word that is a flag value as the value
  ([0e3af21](https://github.com/zgeoff/boxxy/commit/0e3af211b46c5ae6fc8f7b0db32a2d35f78d08f2))
- **cli:** refuse to install skills through a linked skills folder
  ([61efe00](https://github.com/zgeoff/boxxy/commit/61efe001d46a5733a56cddf9136a2b2a5da2f38c))
- **cli:** report a skill as missing when its copy fails
  ([b00ea48](https://github.com/zgeoff/boxxy/commit/b00ea481479d6a3949ad0ff268b8b7299d1f75c8))
- **cli:** tell a worker session how to close out
  ([7d397e2](https://github.com/zgeoff/boxxy/commit/7d397e2919e652d825e40f83cebb4ac55e0716b0))
- **contract:** drop the held bind answer that no server sends
  ([9dff204](https://github.com/zgeoff/boxxy/commit/9dff204ea202f6338ddd2f1b521693fa7ce2de76))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.2.0
    - @boxxy/model bumped to 0.2.0

## [0.1.9](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.8...@boxxy/cli@0.1.9) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.1.9
    - @boxxy/model bumped to 0.1.9

## [0.1.8](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.7...@boxxy/cli@0.1.8) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.1.8
    - @boxxy/model bumped to 0.1.8

## [0.1.7](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.6...@boxxy/cli@0.1.7) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.1.7
    - @boxxy/model bumped to 0.1.7

## [0.1.6](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.5...@boxxy/cli@0.1.6) (2026-11-12)

### Features

- **cli:** attach a compiled binary and the plug-in to each cli release
  ([681ac25](https://github.com/zgeoff/boxxy/commit/681ac25de671704c68171e3c0d5b9b140689d7ce))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.1.6
    - @boxxy/model bumped to 0.1.6

## [0.1.5](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.4...@boxxy/cli@0.1.5) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.1.5
    - @boxxy/model bumped to 0.1.5

## [0.1.4](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.3...@boxxy/cli@0.1.4) (2026-11-12)

### Bug Fixes

- **pepys:** ship test-utils and check each export has a packed file
  ([b68d4b3](https://github.com/zgeoff/boxxy/commit/b68d4b3b15c05dabdf6406217a9874de37d46ebc))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.1.4
    - @boxxy/model bumped to 0.1.4

## [0.1.3](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.1.0...@boxxy/cli@0.1.3) (2026-11-11)

### Features

- **cli:** add the boxxy commands and the two hooks
  ([098a1e8](https://github.com/zgeoff/boxxy/commit/098a1e809d8aaa193062767eaa85e4e07352df71))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/contract bumped to 0.1.3
    - @boxxy/model bumped to 0.1.3

## 0.1.0 (2026-11-05)

### Bug Fixes

- say that each package installs from npm ([#5](https://github.com/zgeoff/boxxy/issues/5))
  ([f17e773](https://github.com/zgeoff/boxxy/commit/f17e773d33fe5d95db89a9bcf4aaa471abeeabaa))
