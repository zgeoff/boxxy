# Changelog

## [0.16.2](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.16.1...@boxxy/dispatch@0.16.2) (2027-01-02)


### Miscellaneous Chores

* **@boxxy/dispatch:** Synchronize boxxy versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @boxxy/content-hash bumped to 0.16.2
    * @boxxy/engine bumped to 0.16.2
    * @boxxy/kit bumped to 0.16.2
    * @boxxy/model bumped to 0.16.2

## [0.16.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.16.0...@boxxy/dispatch@0.16.1) (2026-12-28)

### Features

- **dispatch:** carry on the same session after a not-now return
  ([#677](https://github.com/zgeoff/boxxy/issues/677))
  ([96ea3a5](https://github.com/zgeoff/boxxy/commit/96ea3a5c82dc5e7f5ae8f4c1da0ee32865f9c0a9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.16.1
    - @boxxy/engine bumped to 0.16.1
    - @boxxy/kit bumped to 0.16.1
    - @boxxy/model bumped to 0.16.1

## [0.16.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.15.1...@boxxy/dispatch@0.16.0) (2026-12-28)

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
    - @boxxy/engine bumped to 0.16.0
    - @boxxy/kit bumped to 0.16.0
    - @boxxy/model bumped to 0.16.0

## [0.15.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.15.0...@boxxy/dispatch@0.15.1) (2026-12-25)

### Features

- **model:** let a worker report that its host is down
  ([#663](https://github.com/zgeoff/boxxy/issues/663))
  ([2ef7337](https://github.com/zgeoff/boxxy/commit/2ef733725d03b0ddc7434d0bb066854aefcb221e))
- **model:** let a worker report that its host is unavailable
  ([2ef7337](https://github.com/zgeoff/boxxy/commit/2ef733725d03b0ddc7434d0bb066854aefcb221e))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.15.1
    - @boxxy/engine bumped to 0.15.1
    - @boxxy/kit bumped to 0.15.1
    - @boxxy/model bumped to 0.15.1

## [0.15.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.9...@boxxy/dispatch@0.15.0) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.15.0
    - @boxxy/engine bumped to 0.15.0
    - @boxxy/kit bumped to 0.15.0
    - @boxxy/model bumped to 0.15.0

## [0.14.9](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.8...@boxxy/dispatch@0.14.9) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.9
    - @boxxy/engine bumped to 0.14.9
    - @boxxy/kit bumped to 0.14.9
    - @boxxy/model bumped to 0.14.9

## [0.14.8](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.7...@boxxy/dispatch@0.14.8) (2026-12-24)

### Features

- **dispatch:** forget a replaced attempt before its item ends
  ([#656](https://github.com/zgeoff/boxxy/issues/656))
  ([6bc5f10](https://github.com/zgeoff/boxxy/commit/6bc5f105fcfde1cadf0209aca9505e9d5963aa24))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.8
    - @boxxy/engine bumped to 0.14.8
    - @boxxy/kit bumped to 0.14.8
    - @boxxy/model bumped to 0.14.8

## [0.14.7](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.6...@boxxy/dispatch@0.14.7) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.7
    - @boxxy/engine bumped to 0.14.7
    - @boxxy/kit bumped to 0.14.7
    - @boxxy/model bumped to 0.14.7

## [0.14.6](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.5...@boxxy/dispatch@0.14.6) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.6
    - @boxxy/engine bumped to 0.14.6
    - @boxxy/kit bumped to 0.14.6
    - @boxxy/model bumped to 0.14.6

## [0.14.5](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.4...@boxxy/dispatch@0.14.5) (2026-12-23)

### Bug Fixes

- **dispatch:** count a field's default as its value
  ([#638](https://github.com/zgeoff/boxxy/issues/638))
  ([72c40ad](https://github.com/zgeoff/boxxy/commit/72c40ad1791f5474642c2c0679acb0612ddf8baa))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.5
    - @boxxy/engine bumped to 0.14.5
    - @boxxy/kit bumped to 0.14.5
    - @boxxy/model bumped to 0.14.5

## [0.14.4](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.3...@boxxy/dispatch@0.14.4) (2026-12-23)

### Bug Fixes

- **server:** let a new reporter pass facts of removed versions
  ([#640](https://github.com/zgeoff/boxxy/issues/640))
  ([5474fa3](https://github.com/zgeoff/boxxy/commit/5474fa37bfa0815d613b0a87cb67c4039bc156e5))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.4
    - @boxxy/engine bumped to 0.14.4
    - @boxxy/kit bumped to 0.14.4
    - @boxxy/model bumped to 0.14.4

## [0.14.3](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.2...@boxxy/dispatch@0.14.3) (2026-12-23)

### Bug Fixes

- **server:** keep one item or worker from holding up dispatch
  ([#637](https://github.com/zgeoff/boxxy/issues/637))
  ([3b4fd37](https://github.com/zgeoff/boxxy/commit/3b4fd375bb63c6893ab3cca7d2765c8aea93d8fd))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.3
    - @boxxy/engine bumped to 0.14.3
    - @boxxy/kit bumped to 0.14.3
    - @boxxy/model bumped to 0.14.3

## [0.14.2](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.1...@boxxy/dispatch@0.14.2) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.2
    - @boxxy/engine bumped to 0.14.2
    - @boxxy/kit bumped to 0.14.2
    - @boxxy/model bumped to 0.14.2

## [0.14.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.14.0...@boxxy/dispatch@0.14.1) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.1
    - @boxxy/engine bumped to 0.14.1
    - @boxxy/kit bumped to 0.14.1
    - @boxxy/model bumped to 0.14.1

## [0.14.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.13.4...@boxxy/dispatch@0.14.0) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.14.0
    - @boxxy/engine bumped to 0.14.0
    - @boxxy/kit bumped to 0.14.0
    - @boxxy/model bumped to 0.14.0

## [0.13.4](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.13.3...@boxxy/dispatch@0.13.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.4
    - @boxxy/engine bumped to 0.13.4
    - @boxxy/kit bumped to 0.13.4
    - @boxxy/model bumped to 0.13.4

## [0.13.3](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.13.2...@boxxy/dispatch@0.13.3) (2026-12-22)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.3
    - @boxxy/engine bumped to 0.13.3
    - @boxxy/kit bumped to 0.13.3
    - @boxxy/model bumped to 0.13.3

## [0.13.2](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.13.1...@boxxy/dispatch@0.13.2) (2026-12-21)

### Bug Fixes

- keep deployment versions across a server restart
  ([#582](https://github.com/zgeoff/boxxy/issues/582))
  ([9e419ce](https://github.com/zgeoff/boxxy/commit/9e419cef7ec15abdc232b1d222825008e6cf0713))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.2
    - @boxxy/engine bumped to 0.13.2
    - @boxxy/kit bumped to 0.13.2
    - @boxxy/model bumped to 0.13.2

## [0.13.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.13.0...@boxxy/dispatch@0.13.1) (2026-12-20)

### Features

- let a message be a union, and watch and read ended items
  ([#594](https://github.com/zgeoff/boxxy/issues/594))
  ([10d162f](https://github.com/zgeoff/boxxy/commit/10d162f4512d190a207d01dac1c4767573493cad))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.1
    - @boxxy/engine bumped to 0.13.1
    - @boxxy/kit bumped to 0.13.1
    - @boxxy/model bumped to 0.13.1

## [0.13.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.12.1...@boxxy/dispatch@0.13.0) (2026-12-19)

### ⚠ BREAKING CHANGES

- show each awaited message's schema and report in item.why

### Features

- show each awaited message's schema and report in item.why
  ([95a84e5](https://github.com/zgeoff/boxxy/commit/95a84e5f6961092f7f2dca0325393d2734c4fd95))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.13.0
    - @boxxy/engine bumped to 0.13.0
    - @boxxy/kit bumped to 0.13.0
    - @boxxy/model bumped to 0.13.0

## [0.12.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.12.0...@boxxy/dispatch@0.12.1) (2026-12-19)

### Bug Fixes

- refuse a filed or edited field the item type would drop
  ([b358cdb](https://github.com/zgeoff/boxxy/commit/b358cdbcb1593a9e5eaa32e26e79dd14db8c808f))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.12.1
    - @boxxy/engine bumped to 0.12.1
    - @boxxy/kit bumped to 0.12.1
    - @boxxy/model bumped to 0.12.1

## [0.12.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.11.2...@boxxy/dispatch@0.12.0) (2026-12-18)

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
    - @boxxy/engine bumped to 0.12.0
    - @boxxy/kit bumped to 0.12.0
    - @boxxy/model bumped to 0.12.0

## [0.11.2](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.11.1...@boxxy/dispatch@0.11.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.11.2
    - @boxxy/engine bumped to 0.11.2
    - @boxxy/kit bumped to 0.11.2
    - @boxxy/model bumped to 0.11.2

## [0.11.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.11.0...@boxxy/dispatch@0.11.1) (2026-12-18)

### Bug Fixes

- **dispatch:** retry a filing's timed-out route, and format its faults
  ([#573](https://github.com/zgeoff/boxxy/issues/573))
  ([74486cb](https://github.com/zgeoff/boxxy/commit/74486cb26de5dd3177ef92aee3fa4af673ebf9e4))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.11.1
    - @boxxy/engine bumped to 0.11.1
    - @boxxy/kit bumped to 0.11.1
    - @boxxy/model bumped to 0.11.1

## [0.11.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.10.2...@boxxy/dispatch@0.11.0) (2026-12-18)

### ⚠ BREAKING CHANGES

- **dispatch:** name the last return reason in holds and item.why

### Features

- **dispatch:** name the last return reason in holds and item.why
  ([df83f25](https://github.com/zgeoff/boxxy/commit/df83f2552537765c70da608a1e954e14cc146f17))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.11.0
    - @boxxy/engine bumped to 0.11.0
    - @boxxy/kit bumped to 0.11.0
    - @boxxy/model bumped to 0.11.0

## [0.10.2](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.10.1...@boxxy/dispatch@0.10.2) (2026-12-18)

### Bug Fixes

- refuse a body key in an item's fields
  ([f95a4e7](https://github.com/zgeoff/boxxy/commit/f95a4e70ae1478c0cdf6c624e0cef1f0704c6848))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.10.2
    - @boxxy/engine bumped to 0.10.2
    - @boxxy/kit bumped to 0.10.2
    - @boxxy/model bumped to 0.10.2

## [0.10.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.10.0...@boxxy/dispatch@0.10.1) (2026-12-18)

### Features

- **kit:** let a flow's hold name the key a person may retry
  ([#569](https://github.com/zgeoff/boxxy/issues/569))
  ([4fec768](https://github.com/zgeoff/boxxy/commit/4fec768a8b87a8c1835e250c3908034be1313547))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.10.1
    - @boxxy/engine bumped to 0.10.1
    - @boxxy/kit bumped to 0.10.1
    - @boxxy/model bumped to 0.10.1

## [0.10.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.17...@boxxy/dispatch@0.10.0) (2026-12-17)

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
    - @boxxy/engine bumped to 0.10.0
    - @boxxy/kit bumped to 0.10.0
    - @boxxy/model bumped to 0.10.0

## [0.9.17](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.16...@boxxy/dispatch@0.9.17) (2026-12-17)

### Bug Fixes

- **dispatch:** retry an item evaluation that ran out of time
  ([#559](https://github.com/zgeoff/boxxy/issues/559))
  ([e2a48a0](https://github.com/zgeoff/boxxy/commit/e2a48a0fd6d9bdcc256ae3688800c81d1e9f7881))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.17
    - @boxxy/engine bumped to 0.9.17
    - @boxxy/kit bumped to 0.9.17
    - @boxxy/model bumped to 0.9.17

## [0.9.16](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.15...@boxxy/dispatch@0.9.16) (2026-12-15)

### Features

- **contract:** add item.watch with an awaiting filter
  ([#534](https://github.com/zgeoff/boxxy/issues/534))
  ([286e70e](https://github.com/zgeoff/boxxy/commit/286e70e51187458f3e3176051be6c97a0ad8a4d1))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.16
    - @boxxy/engine bumped to 0.9.16
    - @boxxy/kit bumped to 0.9.16
    - @boxxy/model bumped to 0.9.16

## [0.9.15](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.14...@boxxy/dispatch@0.9.15) (2026-12-15)

### Bug Fixes

- **dispatch:** forget an ended item's attempts ([#531](https://github.com/zgeoff/boxxy/issues/531))
  ([457cb38](https://github.com/zgeoff/boxxy/commit/457cb3846a09dfa5a1e1f7145e7e730da42aef91))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.15
    - @boxxy/engine bumped to 0.9.15
    - @boxxy/kit bumped to 0.9.15
    - @boxxy/model bumped to 0.9.15

## [0.9.14](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.13...@boxxy/dispatch@0.9.14) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.14
    - @boxxy/engine bumped to 0.9.14
    - @boxxy/kit bumped to 0.9.14
    - @boxxy/model bumped to 0.9.14

## [0.9.13](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.12...@boxxy/dispatch@0.9.13) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.13
    - @boxxy/engine bumped to 0.9.13
    - @boxxy/kit bumped to 0.9.13
    - @boxxy/model bumped to 0.9.13

## [0.9.12](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.11...@boxxy/dispatch@0.9.12) (2026-12-12)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.12
    - @boxxy/engine bumped to 0.9.12
    - @boxxy/kit bumped to 0.9.12
    - @boxxy/model bumped to 0.9.12

## [0.9.11](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.10...@boxxy/dispatch@0.9.11) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.11
    - @boxxy/engine bumped to 0.9.11
    - @boxxy/kit bumped to 0.9.11
    - @boxxy/model bumped to 0.9.11

## [0.9.10](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.9...@boxxy/dispatch@0.9.10) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.10
    - @boxxy/engine bumped to 0.9.10
    - @boxxy/kit bumped to 0.9.10
    - @boxxy/model bumped to 0.9.10

## [0.9.9](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.8...@boxxy/dispatch@0.9.9) (2026-12-11)

### Features

- **server:** file a try as a copy of a past item
  ([#503](https://github.com/zgeoff/boxxy/issues/503))
  ([a0d6e69](https://github.com/zgeoff/boxxy/commit/a0d6e69bbc92bb6bac29121c68fee95af42ee2ba))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.9
    - @boxxy/engine bumped to 0.9.9
    - @boxxy/kit bumped to 0.9.9
    - @boxxy/model bumped to 0.9.9

## [0.9.8](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.7...@boxxy/dispatch@0.9.8) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.8
    - @boxxy/engine bumped to 0.9.8
    - @boxxy/kit bumped to 0.9.8
    - @boxxy/model bumped to 0.9.8

## [0.9.7](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.6...@boxxy/dispatch@0.9.7) (2026-12-11)

### Features

- **server:** hold a try's items when its draft expires
  ([#498](https://github.com/zgeoff/boxxy/issues/498))
  ([e8fad02](https://github.com/zgeoff/boxxy/commit/e8fad02178ba2c69c72ea09ade0f480de8bc5650))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.7
    - @boxxy/engine bumped to 0.9.7
    - @boxxy/kit bumped to 0.9.7
    - @boxxy/model bumped to 0.9.7

## [0.9.6](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.5...@boxxy/dispatch@0.9.6) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.6
    - @boxxy/engine bumped to 0.9.6
    - @boxxy/kit bumped to 0.9.6
    - @boxxy/model bumped to 0.9.6

## [0.9.5](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.4...@boxxy/dispatch@0.9.5) (2026-12-11)

### Features

- **server:** serve every contract call and run the dispatch loops
  ([#492](https://github.com/zgeoff/boxxy/issues/492))
  ([174404b](https://github.com/zgeoff/boxxy/commit/174404b047a126dd39888a7257ec437ec2743993))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.5
    - @boxxy/engine bumped to 0.9.5
    - @boxxy/kit bumped to 0.9.5
    - @boxxy/model bumped to 0.9.5

## [0.9.4](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.3...@boxxy/dispatch@0.9.4) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.4
    - @boxxy/engine bumped to 0.9.4
    - @boxxy/kit bumped to 0.9.4
    - @boxxy/model bumped to 0.9.4

## [0.9.3](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.2...@boxxy/dispatch@0.9.3) (2026-12-10)

### Features

- **dispatch:** store items, refresh them, route through the evaluator
  ([#488](https://github.com/zgeoff/boxxy/issues/488))
  ([2e9887b](https://github.com/zgeoff/boxxy/commit/2e9887b86ad43c8d0917faad307f67ca93c83a14))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.9.3
    - @boxxy/engine bumped to 0.9.3
    - @boxxy/kit bumped to 0.9.3
    - @boxxy/model bumped to 0.9.3

## [0.9.2](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.1...@boxxy/dispatch@0.9.2) (2026-12-10)

### Features

- **plugins:** run agent steps on the claude agent sdk
  ([#486](https://github.com/zgeoff/boxxy/issues/486))
  ([7aabe92](https://github.com/zgeoff/boxxy/commit/7aabe9270feab5360d22bc41492988b3231e3729))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/engine bumped to 0.9.2
    - @boxxy/kit bumped to 0.9.2
    - @boxxy/model bumped to 0.9.2

## [0.9.1](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.9.0...@boxxy/dispatch@0.9.1) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/dispatch:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/engine bumped to 0.9.1
    - @boxxy/kit bumped to 0.9.1
    - @boxxy/model bumped to 0.9.1

## [0.9.0](https://github.com/zgeoff/boxxy/compare/@boxxy/dispatch@0.8.0...@boxxy/dispatch@0.9.0) (2026-12-10)

### ⚠ BREAKING CHANGES

- boxxy v1 is gone; the CLI, the server and their packages no longer build or release from this
  repo.
- **spawn:** scope credentialed agents with spawn.agents
  ([#178](https://github.com/zgeoff/boxxy/issues/178))

### Features

- **api:** let a session list and read the items of its repo
  ([c1ff07c](https://github.com/zgeoff/boxxy/commit/c1ff07c940a9b3554e454c973c246cf671b093ec))
- **closeout:** add needs-owner and split triage outcomes
  ([046b848](https://github.com/zgeoff/boxxy/commit/046b8481e76b26278eddf56fd138a5dbcb83b05e))
- **closeout:** add the verify phase on the build's kept session
  ([94b58de](https://github.com/zgeoff/boxxy/commit/94b58de300eee536b3ad2a156fa668cfa221d751))
- **closeout:** carry a blocked build or triage question into the retry
  ([616a9eb](https://github.com/zgeoff/boxxy/commit/616a9eb946dcf5455c20f8d3abcceafeb657149a))
- **closeout:** let a design carry a conclusion for the next build
  ([c0cd27d](https://github.com/zgeoff/boxxy/commit/c0cd27de061efad0d152024c01286f8d6f5d0961))
- **closeout:** let a design close-out set acceptance and file items
  ([1fae644](https://github.com/zgeoff/boxxy/commit/1fae64432325058409d68831ed625ddd16646764))
- **closeout:** let a triage close-out set the item body
  ([9eb8f5b](https://github.com/zgeoff/boxxy/commit/9eb8f5b5f7dd3bb7172a2e4a6d31ff83b03100e9))
- **closeout:** let a triage relation make the item wait on another
  ([e977518](https://github.com/zgeoff/boxxy/commit/e977518c2fa41e52d8f3365cf8236601a732416d))
- **closeout:** let an open item name its kind and the security mark
  ([63a2df4](https://github.com/zgeoff/boxxy/commit/63a2df4d995057017eb12a272f47d480cf395919))
- **closeout:** send a failed verify's features to the rework build
  ([c5222b0](https://github.com/zgeoff/boxxy/commit/c5222b0cecfc49b52198e2e9353f351e658f4908))
- **closeout:** start a design on an item with no acceptance list
  ([5944fcc](https://github.com/zgeoff/boxxy/commit/5944fccbb8a1570661781bfa22fba28f94380495))
- **dispatch:** carry a blocked design's reason into the next design
  ([f1c2293](https://github.com/zgeoff/boxxy/commit/f1c229379b74366f15fdd0a188ff6616dbf4413d))
- **dispatch:** claim runs under limits and pools from the store
  ([#470](https://github.com/zgeoff/boxxy/issues/470))
  ([da152d1](https://github.com/zgeoff/boxxy/commit/da152d16d52a8442b75865ddb2149941c41f5f04))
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
- **dispatch:** run attempts through the worker port
  ([#472](https://github.com/zgeoff/boxxy/issues/472))
  ([5b334dd](https://github.com/zgeoff/boxxy/commit/5b334dda0e9af204da725c091e680ff322dd6bbb))
- **dispatch:** run job attempts in the tick
  ([dbb6b5c](https://github.com/zgeoff/boxxy/commit/dbb6b5c63844557723fa82ffbf3762c1415dc1e9))
- **dispatch:** save each attempt's transcript before cleanup forgets it
  ([#373](https://github.com/zgeoff/boxxy/issues/373))
  ([92bf3ce](https://github.com/zgeoff/boxxy/commit/92bf3ced3a7081641093be9d909e550b3e88b552))
- **dispatch:** send facts through the outbox to sinks and reporters
  ([#477](https://github.com/zgeoff/boxxy/issues/477))
  ([030a5ee](https://github.com/zgeoff/boxxy/commit/030a5eedaf0f34496103489b524dc83c436bc038))
- file a build's open item in the repo it names ([#433](https://github.com/zgeoff/boxxy/issues/433))
  ([c8e2be2](https://github.com/zgeoff/boxxy/commit/c8e2be2e625b39ddd0e77bb8bfc6a0d45d8b7902))
- file a build's open items untriaged for triage
  ([#430](https://github.com/zgeoff/boxxy/issues/430))
  ([573e4f9](https://github.com/zgeoff/boxxy/commit/573e4f9c66bc25379ab249846a390aa83d51d246))
- **forge:** read a pull request's base branch
  ([33e8cc7](https://github.com/zgeoff/boxxy/commit/33e8cc7cda8c40ad248fb672b5affa2e98dde702))
- **forge:** read required checks and merge a pull request at its head
  ([40a38dd](https://github.com/zgeoff/boxxy/commit/40a38dd71e5ad1ab9f3b8915084067fe95f944a4))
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
- record check and verdict evidence from github ([#288](https://github.com/zgeoff/boxxy/issues/288))
  ([cc6eec2](https://github.com/zgeoff/boxxy/commit/cc6eec2de0b20f58439fa7b3b978561dc9c4949b))
- **review:** add the review phase on the noslop review gate
  ([303381e](https://github.com/zgeoff/boxxy/commit/303381ec2850ee40231148e0ee7931a49a30e9c3))
- **rules:** add step gates, skips and criterion tags
  ([#183](https://github.com/zgeoff/boxxy/issues/183))
  ([bc4033f](https://github.com/zgeoff/boxxy/commit/bc4033f20dec573d0d3dad7a22eafa5887dc5087))
- **rules:** keep the read-only clone token to review sessions
  ([9bd4803](https://github.com/zgeoff/boxxy/commit/9bd4803e3e27cf641b8b2403dae4618e0458a592))
- **rules:** let a recipe give a rework round its own prompt
  ([bf0e63c](https://github.com/zgeoff/boxxy/commit/bf0e63c12d471e201b829bfdc6db782103de1ead))
- **rules:** render launch prompts with liquid
  ([3a2d195](https://github.com/zgeoff/boxxy/commit/3a2d19545b9eecee94086364986f9cfa7601b642))
- **runner:** record each pause and resume, and notice a long pause
  ([#173](https://github.com/zgeoff/boxxy/issues/173))
  ([dc2d9c6](https://github.com/zgeoff/boxxy/commit/dc2d9c6eab4d67d8a9cc218e6d3d4e8645e94fb2))
- **server:** host plug-ins and serve the contract behind middleware
  ([#479](https://github.com/zgeoff/boxxy/issues/479))
  ([96093a5](https://github.com/zgeoff/boxxy/commit/96093a541189fef79915a77b4b38e1c158c8078a))
- **server:** let the notice session register itself
  ([97140bc](https://github.com/zgeoff/boxxy/commit/97140bc254b2c34adf5ebda91799991aa4cffcd1))
- **ships:** add the ship watch and the shipped wait
  ([#185](https://github.com/zgeoff/boxxy/issues/185))
  ([75e3a90](https://github.com/zgeoff/boxxy/commit/75e3a905760d5b3932805090f3137a8bc052637f))
- **spawn:** scope credentialed agents with spawn.agents
  ([#178](https://github.com/zgeoff/boxxy/issues/178))
  ([b0954ca](https://github.com/zgeoff/boxxy/commit/b0954cafc8e728abcfd07976d60dc367a3ca4fb2))
- **train:** add sign-off rules and merge outcomes
  ([#224](https://github.com/zgeoff/boxxy/issues/224))
  ([449848c](https://github.com/zgeoff/boxxy/commit/449848ca68be4b41bee34cfad237268f6fce846d))
- **train:** merge a reviewed, green, verified pull request at its head
  ([3f09760](https://github.com/zgeoff/boxxy/commit/3f09760bad1cb9d409dd2930a5dacdb7679f11d8))
- **verifier:** read the verify gate and report at a head
  ([2097016](https://github.com/zgeoff/boxxy/commit/209701609ac965621fd22e3ee4ebb03b244b7b99))
- wire owner sign-off into the merge job ([#226](https://github.com/zgeoff/boxxy/issues/226))
  ([22516cd](https://github.com/zgeoff/boxxy/commit/22516cd4f3b38f66ad26f01dc447087f6ce800e2))

### Bug Fixes

- **closeout:** let a design order the open items it files
  ([#141](https://github.com/zgeoff/boxxy/issues/141))
  ([4d4d432](https://github.com/zgeoff/boxxy/commit/4d4d43263a4964decbe6e261bf2c2e91de3f71c5))
- **closeout:** let triage leave the acceptance list to design
  ([#391](https://github.com/zgeoff/boxxy/issues/391))
  ([9c5989e](https://github.com/zgeoff/boxxy/commit/9c5989e278fb37bc4581bb05d05aa41ecc4d3011))
- **dispatch:** carry the fallback flag on a reconciled start
  ([e64b901](https://github.com/zgeoff/boxxy/commit/e64b901ef13eecf3e607bbdbf87fd06445930ea9))
- **dispatch:** compare-and-set a job's action mark on the row it read
  ([84b4bd2](https://github.com/zgeoff/boxxy/commit/84b4bd2aa5803acf015e88b00b9a8e0819b37091))
- **dispatch:** end a silent agent-mode attempt only at the silence limit
  ([#139](https://github.com/zgeoff/boxxy/issues/139))
  ([d55fa2a](https://github.com/zgeoff/boxxy/commit/d55fa2a584029eb4f45d78a1820291558f9f35e2))
- **dispatch:** file a split part that has its parent's title
  ([55221c3](https://github.com/zgeoff/boxxy/commit/55221c3810d13adfd1390e90c11f0a47609192d7))
- **dispatch:** forget a failed review session on the next tick
  ([f06fc44](https://github.com/zgeoff/boxxy/commit/f06fc44cd0b7e7c2d7efaea61c202e62aa627cfa))
- **dispatch:** forget a settled attempt's session at once
  ([#172](https://github.com/zgeoff/boxxy/issues/172))
  ([802ce39](https://github.com/zgeoff/boxxy/commit/802ce39246d7fb33945f5fc3d35b74d2dd72200a))
- **dispatch:** forget the late session of a stray that has none
  ([bf7596d](https://github.com/zgeoff/boxxy/commit/bf7596de44b1d7e8a643d012434d0dd6e1cb4fff))
- **dispatch:** hand a kept agent session over at its first bind
  ([9d34a82](https://github.com/zgeoff/boxxy/commit/9d34a8211bad7cd97ae2aea6fa73e0763d35aece))
- **dispatch:** keep cleanup going when a stray lookup throws
  ([011fac2](https://github.com/zgeoff/boxxy/commit/011fac2bf6f9acac255871973bb978739b7a0f56))
- **dispatch:** keep the session bookkeeping on a reconciled wake
  ([7e30353](https://github.com/zgeoff/boxxy/commit/7e303535ebf49df45a80bd9784c5bb699aecfa9f))
- **dispatch:** leave a merge with no merge commit to the watch
  ([6a6b035](https://github.com/zgeoff/boxxy/commit/6a6b035dd7d0a6189968b101bdfe23627605858a))
- **dispatch:** let only a live attempt take over a kept agent session
  ([6df8bc7](https://github.com/zgeoff/boxxy/commit/6df8bc7431fe9967187962b03ec7902e5596c298))
- **dispatch:** read a respawned verify's grader from its stored input
  ([353c183](https://github.com/zgeoff/boxxy/commit/353c18378f5a7afa0ccc56be4152c6ece0031bc5))
- **dispatch:** record why atc refused a no-capacity attempt
  ([#176](https://github.com/zgeoff/boxxy/issues/176))
  ([f8f6607](https://github.com/zgeoff/boxxy/commit/f8f6607e19e05cb7a62b52875a57ef11d246849f))
- **dispatch:** refuse a job timeout on a row another runner moved
  ([98704b9](https://github.com/zgeoff/boxxy/commit/98704b99df31f61c2dd5459bac08b6d1b88fc79e))
- **dispatch:** reject a review close-out on a server with no review gate
  ([f3a874b](https://github.com/zgeoff/boxxy/commit/f3a874b3d790239a5737b2146f9414d9eae878f7))
- **dispatch:** resume dropped sessions and back off an unreachable host
  ([#329](https://github.com/zgeoff/boxxy/issues/329))
  ([35b727f](https://github.com/zgeoff/boxxy/commit/35b727ff7492bf62419fe2411d1c53d1756d2913))
- **dispatch:** skip a close-out relation whose reverse is live
  ([102db78](https://github.com/zgeoff/boxxy/commit/102db78c9e74f725bd7d7c095cd67d4990080f00))
- **dispatch:** stop and forget a stray whose stop is unconfirmed
  ([e5bb1e8](https://github.com/zgeoff/boxxy/commit/e5bb1e813017d62459b83fa6c1dbaf0a4bc4eeae))
- **dispatch:** stop host failures from using up an item's attempts
  ([#369](https://github.com/zgeoff/boxxy/issues/369))
  ([5af3e78](https://github.com/zgeoff/boxxy/commit/5af3e781cca946c9673fac3fe68c4188ef79a7f2))
- **dispatch:** time out a job attempt whose read throws past its limit
  ([06d8303](https://github.com/zgeoff/boxxy/commit/06d830391eb9596d3883779d3d4c4e202a09e364))
- **forge:** refuse a branch past the rules limit, read closed as unknown
  ([e64d471](https://github.com/zgeoff/boxxy/commit/e64d471f41e331a27e2981b889e1050f88c4c1ee))
- **merge:** merge on required checks with the pr title
  ([#175](https://github.com/zgeoff/boxxy/issues/175))
  ([bd87c78](https://github.com/zgeoff/boxxy/commit/bd87c780b4e4e5808bcc3b9be3ce5a1f6211b0e3))
- **model:** read review close-outs stored before the review gate
  ([41f9de3](https://github.com/zgeoff/boxxy/commit/41f9de311c52fc915dfba989156d0277fef0707c))
- **rules:** forbid attribution trailers in the example build prompt
  ([5f1c82b](https://github.com/zgeoff/boxxy/commit/5f1c82b15ae60ab9eb1835410811b98c1352e335))
- **train:** hold a merge that has no pull request or head to read
  ([635679a](https://github.com/zgeoff/boxxy/commit/635679adcf42020d8022f4c1b843c15e96b7d21d))
- **verifier:** require the gate as a check run and page the statuses
  ([d124c96](https://github.com/zgeoff/boxxy/commit/d124c96bb819e85c7cbbce9fde89e23ebd2dd504))

### Miscellaneous Chores

- delete the v1 packages and admit plugins and examples
  ([#456](https://github.com/zgeoff/boxxy/issues/456))
  ([9763ba6](https://github.com/zgeoff/boxxy/commit/9763ba6023f76cf09cd3080770fd01b15a6effb2))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/engine bumped to 0.9.0
    - @boxxy/kit bumped to 0.9.0
    - @boxxy/model bumped to 0.9.0
