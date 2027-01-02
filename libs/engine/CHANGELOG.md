# Changelog

## [0.16.2](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.16.1...@boxxy/engine@0.16.2) (2027-01-02)


### Miscellaneous Chores

* **@boxxy/engine:** Synchronize boxxy versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @boxxy/content-hash bumped to 0.16.2
    * @boxxy/kit bumped to 0.16.2
    * @boxxy/model bumped to 0.16.2

## [0.16.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.16.0...@boxxy/engine@0.16.1) (2026-12-28)

### Features

- **dispatch:** carry on the same session after a not-now return
  ([#677](https://github.com/zgeoff/boxxy/issues/677))
  ([96ea3a5](https://github.com/zgeoff/boxxy/commit/96ea3a5c82dc5e7f5ae8f4c1da0ee32865f9c0a9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.16.1
    - @boxxy/kit bumped to 0.16.1
    - @boxxy/model bumped to 0.16.1

## [0.16.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.15.1...@boxxy/engine@0.16.0) (2026-12-28)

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
    - @boxxy/content-hash bumped to 0.16.0
    - @boxxy/kit bumped to 0.16.0
    - @boxxy/model bumped to 0.16.0

## [0.15.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.15.0...@boxxy/engine@0.15.1) (2026-12-25)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.15.1
    - @boxxy/kit bumped to 0.15.1
    - @boxxy/model bumped to 0.15.1

## [0.15.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.9...@boxxy/engine@0.15.0) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.15.0
    - @boxxy/kit bumped to 0.15.0
    - @boxxy/model bumped to 0.15.0

## [0.14.9](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.8...@boxxy/engine@0.14.9) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.9
    - @boxxy/kit bumped to 0.14.9
    - @boxxy/model bumped to 0.14.9

## [0.14.8](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.7...@boxxy/engine@0.14.8) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.8
    - @boxxy/kit bumped to 0.14.8
    - @boxxy/model bumped to 0.14.8

## [0.14.7](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.6...@boxxy/engine@0.14.7) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.7
    - @boxxy/kit bumped to 0.14.7
    - @boxxy/model bumped to 0.14.7

## [0.14.6](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.5...@boxxy/engine@0.14.6) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.6
    - @boxxy/kit bumped to 0.14.6
    - @boxxy/model bumped to 0.14.6

## [0.14.5](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.4...@boxxy/engine@0.14.5) (2026-12-23)

### Bug Fixes

- **dispatch:** count a field's default as its value
  ([#638](https://github.com/zgeoff/boxxy/issues/638))
  ([72c40ad](https://github.com/zgeoff/boxxy/commit/72c40ad1791f5474642c2c0679acb0612ddf8baa))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.5
    - @boxxy/kit bumped to 0.14.5
    - @boxxy/model bumped to 0.14.5

## [0.14.4](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.3...@boxxy/engine@0.14.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.4
    - @boxxy/kit bumped to 0.14.4
    - @boxxy/model bumped to 0.14.4

## [0.14.3](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.2...@boxxy/engine@0.14.3) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.3
    - @boxxy/kit bumped to 0.14.3
    - @boxxy/model bumped to 0.14.3

## [0.14.2](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.1...@boxxy/engine@0.14.2) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.2
    - @boxxy/kit bumped to 0.14.2
    - @boxxy/model bumped to 0.14.2

## [0.14.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.14.0...@boxxy/engine@0.14.1) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.1
    - @boxxy/kit bumped to 0.14.1
    - @boxxy/model bumped to 0.14.1

## [0.14.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.13.4...@boxxy/engine@0.14.0) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.0
    - @boxxy/kit bumped to 0.14.0
    - @boxxy/model bumped to 0.14.0

## [0.13.4](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.13.3...@boxxy/engine@0.13.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.4
    - @boxxy/kit bumped to 0.13.4
    - @boxxy/model bumped to 0.13.4

## [0.13.3](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.13.2...@boxxy/engine@0.13.3) (2026-12-22)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.3
    - @boxxy/kit bumped to 0.13.3
    - @boxxy/model bumped to 0.13.3

## [0.13.2](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.13.1...@boxxy/engine@0.13.2) (2026-12-21)

### Bug Fixes

- keep deployment versions across a server restart
  ([#582](https://github.com/zgeoff/boxxy/issues/582))
  ([9e419ce](https://github.com/zgeoff/boxxy/commit/9e419cef7ec15abdc232b1d222825008e6cf0713))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.2
    - @boxxy/kit bumped to 0.13.2
    - @boxxy/model bumped to 0.13.2

## [0.13.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.13.0...@boxxy/engine@0.13.1) (2026-12-20)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.1
    - @boxxy/kit bumped to 0.13.1
    - @boxxy/model bumped to 0.13.1

## [0.13.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.12.1...@boxxy/engine@0.13.0) (2026-12-19)

### ⚠ BREAKING CHANGES

- show each awaited message's schema and report in item.why

### Features

- show each awaited message's schema and report in item.why
  ([95a84e5](https://github.com/zgeoff/boxxy/commit/95a84e5f6961092f7f2dca0325393d2734c4fd95))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.0
    - @boxxy/kit bumped to 0.13.0
    - @boxxy/model bumped to 0.13.0

## [0.12.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.12.0...@boxxy/engine@0.12.1) (2026-12-19)

### Bug Fixes

- refuse a filed or edited field the item type would drop
  ([b358cdb](https://github.com/zgeoff/boxxy/commit/b358cdbcb1593a9e5eaa32e26e79dd14db8c808f))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.12.1
    - @boxxy/kit bumped to 0.12.1
    - @boxxy/model bumped to 0.12.1

## [0.12.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.11.2...@boxxy/engine@0.12.0) (2026-12-18)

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
    - @boxxy/content-hash bumped to 0.12.0
    - @boxxy/kit bumped to 0.12.0
    - @boxxy/model bumped to 0.12.0

## [0.11.2](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.11.1...@boxxy/engine@0.11.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.11.2
    - @boxxy/kit bumped to 0.11.2
    - @boxxy/model bumped to 0.11.2

## [0.11.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.11.0...@boxxy/engine@0.11.1) (2026-12-18)

### Bug Fixes

- **dispatch:** retry a filing's timed-out route, and format its faults
  ([#573](https://github.com/zgeoff/boxxy/issues/573))
  ([74486cb](https://github.com/zgeoff/boxxy/commit/74486cb26de5dd3177ef92aee3fa4af673ebf9e4))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.11.1
    - @boxxy/kit bumped to 0.11.1
    - @boxxy/model bumped to 0.11.1

## [0.11.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.10.2...@boxxy/engine@0.11.0) (2026-12-18)

### ⚠ BREAKING CHANGES

- **dispatch:** name the last return reason in holds and item.why

### Features

- **dispatch:** name the last return reason in holds and item.why
  ([df83f25](https://github.com/zgeoff/boxxy/commit/df83f2552537765c70da608a1e954e14cc146f17))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.11.0
    - @boxxy/kit bumped to 0.11.0
    - @boxxy/model bumped to 0.11.0

## [0.10.2](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.10.1...@boxxy/engine@0.10.2) (2026-12-18)

### Bug Fixes

- refuse a body key in an item's fields
  ([f95a4e7](https://github.com/zgeoff/boxxy/commit/f95a4e70ae1478c0cdf6c624e0cef1f0704c6848))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.10.2
    - @boxxy/kit bumped to 0.10.2
    - @boxxy/model bumped to 0.10.2

## [0.10.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.10.0...@boxxy/engine@0.10.1) (2026-12-18)

### Features

- **kit:** let a flow's hold name the key a person may retry
  ([#569](https://github.com/zgeoff/boxxy/issues/569))
  ([4fec768](https://github.com/zgeoff/boxxy/commit/4fec768a8b87a8c1835e250c3908034be1313547))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.10.1
    - @boxxy/kit bumped to 0.10.1
    - @boxxy/model bumped to 0.10.1

## [0.10.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.17...@boxxy/engine@0.10.0) (2026-12-17)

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
    - @boxxy/content-hash bumped to 0.10.0
    - @boxxy/kit bumped to 0.10.0
    - @boxxy/model bumped to 0.10.0

## [0.9.17](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.16...@boxxy/engine@0.9.17) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.17
    - @boxxy/kit bumped to 0.9.17
    - @boxxy/model bumped to 0.9.17

## [0.9.16](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.15...@boxxy/engine@0.9.16) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.16
    - @boxxy/kit bumped to 0.9.16
    - @boxxy/model bumped to 0.9.16

## [0.9.15](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.14...@boxxy/engine@0.9.15) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.15
    - @boxxy/kit bumped to 0.9.15
    - @boxxy/model bumped to 0.9.15

## [0.9.14](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.13...@boxxy/engine@0.9.14) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.14
    - @boxxy/kit bumped to 0.9.14
    - @boxxy/model bumped to 0.9.14

## [0.9.13](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.12...@boxxy/engine@0.9.13) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.13
    - @boxxy/kit bumped to 0.9.13
    - @boxxy/model bumped to 0.9.13

## [0.9.12](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.11...@boxxy/engine@0.9.12) (2026-12-12)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.12
    - @boxxy/kit bumped to 0.9.12
    - @boxxy/model bumped to 0.9.12

## [0.9.11](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.10...@boxxy/engine@0.9.11) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.11
    - @boxxy/kit bumped to 0.9.11
    - @boxxy/model bumped to 0.9.11

## [0.9.10](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.9...@boxxy/engine@0.9.10) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.10
    - @boxxy/kit bumped to 0.9.10
    - @boxxy/model bumped to 0.9.10

## [0.9.9](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.8...@boxxy/engine@0.9.9) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.9
    - @boxxy/kit bumped to 0.9.9
    - @boxxy/model bumped to 0.9.9

## [0.9.8](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.7...@boxxy/engine@0.9.8) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.8
    - @boxxy/kit bumped to 0.9.8
    - @boxxy/model bumped to 0.9.8

## [0.9.7](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.6...@boxxy/engine@0.9.7) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.7
    - @boxxy/kit bumped to 0.9.7
    - @boxxy/model bumped to 0.9.7

## [0.9.6](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.5...@boxxy/engine@0.9.6) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.6
    - @boxxy/kit bumped to 0.9.6
    - @boxxy/model bumped to 0.9.6

## [0.9.5](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.4...@boxxy/engine@0.9.5) (2026-12-11)

### Features

- **server:** serve every contract call and run the dispatch loops
  ([#492](https://github.com/zgeoff/boxxy/issues/492))
  ([174404b](https://github.com/zgeoff/boxxy/commit/174404b047a126dd39888a7257ec437ec2743993))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.5
    - @boxxy/kit bumped to 0.9.5
    - @boxxy/model bumped to 0.9.5

## [0.9.4](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.3...@boxxy/engine@0.9.4) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.4
    - @boxxy/kit bumped to 0.9.4
    - @boxxy/model bumped to 0.9.4

## [0.9.3](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.2...@boxxy/engine@0.9.3) (2026-12-10)

### Features

- **dispatch:** store items, refresh them, route through the evaluator
  ([#488](https://github.com/zgeoff/boxxy/issues/488))
  ([2e9887b](https://github.com/zgeoff/boxxy/commit/2e9887b86ad43c8d0917faad307f67ca93c83a14))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.3
    - @boxxy/kit bumped to 0.9.3
    - @boxxy/model bumped to 0.9.3

## [0.9.2](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.1...@boxxy/engine@0.9.2) (2026-12-10)

### Features

- **plugins:** run agent steps on the claude agent sdk
  ([#486](https://github.com/zgeoff/boxxy/issues/486))
  ([7aabe92](https://github.com/zgeoff/boxxy/commit/7aabe9270feab5360d22bc41492988b3231e3729))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.2
    - @boxxy/kit bumped to 0.9.2
    - @boxxy/model bumped to 0.9.2

## [0.9.1](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.9.0...@boxxy/engine@0.9.1) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.1
    - @boxxy/kit bumped to 0.9.1
    - @boxxy/model bumped to 0.9.1

## [0.9.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.8.0...@boxxy/engine@0.9.0) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.0
    - @boxxy/kit bumped to 0.9.0
    - @boxxy/model bumped to 0.9.0

## [0.8.0](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.7.4...@boxxy/engine@0.8.0) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.8.0
    - @boxxy/kit bumped to 0.8.0
    - @boxxy/model bumped to 0.8.0

## [0.7.4](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.7.3...@boxxy/engine@0.7.4) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/engine:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.7.4
    - @boxxy/kit bumped to 0.7.4
    - @boxxy/model bumped to 0.7.4

## [0.7.3](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.7.2...@boxxy/engine@0.7.3) (2026-12-10)

### Features

- **versions:** build a deployment and evaluate it in its own process
  ([#471](https://github.com/zgeoff/boxxy/issues/471))
  ([93a274e](https://github.com/zgeoff/boxxy/commit/93a274ebdfb67209b3d470a9f2233965447b60ad))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.7.3
    - @boxxy/kit bumped to 0.7.3
    - @boxxy/model bumped to 0.7.3

## [0.7.2](https://github.com/zgeoff/boxxy/compare/@boxxy/engine@0.7.1...@boxxy/engine@0.7.2) (2026-12-10)

### Features

- **engine:** evaluate a flow over an item's history
  ([#464](https://github.com/zgeoff/boxxy/issues/464))
  ([529bb2f](https://github.com/zgeoff/boxxy/commit/529bb2fb5e771198deb5ccdb7b4e12bf8a9ae56e))
- **engine:** file items, send reports, await messages and route
  ([#466](https://github.com/zgeoff/boxxy/issues/466))
  ([30548b5](https://github.com/zgeoff/boxxy/commit/30548b5ef0d4ae821a11a86685d71f0cb83b7869))
- **testing:** drive a deployment's flows with history fixtures
  ([#468](https://github.com/zgeoff/boxxy/issues/468))
  ([fbadb5d](https://github.com/zgeoff/boxxy/commit/fbadb5dc9259e292a0157736167c74f19def416a))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.7.2
    - @boxxy/model bumped to 0.7.2
