# Changelog

## [0.16.2](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.16.1...@boxxy/server@0.16.2) (2027-01-02)


### Miscellaneous Chores

* **@boxxy/server:** Synchronize boxxy versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @boxxy/auth-oauth bumped to 0.16.2
    * @boxxy/auth-token bumped to 0.16.2
    * @boxxy/bundler-bun bumped to 0.16.2
    * @boxxy/contract bumped to 0.16.2
    * @boxxy/dispatch bumped to 0.16.2
    * @boxxy/engine bumped to 0.16.2
    * @boxxy/evaluator-subprocess bumped to 0.16.2
    * @boxxy/kit bumped to 0.16.2
    * @boxxy/model bumped to 0.16.2
    * @boxxy/store-sqlite bumped to 0.16.2
    * @boxxy/versions bumped to 0.16.2

## [0.16.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.16.0...@boxxy/server@0.16.1) (2026-12-28)

### Features

- **dispatch:** carry on the same session after a not-now return
  ([#677](https://github.com/zgeoff/boxxy/issues/677))
  ([96ea3a5](https://github.com/zgeoff/boxxy/commit/96ea3a5c82dc5e7f5ae8f4c1da0ee32865f9c0a9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.16.1
    - @boxxy/auth-token bumped to 0.16.1
    - @boxxy/bundler-bun bumped to 0.16.1
    - @boxxy/contract bumped to 0.16.1
    - @boxxy/dispatch bumped to 0.16.1
    - @boxxy/engine bumped to 0.16.1
    - @boxxy/evaluator-subprocess bumped to 0.16.1
    - @boxxy/kit bumped to 0.16.1
    - @boxxy/model bumped to 0.16.1
    - @boxxy/store-sqlite bumped to 0.16.1
    - @boxxy/versions bumped to 0.16.1

## [0.16.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.15.1...@boxxy/server@0.16.0) (2026-12-28)

### ⚠ BREAKING CHANGES

- the `usage-limit` and `host-unavailable` readings are now `{ kind: 'not-now', reason, usage }`,
  and the `capacity` and `host-unavailable` causes of a refused start are now `not-now`. A plug-in
  gives them only for a condition of its host or account that stops every run alike. The
  `attempt.returned` fact holds `not-now` or `lost` as its reason, and a new `detail`. `item.why`
  gains `returnedDetail` on each run.

### Features

- let a worker answer not-now without spending a budget
  ([#671](https://github.com/zgeoff/boxxy/issues/671))
  ([0aa3ef7](https://github.com/zgeoff/boxxy/commit/0aa3ef79e2859db9e3e7cec78ec639b83a6194a0))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.16.0
    - @boxxy/auth-token bumped to 0.16.0
    - @boxxy/bundler-bun bumped to 0.16.0
    - @boxxy/contract bumped to 0.16.0
    - @boxxy/dispatch bumped to 0.16.0
    - @boxxy/engine bumped to 0.16.0
    - @boxxy/evaluator-subprocess bumped to 0.16.0
    - @boxxy/kit bumped to 0.16.0
    - @boxxy/model bumped to 0.16.0
    - @boxxy/store-sqlite bumped to 0.16.0
    - @boxxy/versions bumped to 0.16.0

## [0.15.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.15.0...@boxxy/server@0.15.1) (2026-12-25)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.15.1
    - @boxxy/auth-token bumped to 0.15.1
    - @boxxy/bundler-bun bumped to 0.15.1
    - @boxxy/contract bumped to 0.15.1
    - @boxxy/dispatch bumped to 0.15.1
    - @boxxy/engine bumped to 0.15.1
    - @boxxy/evaluator-subprocess bumped to 0.15.1
    - @boxxy/kit bumped to 0.15.1
    - @boxxy/model bumped to 0.15.1
    - @boxxy/store-sqlite bumped to 0.15.1
    - @boxxy/versions bumped to 0.15.1

## [0.15.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.9...@boxxy/server@0.15.0) (2026-12-24)

### ⚠ BREAKING CHANGES

- **auth:** group sign-in by client, grant and passkey
  ([#651](https://github.com/zgeoff/boxxy/issues/651))

### Features

- **auth:** group sign-in by client, grant and passkey
  ([#651](https://github.com/zgeoff/boxxy/issues/651))
  ([4c9f7d6](https://github.com/zgeoff/boxxy/commit/4c9f7d6aad3768caddaa1e5d31ba829c10114073))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.15.0
    - @boxxy/auth-token bumped to 0.15.0
    - @boxxy/bundler-bun bumped to 0.15.0
    - @boxxy/contract bumped to 0.15.0
    - @boxxy/dispatch bumped to 0.15.0
    - @boxxy/engine bumped to 0.15.0
    - @boxxy/evaluator-subprocess bumped to 0.15.0
    - @boxxy/kit bumped to 0.15.0
    - @boxxy/model bumped to 0.15.0
    - @boxxy/store-sqlite bumped to 0.15.0
    - @boxxy/versions bumped to 0.15.0

## [0.14.9](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.8...@boxxy/server@0.14.9) (2026-12-24)

### Bug Fixes

- **server:** keep quiet mcp listen streams open
  ([#658](https://github.com/zgeoff/boxxy/issues/658))
  ([a0f4ecd](https://github.com/zgeoff/boxxy/commit/a0f4ecdb96ccb9707448647128f3b8117b74740b))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.9
    - @boxxy/auth-token bumped to 0.14.9
    - @boxxy/bundler-bun bumped to 0.14.9
    - @boxxy/contract bumped to 0.14.9
    - @boxxy/dispatch bumped to 0.14.9
    - @boxxy/engine bumped to 0.14.9
    - @boxxy/evaluator-subprocess bumped to 0.14.9
    - @boxxy/kit bumped to 0.14.9
    - @boxxy/model bumped to 0.14.9
    - @boxxy/store-sqlite bumped to 0.14.9
    - @boxxy/versions bumped to 0.14.9

## [0.14.8](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.7...@boxxy/server@0.14.8) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.8
    - @boxxy/auth-token bumped to 0.14.8
    - @boxxy/bundler-bun bumped to 0.14.8
    - @boxxy/contract bumped to 0.14.8
    - @boxxy/dispatch bumped to 0.14.8
    - @boxxy/engine bumped to 0.14.8
    - @boxxy/evaluator-subprocess bumped to 0.14.8
    - @boxxy/kit bumped to 0.14.8
    - @boxxy/model bumped to 0.14.8
    - @boxxy/store-sqlite bumped to 0.14.8
    - @boxxy/versions bumped to 0.14.8

## [0.14.7](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.6...@boxxy/server@0.14.7) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.7
    - @boxxy/auth-token bumped to 0.14.7
    - @boxxy/bundler-bun bumped to 0.14.7
    - @boxxy/contract bumped to 0.14.7
    - @boxxy/dispatch bumped to 0.14.7
    - @boxxy/engine bumped to 0.14.7
    - @boxxy/evaluator-subprocess bumped to 0.14.7
    - @boxxy/kit bumped to 0.14.7
    - @boxxy/model bumped to 0.14.7
    - @boxxy/store-sqlite bumped to 0.14.7
    - @boxxy/versions bumped to 0.14.7

## [0.14.6](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.5...@boxxy/server@0.14.6) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.6
    - @boxxy/auth-token bumped to 0.14.6
    - @boxxy/bundler-bun bumped to 0.14.6
    - @boxxy/contract bumped to 0.14.6
    - @boxxy/dispatch bumped to 0.14.6
    - @boxxy/engine bumped to 0.14.6
    - @boxxy/evaluator-subprocess bumped to 0.14.6
    - @boxxy/kit bumped to 0.14.6
    - @boxxy/model bumped to 0.14.6
    - @boxxy/store-sqlite bumped to 0.14.6
    - @boxxy/versions bumped to 0.14.6

## [0.14.5](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.4...@boxxy/server@0.14.5) (2026-12-23)

### Bug Fixes

- **dispatch:** count a field's default as its value
  ([#638](https://github.com/zgeoff/boxxy/issues/638))
  ([72c40ad](https://github.com/zgeoff/boxxy/commit/72c40ad1791f5474642c2c0679acb0612ddf8baa))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.5
    - @boxxy/auth-token bumped to 0.14.5
    - @boxxy/bundler-bun bumped to 0.14.5
    - @boxxy/contract bumped to 0.14.5
    - @boxxy/dispatch bumped to 0.14.5
    - @boxxy/engine bumped to 0.14.5
    - @boxxy/evaluator-subprocess bumped to 0.14.5
    - @boxxy/kit bumped to 0.14.5
    - @boxxy/model bumped to 0.14.5
    - @boxxy/store-sqlite bumped to 0.14.5
    - @boxxy/versions bumped to 0.14.5

## [0.14.4](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.3...@boxxy/server@0.14.4) (2026-12-23)

### Bug Fixes

- **server:** let a new reporter pass facts of removed versions
  ([#640](https://github.com/zgeoff/boxxy/issues/640))
  ([5474fa3](https://github.com/zgeoff/boxxy/commit/5474fa37bfa0815d613b0a87cb67c4039bc156e5))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.4
    - @boxxy/auth-token bumped to 0.14.4
    - @boxxy/bundler-bun bumped to 0.14.4
    - @boxxy/contract bumped to 0.14.4
    - @boxxy/dispatch bumped to 0.14.4
    - @boxxy/engine bumped to 0.14.4
    - @boxxy/evaluator-subprocess bumped to 0.14.4
    - @boxxy/kit bumped to 0.14.4
    - @boxxy/model bumped to 0.14.4
    - @boxxy/store-sqlite bumped to 0.14.4
    - @boxxy/versions bumped to 0.14.4

## [0.14.3](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.2...@boxxy/server@0.14.3) (2026-12-23)

### Bug Fixes

- **server:** keep one item or worker from holding up dispatch
  ([#637](https://github.com/zgeoff/boxxy/issues/637))
  ([3b4fd37](https://github.com/zgeoff/boxxy/commit/3b4fd375bb63c6893ab3cca7d2765c8aea93d8fd))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.3
    - @boxxy/auth-token bumped to 0.14.3
    - @boxxy/bundler-bun bumped to 0.14.3
    - @boxxy/contract bumped to 0.14.3
    - @boxxy/dispatch bumped to 0.14.3
    - @boxxy/engine bumped to 0.14.3
    - @boxxy/evaluator-subprocess bumped to 0.14.3
    - @boxxy/kit bumped to 0.14.3
    - @boxxy/model bumped to 0.14.3
    - @boxxy/store-sqlite bumped to 0.14.3
    - @boxxy/versions bumped to 0.14.3

## [0.14.2](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.1...@boxxy/server@0.14.2) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.2
    - @boxxy/auth-token bumped to 0.14.2
    - @boxxy/bundler-bun bumped to 0.14.2
    - @boxxy/contract bumped to 0.14.2
    - @boxxy/dispatch bumped to 0.14.2
    - @boxxy/engine bumped to 0.14.2
    - @boxxy/evaluator-subprocess bumped to 0.14.2
    - @boxxy/kit bumped to 0.14.2
    - @boxxy/model bumped to 0.14.2
    - @boxxy/store-sqlite bumped to 0.14.2
    - @boxxy/versions bumped to 0.14.2

## [0.14.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.14.0...@boxxy/server@0.14.1) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.1
    - @boxxy/auth-token bumped to 0.14.1
    - @boxxy/bundler-bun bumped to 0.14.1
    - @boxxy/contract bumped to 0.14.1
    - @boxxy/dispatch bumped to 0.14.1
    - @boxxy/engine bumped to 0.14.1
    - @boxxy/evaluator-subprocess bumped to 0.14.1
    - @boxxy/kit bumped to 0.14.1
    - @boxxy/model bumped to 0.14.1
    - @boxxy/store-sqlite bumped to 0.14.1
    - @boxxy/versions bumped to 0.14.1

## [0.14.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.13.4...@boxxy/server@0.14.0) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.14.0
    - @boxxy/auth-token bumped to 0.14.0
    - @boxxy/bundler-bun bumped to 0.14.0
    - @boxxy/contract bumped to 0.14.0
    - @boxxy/dispatch bumped to 0.14.0
    - @boxxy/engine bumped to 0.14.0
    - @boxxy/evaluator-subprocess bumped to 0.14.0
    - @boxxy/kit bumped to 0.14.0
    - @boxxy/model bumped to 0.14.0
    - @boxxy/store-sqlite bumped to 0.14.0
    - @boxxy/versions bumped to 0.14.0

## [0.13.4](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.13.3...@boxxy/server@0.13.4) (2026-12-23)

### Performance Improvements

- **store:** stop each dispatch pass from scanning every item
  ([#622](https://github.com/zgeoff/boxxy/issues/622))
  ([a006165](https://github.com/zgeoff/boxxy/commit/a0061650ce1e0c7315d4c29b9d621a2aa2338912))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.13.4
    - @boxxy/auth-token bumped to 0.13.4
    - @boxxy/bundler-bun bumped to 0.13.4
    - @boxxy/contract bumped to 0.13.4
    - @boxxy/dispatch bumped to 0.13.4
    - @boxxy/engine bumped to 0.13.4
    - @boxxy/evaluator-subprocess bumped to 0.13.4
    - @boxxy/kit bumped to 0.13.4
    - @boxxy/model bumped to 0.13.4
    - @boxxy/store-sqlite bumped to 0.13.4
    - @boxxy/versions bumped to 0.13.4

## [0.13.3](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.13.2...@boxxy/server@0.13.3) (2026-12-22)

### Bug Fixes

- **server:** refuse an unknown procedure with an rpc error
  ([#619](https://github.com/zgeoff/boxxy/issues/619))
  ([b73a34d](https://github.com/zgeoff/boxxy/commit/b73a34df54d83e090b0abc8d2a4a53bb2d1ff1f6))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.13.3
    - @boxxy/auth-token bumped to 0.13.3
    - @boxxy/bundler-bun bumped to 0.13.3
    - @boxxy/contract bumped to 0.13.3
    - @boxxy/dispatch bumped to 0.13.3
    - @boxxy/engine bumped to 0.13.3
    - @boxxy/evaluator-subprocess bumped to 0.13.3
    - @boxxy/kit bumped to 0.13.3
    - @boxxy/model bumped to 0.13.3
    - @boxxy/store-sqlite bumped to 0.13.3
    - @boxxy/versions bumped to 0.13.3

## [0.13.2](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.13.1...@boxxy/server@0.13.2) (2026-12-21)

### Bug Fixes

- keep deployment versions across a server restart
  ([#582](https://github.com/zgeoff/boxxy/issues/582))
  ([9e419ce](https://github.com/zgeoff/boxxy/commit/9e419cef7ec15abdc232b1d222825008e6cf0713))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.13.2
    - @boxxy/auth-token bumped to 0.13.2
    - @boxxy/bundler-bun bumped to 0.13.2
    - @boxxy/contract bumped to 0.13.2
    - @boxxy/dispatch bumped to 0.13.2
    - @boxxy/engine bumped to 0.13.2
    - @boxxy/evaluator-subprocess bumped to 0.13.2
    - @boxxy/kit bumped to 0.13.2
    - @boxxy/model bumped to 0.13.2
    - @boxxy/store-sqlite bumped to 0.13.2
    - @boxxy/versions bumped to 0.13.2

## [0.13.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.13.0...@boxxy/server@0.13.1) (2026-12-20)

### Features

- let a message be a union, and watch and read ended items
  ([#594](https://github.com/zgeoff/boxxy/issues/594))
  ([10d162f](https://github.com/zgeoff/boxxy/commit/10d162f4512d190a207d01dac1c4767573493cad))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.13.1
    - @boxxy/auth-token bumped to 0.13.1
    - @boxxy/bundler-bun bumped to 0.13.1
    - @boxxy/contract bumped to 0.13.1
    - @boxxy/dispatch bumped to 0.13.1
    - @boxxy/engine bumped to 0.13.1
    - @boxxy/evaluator-subprocess bumped to 0.13.1
    - @boxxy/kit bumped to 0.13.1
    - @boxxy/model bumped to 0.13.1
    - @boxxy/store-sqlite bumped to 0.13.1
    - @boxxy/versions bumped to 0.13.1

## [0.13.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.12.1...@boxxy/server@0.13.0) (2026-12-19)

### ⚠ BREAKING CHANGES

- show each awaited message's schema and report in item.why

### Features

- **contract:** list the live version's item types with item.types
  ([19d03bc](https://github.com/zgeoff/boxxy/commit/19d03bc85169a64076ee167569ac573809795fd7))
- show each awaited message's schema and report in item.why
  ([95a84e5](https://github.com/zgeoff/boxxy/commit/95a84e5f6961092f7f2dca0325393d2734c4fd95))

### Bug Fixes

- **contract:** list each try.file parameter at its schema's top level
  ([5533203](https://github.com/zgeoff/boxxy/commit/5533203125eb82fcffcf1b000055c24a760def6d))
- **verify:** keep the harness tests passing on a loaded host
  ([331a87a](https://github.com/zgeoff/boxxy/commit/331a87a1c95e435597ddc7f705e0bf6997d60c4a))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.13.0
    - @boxxy/auth-token bumped to 0.13.0
    - @boxxy/bundler-bun bumped to 0.13.0
    - @boxxy/contract bumped to 0.13.0
    - @boxxy/dispatch bumped to 0.13.0
    - @boxxy/engine bumped to 0.13.0
    - @boxxy/evaluator-subprocess bumped to 0.13.0
    - @boxxy/kit bumped to 0.13.0
    - @boxxy/model bumped to 0.13.0
    - @boxxy/store-sqlite bumped to 0.13.0
    - @boxxy/versions bumped to 0.13.0

## [0.12.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.12.0...@boxxy/server@0.12.1) (2026-12-19)

### Bug Fixes

- refuse a filed or edited field the item type would drop
  ([b358cdb](https://github.com/zgeoff/boxxy/commit/b358cdbcb1593a9e5eaa32e26e79dd14db8c808f))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.12.1
    - @boxxy/auth-token bumped to 0.12.1
    - @boxxy/bundler-bun bumped to 0.12.1
    - @boxxy/contract bumped to 0.12.1
    - @boxxy/dispatch bumped to 0.12.1
    - @boxxy/engine bumped to 0.12.1
    - @boxxy/evaluator-subprocess bumped to 0.12.1
    - @boxxy/kit bumped to 0.12.1
    - @boxxy/model bumped to 0.12.1
    - @boxxy/store-sqlite bumped to 0.12.1
    - @boxxy/versions bumped to 0.12.1

## [0.12.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.11.2...@boxxy/server@0.12.0) (2026-12-18)

### ⚠ BREAKING CHANGES

- **server:** run item sources on events from plug-ins
  ([#583](https://github.com/zgeoff/boxxy/issues/583))

### Features

- **server:** run item sources on events from plug-ins
  ([#583](https://github.com/zgeoff/boxxy/issues/583))
  ([6780d4a](https://github.com/zgeoff/boxxy/commit/6780d4a14e0fc8bc7a31f0b506444c019f72b174))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.12.0
    - @boxxy/auth-token bumped to 0.12.0
    - @boxxy/bundler-bun bumped to 0.12.0
    - @boxxy/contract bumped to 0.12.0
    - @boxxy/dispatch bumped to 0.12.0
    - @boxxy/engine bumped to 0.12.0
    - @boxxy/evaluator-subprocess bumped to 0.12.0
    - @boxxy/kit bumped to 0.12.0
    - @boxxy/model bumped to 0.12.0
    - @boxxy/store-sqlite bumped to 0.12.0
    - @boxxy/versions bumped to 0.12.0

## [0.11.2](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.11.1...@boxxy/server@0.11.2) (2026-12-18)

### Bug Fixes

- **contract:** drop the base commit that draft.put ignores
  ([ed1b939](https://github.com/zgeoff/boxxy/commit/ed1b939d185a578271bc8ea6107d5dbf7b62b0db))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.11.2
    - @boxxy/auth-token bumped to 0.11.2
    - @boxxy/bundler-bun bumped to 0.11.2
    - @boxxy/contract bumped to 0.11.2
    - @boxxy/dispatch bumped to 0.11.2
    - @boxxy/engine bumped to 0.11.2
    - @boxxy/evaluator-subprocess bumped to 0.11.2
    - @boxxy/kit bumped to 0.11.2
    - @boxxy/model bumped to 0.11.2
    - @boxxy/store-sqlite bumped to 0.11.2
    - @boxxy/versions bumped to 0.11.2

## [0.11.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.11.0...@boxxy/server@0.11.1) (2026-12-18)

### Bug Fixes

- **dispatch:** retry a filing's timed-out route, and format its faults
  ([#573](https://github.com/zgeoff/boxxy/issues/573))
  ([74486cb](https://github.com/zgeoff/boxxy/commit/74486cb26de5dd3177ef92aee3fa4af673ebf9e4))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.11.1
    - @boxxy/auth-token bumped to 0.11.1
    - @boxxy/bundler-bun bumped to 0.11.1
    - @boxxy/contract bumped to 0.11.1
    - @boxxy/dispatch bumped to 0.11.1
    - @boxxy/engine bumped to 0.11.1
    - @boxxy/evaluator-subprocess bumped to 0.11.1
    - @boxxy/kit bumped to 0.11.1
    - @boxxy/model bumped to 0.11.1
    - @boxxy/store-sqlite bumped to 0.11.1
    - @boxxy/versions bumped to 0.11.1

## [0.11.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.10.2...@boxxy/server@0.11.0) (2026-12-18)

### ⚠ BREAKING CHANGES

- **dispatch:** name the last return reason in holds and item.why

### Features

- **dispatch:** name the last return reason in holds and item.why
  ([df83f25](https://github.com/zgeoff/boxxy/commit/df83f2552537765c70da608a1e954e14cc146f17))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.11.0
    - @boxxy/auth-token bumped to 0.11.0
    - @boxxy/bundler-bun bumped to 0.11.0
    - @boxxy/contract bumped to 0.11.0
    - @boxxy/dispatch bumped to 0.11.0
    - @boxxy/engine bumped to 0.11.0
    - @boxxy/evaluator-subprocess bumped to 0.11.0
    - @boxxy/kit bumped to 0.11.0
    - @boxxy/model bumped to 0.11.0
    - @boxxy/store-sqlite bumped to 0.11.0
    - @boxxy/versions bumped to 0.11.0

## [0.10.2](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.10.1...@boxxy/server@0.10.2) (2026-12-18)

### Bug Fixes

- refuse a body key in an item's fields
  ([f95a4e7](https://github.com/zgeoff/boxxy/commit/f95a4e70ae1478c0cdf6c624e0cef1f0704c6848))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.10.2
    - @boxxy/auth-token bumped to 0.10.2
    - @boxxy/bundler-bun bumped to 0.10.2
    - @boxxy/contract bumped to 0.10.2
    - @boxxy/dispatch bumped to 0.10.2
    - @boxxy/engine bumped to 0.10.2
    - @boxxy/evaluator-subprocess bumped to 0.10.2
    - @boxxy/kit bumped to 0.10.2
    - @boxxy/model bumped to 0.10.2
    - @boxxy/store-sqlite bumped to 0.10.2
    - @boxxy/versions bumped to 0.10.2

## [0.10.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.10.0...@boxxy/server@0.10.1) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.10.1
    - @boxxy/auth-token bumped to 0.10.1
    - @boxxy/bundler-bun bumped to 0.10.1
    - @boxxy/contract bumped to 0.10.1
    - @boxxy/dispatch bumped to 0.10.1
    - @boxxy/engine bumped to 0.10.1
    - @boxxy/evaluator-subprocess bumped to 0.10.1
    - @boxxy/kit bumped to 0.10.1
    - @boxxy/model bumped to 0.10.1
    - @boxxy/store-sqlite bumped to 0.10.1
    - @boxxy/versions bumped to 0.10.1

## [0.10.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.17...@boxxy/server@0.10.0) (2026-12-17)

### ⚠ BREAKING CHANGES

- **dispatch:** retry a timed-out route or placement, and show faults
  ([#562](https://github.com/zgeoff/boxxy/issues/562))

### Bug Fixes

- **dispatch:** retry a timed-out route or placement, and show faults
  ([#562](https://github.com/zgeoff/boxxy/issues/562))
  ([ade86a4](https://github.com/zgeoff/boxxy/commit/ade86a4de1a8f76950c32323e5959a35f68ab464))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.10.0
    - @boxxy/auth-token bumped to 0.10.0
    - @boxxy/bundler-bun bumped to 0.10.0
    - @boxxy/contract bumped to 0.10.0
    - @boxxy/dispatch bumped to 0.10.0
    - @boxxy/engine bumped to 0.10.0
    - @boxxy/evaluator-subprocess bumped to 0.10.0
    - @boxxy/kit bumped to 0.10.0
    - @boxxy/model bumped to 0.10.0
    - @boxxy/store-sqlite bumped to 0.10.0
    - @boxxy/versions bumped to 0.10.0

## [0.9.17](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.16...@boxxy/server@0.9.17) (2026-12-17)

### Bug Fixes

- **dispatch:** retry an item evaluation that ran out of time
  ([#559](https://github.com/zgeoff/boxxy/issues/559))
  ([e2a48a0](https://github.com/zgeoff/boxxy/commit/e2a48a0fd6d9bdcc256ae3688800c81d1e9f7881))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.9.17
    - @boxxy/auth-token bumped to 0.9.17
    - @boxxy/bundler-bun bumped to 0.9.17
    - @boxxy/contract bumped to 0.9.17
    - @boxxy/dispatch bumped to 0.9.17
    - @boxxy/engine bumped to 0.9.17
    - @boxxy/evaluator-subprocess bumped to 0.9.17
    - @boxxy/kit bumped to 0.9.17
    - @boxxy/model bumped to 0.9.17
    - @boxxy/store-sqlite bumped to 0.9.17
    - @boxxy/versions bumped to 0.9.17

## [0.9.16](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.15...@boxxy/server@0.9.16) (2026-12-15)

### Features

- **contract:** add item.watch with an awaiting filter
  ([#534](https://github.com/zgeoff/boxxy/issues/534))
  ([286e70e](https://github.com/zgeoff/boxxy/commit/286e70e51187458f3e3176051be6c97a0ad8a4d1))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.9.16
    - @boxxy/auth-token bumped to 0.9.16
    - @boxxy/bundler-bun bumped to 0.9.16
    - @boxxy/contract bumped to 0.9.16
    - @boxxy/dispatch bumped to 0.9.16
    - @boxxy/engine bumped to 0.9.16
    - @boxxy/evaluator-subprocess bumped to 0.9.16
    - @boxxy/kit bumped to 0.9.16
    - @boxxy/model bumped to 0.9.16
    - @boxxy/store-sqlite bumped to 0.9.16
    - @boxxy/versions bumped to 0.9.16

## [0.9.15](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.14...@boxxy/server@0.9.15) (2026-12-15)

### Bug Fixes

- **dispatch:** forget an ended item's attempts ([#531](https://github.com/zgeoff/boxxy/issues/531))
  ([457cb38](https://github.com/zgeoff/boxxy/commit/457cb3846a09dfa5a1e1f7145e7e730da42aef91))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.9.15
    - @boxxy/auth-token bumped to 0.9.15
    - @boxxy/bundler-bun bumped to 0.9.15
    - @boxxy/contract bumped to 0.9.15
    - @boxxy/dispatch bumped to 0.9.15
    - @boxxy/engine bumped to 0.9.15
    - @boxxy/evaluator-subprocess bumped to 0.9.15
    - @boxxy/kit bumped to 0.9.15
    - @boxxy/model bumped to 0.9.15
    - @boxxy/store-sqlite bumped to 0.9.15
    - @boxxy/versions bumped to 0.9.15

## [0.9.14](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.13...@boxxy/server@0.9.14) (2026-12-14)

### Features

- **cli:** show run progress and compare tries with --human
  ([#521](https://github.com/zgeoff/boxxy/issues/521))
  ([7c1e889](https://github.com/zgeoff/boxxy/commit/7c1e88963562fc3f1f3bc70f9ec4181efc60ddd5))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.9.14
    - @boxxy/auth-token bumped to 0.9.14
    - @boxxy/bundler-bun bumped to 0.9.14
    - @boxxy/contract bumped to 0.9.14
    - @boxxy/dispatch bumped to 0.9.14
    - @boxxy/engine bumped to 0.9.14
    - @boxxy/evaluator-subprocess bumped to 0.9.14
    - @boxxy/kit bumped to 0.9.14
    - @boxxy/model bumped to 0.9.14
    - @boxxy/store-sqlite bumped to 0.9.14
    - @boxxy/versions bumped to 0.9.14

## [0.9.13](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.12...@boxxy/server@0.9.13) (2026-12-14)

### Features

- **server:** restore the owner's auth admin procedures and commands
  ([#517](https://github.com/zgeoff/boxxy/issues/517))
  ([06f94be](https://github.com/zgeoff/boxxy/commit/06f94be0d08fa29cb784d5897be5fa5ab267105d))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-oauth bumped to 0.9.13
    - @boxxy/auth-token bumped to 0.9.13
    - @boxxy/bundler-bun bumped to 0.9.13
    - @boxxy/contract bumped to 0.9.13
    - @boxxy/dispatch bumped to 0.9.13
    - @boxxy/engine bumped to 0.9.13
    - @boxxy/evaluator-subprocess bumped to 0.9.13
    - @boxxy/kit bumped to 0.9.13
    - @boxxy/model bumped to 0.9.13
    - @boxxy/store-sqlite bumped to 0.9.13
    - @boxxy/versions bumped to 0.9.13

## [0.9.12](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.11...@boxxy/server@0.9.12) (2026-12-12)

### Features

- **server:** let an install run each evaluator in a sandbox command
  ([#512](https://github.com/zgeoff/boxxy/issues/512))
  ([61d6ff4](https://github.com/zgeoff/boxxy/commit/61d6ff44933f130222df0e30e8dedf1e1bc78e6e))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.12
    - @boxxy/bundler-bun bumped to 0.9.12
    - @boxxy/contract bumped to 0.9.12
    - @boxxy/dispatch bumped to 0.9.12
    - @boxxy/engine bumped to 0.9.12
    - @boxxy/evaluator-subprocess bumped to 0.9.12
    - @boxxy/kit bumped to 0.9.12
    - @boxxy/model bumped to 0.9.12
    - @boxxy/store-sqlite bumped to 0.9.12
    - @boxxy/versions bumped to 0.9.12
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.12

## [0.9.11](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.10...@boxxy/server@0.9.11) (2026-12-11)

### Bug Fixes

- **server:** refuse the unbuilt plan truthfully and hide its tool
  ([#508](https://github.com/zgeoff/boxxy/issues/508))
  ([db61fc5](https://github.com/zgeoff/boxxy/commit/db61fc51267cd445ab0ece452d936d99f4c4ec48))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.11
    - @boxxy/bundler-bun bumped to 0.9.11
    - @boxxy/contract bumped to 0.9.11
    - @boxxy/dispatch bumped to 0.9.11
    - @boxxy/engine bumped to 0.9.11
    - @boxxy/evaluator-subprocess bumped to 0.9.11
    - @boxxy/kit bumped to 0.9.11
    - @boxxy/model bumped to 0.9.11
    - @boxxy/store-sqlite bumped to 0.9.11
    - @boxxy/versions bumped to 0.9.11
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.11

## [0.9.10](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.9...@boxxy/server@0.9.10) (2026-12-11)

### Features

- **server:** serve the contract's tools over mcp through the door
  ([#506](https://github.com/zgeoff/boxxy/issues/506))
  ([2356eb6](https://github.com/zgeoff/boxxy/commit/2356eb60cd109060f32b4b1455511e9d0cd8c4e5))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.10
    - @boxxy/bundler-bun bumped to 0.9.10
    - @boxxy/contract bumped to 0.9.10
    - @boxxy/dispatch bumped to 0.9.10
    - @boxxy/engine bumped to 0.9.10
    - @boxxy/evaluator-subprocess bumped to 0.9.10
    - @boxxy/kit bumped to 0.9.10
    - @boxxy/model bumped to 0.9.10
    - @boxxy/store-sqlite bumped to 0.9.10
    - @boxxy/versions bumped to 0.9.10
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.10

## [0.9.9](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.8...@boxxy/server@0.9.9) (2026-12-11)

### Features

- **server:** file a try as a copy of a past item
  ([#503](https://github.com/zgeoff/boxxy/issues/503))
  ([a0d6e69](https://github.com/zgeoff/boxxy/commit/a0d6e69bbc92bb6bac29121c68fee95af42ee2ba))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.9
    - @boxxy/bundler-bun bumped to 0.9.9
    - @boxxy/contract bumped to 0.9.9
    - @boxxy/dispatch bumped to 0.9.9
    - @boxxy/engine bumped to 0.9.9
    - @boxxy/evaluator-subprocess bumped to 0.9.9
    - @boxxy/kit bumped to 0.9.9
    - @boxxy/model bumped to 0.9.9
    - @boxxy/store-sqlite bumped to 0.9.9
    - @boxxy/versions bumped to 0.9.9
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.9

## [0.9.8](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.7...@boxxy/server@0.9.8) (2026-12-11)

### Features

- **plugins:** wait for pending checks before a merge
  ([#500](https://github.com/zgeoff/boxxy/issues/500))
  ([a37edaf](https://github.com/zgeoff/boxxy/commit/a37edaf8e98745a221e0c5558ebc6720bbb9360d))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.8
    - @boxxy/bundler-bun bumped to 0.9.8
    - @boxxy/contract bumped to 0.9.8
    - @boxxy/dispatch bumped to 0.9.8
    - @boxxy/engine bumped to 0.9.8
    - @boxxy/evaluator-subprocess bumped to 0.9.8
    - @boxxy/kit bumped to 0.9.8
    - @boxxy/model bumped to 0.9.8
    - @boxxy/store-sqlite bumped to 0.9.8
    - @boxxy/versions bumped to 0.9.8
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.8

## [0.9.7](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.6...@boxxy/server@0.9.7) (2026-12-11)

### Features

- **server:** hold a try's items when its draft expires
  ([#498](https://github.com/zgeoff/boxxy/issues/498))
  ([e8fad02](https://github.com/zgeoff/boxxy/commit/e8fad02178ba2c69c72ea09ade0f480de8bc5650))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.7
    - @boxxy/bundler-bun bumped to 0.9.7
    - @boxxy/contract bumped to 0.9.7
    - @boxxy/dispatch bumped to 0.9.7
    - @boxxy/engine bumped to 0.9.7
    - @boxxy/evaluator-subprocess bumped to 0.9.7
    - @boxxy/kit bumped to 0.9.7
    - @boxxy/model bumped to 0.9.7
    - @boxxy/store-sqlite bumped to 0.9.7
    - @boxxy/versions bumped to 0.9.7
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.7

## [0.9.6](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.5...@boxxy/server@0.9.6) (2026-12-11)

### Features

- **server:** run tries of a draft on try branches
  ([#496](https://github.com/zgeoff/boxxy/issues/496))
  ([ea3df58](https://github.com/zgeoff/boxxy/commit/ea3df58568f82740536bff5bb3c90f970b376876))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.6
    - @boxxy/bundler-bun bumped to 0.9.6
    - @boxxy/contract bumped to 0.9.6
    - @boxxy/dispatch bumped to 0.9.6
    - @boxxy/engine bumped to 0.9.6
    - @boxxy/evaluator-subprocess bumped to 0.9.6
    - @boxxy/kit bumped to 0.9.6
    - @boxxy/model bumped to 0.9.6
    - @boxxy/store-sqlite bumped to 0.9.6
    - @boxxy/versions bumped to 0.9.6
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.6

## [0.9.5](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.4...@boxxy/server@0.9.5) (2026-12-11)

### Features

- **server:** serve every contract call and run the dispatch loops
  ([#492](https://github.com/zgeoff/boxxy/issues/492))
  ([174404b](https://github.com/zgeoff/boxxy/commit/174404b047a126dd39888a7257ec437ec2743993))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.5
    - @boxxy/bundler-bun bumped to 0.9.5
    - @boxxy/contract bumped to 0.9.5
    - @boxxy/dispatch bumped to 0.9.5
    - @boxxy/engine bumped to 0.9.5
    - @boxxy/evaluator-subprocess bumped to 0.9.5
    - @boxxy/kit bumped to 0.9.5
    - @boxxy/model bumped to 0.9.5
    - @boxxy/store-sqlite bumped to 0.9.5
    - @boxxy/versions bumped to 0.9.5
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.5

## [0.9.4](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.3...@boxxy/server@0.9.4) (2026-12-10)

### Features

- **plugins:** run a hosted command as a step's process
  ([#490](https://github.com/zgeoff/boxxy/issues/490))
  ([b975959](https://github.com/zgeoff/boxxy/commit/b975959e12a58a85632be75dba61d023222a51e6))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.4
    - @boxxy/bundler-bun bumped to 0.9.4
    - @boxxy/contract bumped to 0.9.4
    - @boxxy/dispatch bumped to 0.9.4
    - @boxxy/engine bumped to 0.9.4
    - @boxxy/evaluator-subprocess bumped to 0.9.4
    - @boxxy/kit bumped to 0.9.4
    - @boxxy/model bumped to 0.9.4
    - @boxxy/store-sqlite bumped to 0.9.4
    - @boxxy/versions bumped to 0.9.4
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.4

## [0.9.3](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.2...@boxxy/server@0.9.3) (2026-12-10)

### Features

- **dispatch:** store items, refresh them, route through the evaluator
  ([#488](https://github.com/zgeoff/boxxy/issues/488))
  ([2e9887b](https://github.com/zgeoff/boxxy/commit/2e9887b86ad43c8d0917faad307f67ca93c83a14))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.3
    - @boxxy/bundler-bun bumped to 0.9.3
    - @boxxy/contract bumped to 0.9.3
    - @boxxy/dispatch bumped to 0.9.3
    - @boxxy/engine bumped to 0.9.3
    - @boxxy/evaluator-subprocess bumped to 0.9.3
    - @boxxy/kit bumped to 0.9.3
    - @boxxy/model bumped to 0.9.3
    - @boxxy/store-sqlite bumped to 0.9.3
    - @boxxy/versions bumped to 0.9.3
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.3

## [0.9.2](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.1...@boxxy/server@0.9.2) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/server:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.2
    - @boxxy/bundler-bun bumped to 0.9.2
    - @boxxy/contract bumped to 0.9.2
    - @boxxy/dispatch bumped to 0.9.2
    - @boxxy/engine bumped to 0.9.2
    - @boxxy/evaluator-subprocess bumped to 0.9.2
    - @boxxy/kit bumped to 0.9.2
    - @boxxy/model bumped to 0.9.2
    - @boxxy/store-sqlite bumped to 0.9.2
    - @boxxy/versions bumped to 0.9.2
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.2

## [0.9.1](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.9.0...@boxxy/server@0.9.1) (2026-12-10)

### Features

- **plugins:** merge pull requests at the heads a flow approved
  ([#484](https://github.com/zgeoff/boxxy/issues/484))
  ([2fe0cde](https://github.com/zgeoff/boxxy/commit/2fe0cdef8c83f9370e860cbd3bb23ba3ee44f0fc))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.1
    - @boxxy/bundler-bun bumped to 0.9.1
    - @boxxy/contract bumped to 0.9.1
    - @boxxy/dispatch bumped to 0.9.1
    - @boxxy/engine bumped to 0.9.1
    - @boxxy/evaluator-subprocess bumped to 0.9.1
    - @boxxy/kit bumped to 0.9.1
    - @boxxy/model bumped to 0.9.1
    - @boxxy/store-sqlite bumped to 0.9.1
    - @boxxy/versions bumped to 0.9.1
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.1

## [0.9.0](https://github.com/zgeoff/boxxy/compare/@boxxy/server@0.8.0...@boxxy/server@0.9.0) (2026-12-10)

### ⚠ BREAKING CHANGES

- boxxy v1 is gone; the CLI, the server and their packages no longer build or release from this
  repo.
- bump oxlint-config and reach git through an adapter
  ([#434](https://github.com/zgeoff/boxxy/issues/434))
- **spawn:** scope credentialed agents with spawn.agents
  ([#178](https://github.com/zgeoff/boxxy/issues/178))

### Features

- **api:** let a session list and read the items of its repo
  ([c1ff07c](https://github.com/zgeoff/boxxy/commit/c1ff07c940a9b3554e454c973c246cf671b093ec))
- **api:** return attempt summaries and add attempt get for the full row
  ([#315](https://github.com/zgeoff/boxxy/issues/315))
  ([dc30b65](https://github.com/zgeoff/boxxy/commit/dc30b65de0920b37706bcd756a06c71fd1af08df))
- **auth:** move the mcp oauth server to @zgeoff/mcp-auth
  ([#103](https://github.com/zgeoff/boxxy/issues/103))
  ([889da8e](https://github.com/zgeoff/boxxy/commit/889da8ec9bfceeb239e225c255d244054d2a9bda))
- **auth:** name the caller through token and oauth middleware
  ([#480](https://github.com/zgeoff/boxxy/issues/480))
  ([047fe7d](https://github.com/zgeoff/boxxy/commit/047fe7d0d6e9f08e12b830d33b64ac3dd7154c67))
- **dispatch:** delete the attempt of a spawn refused for capacity
  ([#317](https://github.com/zgeoff/boxxy/issues/317))
  ([0363488](https://github.com/zgeoff/boxxy/commit/036348894af5a545706aa711044a642a74936526))
- **dispatch:** file, list and release held items
  ([8b43b30](https://github.com/zgeoff/boxxy/commit/8b43b305c89d1f3dcced47779634441830f3f3fd))
- **dispatch:** gate a design step on the item's design mode
  ([#389](https://github.com/zgeoff/boxxy/issues/389))
  ([e42afab](https://github.com/zgeoff/boxxy/commit/e42afab9d78531ce8c0d56bc5a4ba265bb70cca9))
- **dispatch:** give a retry what the failed attempt left
  ([#377](https://github.com/zgeoff/boxxy/issues/377))
  ([f465cbe](https://github.com/zgeoff/boxxy/commit/f465cbe1ccce966727abdef51f34c525df28afa6))
- **dispatch:** let design and build close-outs record a wait on an item
  ([f07d757](https://github.com/zgeoff/boxxy/commit/f07d7579ae4b8574895ffede061942a84f2422fd))
- **dispatch:** notify the owner when an item waits too long
  ([#211](https://github.com/zgeoff/boxxy/issues/211))
  ([0a0311a](https://github.com/zgeoff/boxxy/commit/0a0311acb35e51f3302285611b5468effa500851))
- **dispatch:** record why a session ended, and iso runner times
  ([#332](https://github.com/zgeoff/boxxy/issues/332))
  ([fb2eac1](https://github.com/zgeoff/boxxy/commit/fb2eac18f514b8bf837bef15d06806a24739eacc))
- **dispatch:** run job attempts in the tick
  ([dbb6b5c](https://github.com/zgeoff/boxxy/commit/dbb6b5c63844557723fa82ffbf3762c1415dc1e9))
- **dispatch:** save each attempt's transcript before cleanup forgets it
  ([#373](https://github.com/zgeoff/boxxy/issues/373))
  ([92bf3ce](https://github.com/zgeoff/boxxy/commit/92bf3ced3a7081641093be9d909e550b3e88b552))
- file a build's open item in the repo it names ([#433](https://github.com/zgeoff/boxxy/issues/433))
  ([c8e2be2](https://github.com/zgeoff/boxxy/commit/c8e2be2e625b39ddd0e77bb8bfc6a0d45d8b7902))
- **forge:** call github as the boxxy app with an installation token
  ([4164945](https://github.com/zgeoff/boxxy/commit/4164945e21f27d3908f3d8d1495b194b8b2e3a73))
- **item:** add the item body and build the launch prompt from it
  ([#94](https://github.com/zgeoff/boxxy/issues/94))
  ([ad95f62](https://github.com/zgeoff/boxxy/commit/ad95f621adc62bec07a941c79cfbc8942fcbc2f1))
- let a build cite a check that has not finished
  ([#379](https://github.com/zgeoff/boxxy/issues/379))
  ([4b5f9fc](https://github.com/zgeoff/boxxy/commit/4b5f9fc2372e5726a0eb70ed66320bdc4dc5ab48))
- **live:** add the live phase kind, notify edges and repo recipes
  ([#186](https://github.com/zgeoff/boxxy/issues/186))
  ([4d20a6e](https://github.com/zgeoff/boxxy/commit/4d20a6ee897cc4f083549253044da78eeb102208))
- **model:** add the review, verify and merge ports and loader checks
  ([dd3a810](https://github.com/zgeoff/boxxy/commit/dd3a810e811a49abb235cc38dbf78857491c82a1))
- **notices:** retry notices with backoff and keep each key on its row
  ([#89](https://github.com/zgeoff/boxxy/issues/89))
  ([b172a2b](https://github.com/zgeoff/boxxy/commit/b172a2bc47610f1a3ddf246a9123db6898358f07))
- number each item with a short reference ([#279](https://github.com/zgeoff/boxxy/issues/279))
  ([a02557f](https://github.com/zgeoff/boxxy/commit/a02557f9b2e9655843ebe874e725ee414a8ea2f9))
- **plugins:** write facts and reports to jsonl files
  ([#481](https://github.com/zgeoff/boxxy/issues/481))
  ([44d547f](https://github.com/zgeoff/boxxy/commit/44d547f5a907e8c2bae6907e0eac4fbe45a8e5bb))
- record check and verdict evidence from github ([#288](https://github.com/zgeoff/boxxy/issues/288))
  ([cc6eec2](https://github.com/zgeoff/boxxy/commit/cc6eec2de0b20f58439fa7b3b978561dc9c4949b))
- **review:** add the review phase on the noslop review gate
  ([303381e](https://github.com/zgeoff/boxxy/commit/303381ec2850ee40231148e0ee7931a49a30e9c3))
- **rules:** add step gates, skips and criterion tags
  ([#183](https://github.com/zgeoff/boxxy/issues/183))
  ([bc4033f](https://github.com/zgeoff/boxxy/commit/bc4033f20dec573d0d3dad7a22eafa5887dc5087))
- **rules:** keep the read-only clone token to review sessions
  ([9bd4803](https://github.com/zgeoff/boxxy/commit/9bd4803e3e27cf641b8b2403dae4618e0458a592))
- **runner:** record each pause and resume, and notice a long pause
  ([#173](https://github.com/zgeoff/boxxy/issues/173))
  ([dc2d9c6](https://github.com/zgeoff/boxxy/commit/dc2d9c6eab4d67d8a9cc218e6d3d4e8645e94fb2))
- **server:** give item_get and item_list a short default view
  ([#330](https://github.com/zgeoff/boxxy/issues/330))
  ([b52bc09](https://github.com/zgeoff/boxxy/commit/b52bc090ba5e75c2890d031a9db946df81250305))
- **server:** host plug-ins and serve the contract behind middleware
  ([#479](https://github.com/zgeoff/boxxy/issues/479))
  ([96093a5](https://github.com/zgeoff/boxxy/commit/96093a541189fef79915a77b4b38e1c158c8078a))
- **server:** let the notice session register itself
  ([97140bc](https://github.com/zgeoff/boxxy/commit/97140bc254b2c34adf5ebda91799991aa4cffcd1))
- **server:** let the owner set and clear the security mark
  ([baa4439](https://github.com/zgeoff/boxxy/commit/baa4439a5d98eea4b177bf7e3d9b33db153627e8))
- **server:** read the notice session and its token from the environment
  ([645e9bd](https://github.com/zgeoff/boxxy/commit/645e9bd5f6c5c7324f109e16c21b4f29afd85824))
- **server:** serve the owner mcp tools on a public oauth door
  ([#91](https://github.com/zgeoff/boxxy/issues/91))
  ([ebacd1c](https://github.com/zgeoff/boxxy/commit/ebacd1c1f7d86567326a405ce273992faed3f046))
- **ships:** add the ship watch and the shipped wait
  ([#185](https://github.com/zgeoff/boxxy/issues/185))
  ([75e3a90](https://github.com/zgeoff/boxxy/commit/75e3a905760d5b3932805090f3137a8bc052637f))
- **spawn:** scope credentialed agents with spawn.agents
  ([#178](https://github.com/zgeoff/boxxy/issues/178))
  ([b0954ca](https://github.com/zgeoff/boxxy/commit/b0954cafc8e728abcfd07976d60dc367a3ca4fb2))
- **train:** merge a reviewed, green, verified pull request at its head
  ([3f09760](https://github.com/zgeoff/boxxy/commit/3f09760bad1cb9d409dd2930a5dacdb7679f11d8))
- **verify:** add owner mcp journey and a prod target
  ([#123](https://github.com/zgeoff/boxxy/issues/123))
  ([2b6eb85](https://github.com/zgeoff/boxxy/commit/2b6eb8523aacc9ee8bd0175ca4454695a9146cde))
- wire owner sign-off into the merge job ([#226](https://github.com/zgeoff/boxxy/issues/226))
  ([22516cd](https://github.com/zgeoff/boxxy/commit/22516cd4f3b38f66ad26f01dc447087f6ce800e2))

### Bug Fixes

- **api:** hide kept sessions and hidden relations from session reads
  ([0c141ce](https://github.com/zgeoff/boxxy/commit/0c141ce62d9920318996444f0c08f8749799bd77))
- **auth:** remove a client by its id on @zgeoff/mcp-auth 0.2.1
  ([#106](https://github.com/zgeoff/boxxy/issues/106))
  ([a4c216a](https://github.com/zgeoff/boxxy/commit/a4c216a7b4ddbabd1ac1fbbd4fd410b86f2eb3ab))
- **contract:** drop the held bind answer that no server sends
  ([9dff204](https://github.com/zgeoff/boxxy/commit/9dff204ea202f6338ddd2f1b521693fa7ce2de76))
- **dispatch:** compare-and-set a job's action mark on the row it read
  ([84b4bd2](https://github.com/zgeoff/boxxy/commit/84b4bd2aa5803acf015e88b00b9a8e0819b37091))
- **dispatch:** keep cleanup going when a stray lookup throws
  ([011fac2](https://github.com/zgeoff/boxxy/commit/011fac2bf6f9acac255871973bb978739b7a0f56))
- **dispatch:** record why atc refused a no-capacity attempt
  ([#176](https://github.com/zgeoff/boxxy/issues/176))
  ([f8f6607](https://github.com/zgeoff/boxxy/commit/f8f6607e19e05cb7a62b52875a57ef11d246849f))
- **dispatch:** refuse a retry of a held item so release starts at triage
  ([6e00400](https://github.com/zgeoff/boxxy/commit/6e0040069efcebbb958f4dbb248b423302bdc506))
- **dispatch:** resume dropped sessions and back off an unreachable host
  ([#329](https://github.com/zgeoff/boxxy/issues/329))
  ([35b727f](https://github.com/zgeoff/boxxy/commit/35b727ff7492bf62419fe2411d1c53d1756d2913))
- **dispatch:** time out a job attempt whose read throws past its limit
  ([06d8303](https://github.com/zgeoff/boxxy/commit/06d830391eb9596d3883779d3d4c4e202a09e364))
- **mcp:** declare what each tool does ([#314](https://github.com/zgeoff/boxxy/issues/314))
  ([22c30b1](https://github.com/zgeoff/boxxy/commit/22c30b1040f576fb7bc0781d3553e43ba8eab635))
- **server:** accept a repeated evidence write ([#171](https://github.com/zgeoff/boxxy/issues/171))
  ([5603162](https://github.com/zgeoff/boxxy/commit/5603162df2376e579eee284c9372e119054901f8))
- **server:** depend on zod so the declaration build names its types
  ([#482](https://github.com/zgeoff/boxxy/issues/482))
  ([99562e5](https://github.com/zgeoff/boxxy/commit/99562e5fcbb1121fe2a71514d595d19f16108561))
- **server:** ignore git replace objects when reading the rules
  ([e02a010](https://github.com/zgeoff/boxxy/commit/e02a010b039f4c4d7824e6676671ba20c7db13c7))
- **server:** load rules only from a commit the rules ref holds
  ([abbede7](https://github.com/zgeoff/boxxy/commit/abbede794514234930dd431ea331e0b2ac740907))
- **server:** load the rules check's rules from the checkout alone
  ([3147e9e](https://github.com/zgeoff/boxxy/commit/3147e9e466d044b473103a541b78ee7ff6c94450))
- **server:** log a call that fails with an internal error
  ([bf1f61b](https://github.com/zgeoff/boxxy/commit/bf1f61b1f5628bb8f64c266a87c73939a05f938f))
- **server:** read the rules from the checked commit, never the tree
  ([f87a6e1](https://github.com/zgeoff/boxxy/commit/f87a6e167aece6abe0bfd05d9b9227006d18cdc1))
- **server:** refuse a boxxy app key that is not rsa
  ([6a94338](https://github.com/zgeoff/boxxy/commit/6a9433889d7ea239b7bf342fdba47136090d3a76))
- **server:** refuse malformed boxxy app keys at start
  ([a80197b](https://github.com/zgeoff/boxxy/commit/a80197bb5e88aa56074bfee2201700e1862a9fa9))
- **train:** hold a merge that has no pull request or head to read
  ([635679a](https://github.com/zgeoff/boxxy/commit/635679adcf42020d8022f4c1b843c15e96b7d21d))

### Miscellaneous Chores

- delete the v1 packages and admit plugins and examples
  ([#456](https://github.com/zgeoff/boxxy/issues/456))
  ([9763ba6](https://github.com/zgeoff/boxxy/commit/9763ba6023f76cf09cd3080770fd01b15a6effb2))

### Code Refactoring

- bump oxlint-config and reach git through an adapter
  ([#434](https://github.com/zgeoff/boxxy/issues/434))
  ([d19bc45](https://github.com/zgeoff/boxxy/commit/d19bc45b21e435d766c0c5912555ddb3379e5207))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/auth-token bumped to 0.9.0
    - @boxxy/bundler-bun bumped to 0.9.0
    - @boxxy/contract bumped to 0.9.0
    - @boxxy/dispatch bumped to 0.9.0
    - @boxxy/engine bumped to 0.9.0
    - @boxxy/evaluator-subprocess bumped to 0.9.0
    - @boxxy/kit bumped to 0.9.0
    - @boxxy/model bumped to 0.9.0
    - @boxxy/store-sqlite bumped to 0.9.0
    - @boxxy/versions bumped to 0.9.0
  - devDependencies
    - @boxxy/auth-oauth bumped to 0.9.0
