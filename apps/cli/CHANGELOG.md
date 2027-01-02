# Changelog

## [0.16.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.16.1...@boxxy/cli@0.16.2) (2027-01-02)


### Miscellaneous Chores

* **@boxxy/cli:** Synchronize boxxy versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @boxxy/bundler-bun bumped to 0.16.2
    * @boxxy/contract bumped to 0.16.2
    * @boxxy/engine bumped to 0.16.2
    * @boxxy/model bumped to 0.16.2
    * @boxxy/versions bumped to 0.16.2

## [0.16.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.16.0...@boxxy/cli@0.16.1) (2026-12-28)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.16.1
    - @boxxy/contract bumped to 0.16.1
    - @boxxy/engine bumped to 0.16.1
    - @boxxy/model bumped to 0.16.1
    - @boxxy/versions bumped to 0.16.1

## [0.16.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.15.1...@boxxy/cli@0.16.0) (2026-12-28)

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
    - @boxxy/bundler-bun bumped to 0.16.0
    - @boxxy/contract bumped to 0.16.0
    - @boxxy/engine bumped to 0.16.0
    - @boxxy/model bumped to 0.16.0
    - @boxxy/versions bumped to 0.16.0

## [0.15.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.15.0...@boxxy/cli@0.15.1) (2026-12-25)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.15.1
    - @boxxy/contract bumped to 0.15.1
    - @boxxy/engine bumped to 0.15.1
    - @boxxy/model bumped to 0.15.1
    - @boxxy/versions bumped to 0.15.1

## [0.15.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.9...@boxxy/cli@0.15.0) (2026-12-24)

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
    - @boxxy/bundler-bun bumped to 0.15.0
    - @boxxy/contract bumped to 0.15.0
    - @boxxy/engine bumped to 0.15.0
    - @boxxy/model bumped to 0.15.0
    - @boxxy/versions bumped to 0.15.0

## [0.14.9](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.8...@boxxy/cli@0.14.9) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.9
    - @boxxy/contract bumped to 0.14.9
    - @boxxy/engine bumped to 0.14.9
    - @boxxy/model bumped to 0.14.9
    - @boxxy/versions bumped to 0.14.9

## [0.14.8](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.7...@boxxy/cli@0.14.8) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.8
    - @boxxy/contract bumped to 0.14.8
    - @boxxy/engine bumped to 0.14.8
    - @boxxy/model bumped to 0.14.8
    - @boxxy/versions bumped to 0.14.8

## [0.14.7](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.6...@boxxy/cli@0.14.7) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.7
    - @boxxy/contract bumped to 0.14.7
    - @boxxy/engine bumped to 0.14.7
    - @boxxy/model bumped to 0.14.7
    - @boxxy/versions bumped to 0.14.7

## [0.14.6](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.5...@boxxy/cli@0.14.6) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.6
    - @boxxy/contract bumped to 0.14.6
    - @boxxy/engine bumped to 0.14.6
    - @boxxy/model bumped to 0.14.6
    - @boxxy/versions bumped to 0.14.6

## [0.14.5](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.4...@boxxy/cli@0.14.5) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.5
    - @boxxy/contract bumped to 0.14.5
    - @boxxy/engine bumped to 0.14.5
    - @boxxy/model bumped to 0.14.5
    - @boxxy/versions bumped to 0.14.5

## [0.14.4](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.3...@boxxy/cli@0.14.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.4
    - @boxxy/contract bumped to 0.14.4
    - @boxxy/engine bumped to 0.14.4
    - @boxxy/model bumped to 0.14.4
    - @boxxy/versions bumped to 0.14.4

## [0.14.3](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.2...@boxxy/cli@0.14.3) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.3
    - @boxxy/contract bumped to 0.14.3
    - @boxxy/engine bumped to 0.14.3
    - @boxxy/model bumped to 0.14.3
    - @boxxy/versions bumped to 0.14.3

## [0.14.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.1...@boxxy/cli@0.14.2) (2026-12-23)

### Bug Fixes

- trust a git folder only once git has finished it
  ([#641](https://github.com/zgeoff/boxxy/issues/641))
  ([6d000d8](https://github.com/zgeoff/boxxy/commit/6d000d82dd9898b1eb53a32baeeb630c6a645f96))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.2
    - @boxxy/contract bumped to 0.14.2
    - @boxxy/engine bumped to 0.14.2
    - @boxxy/model bumped to 0.14.2
    - @boxxy/versions bumped to 0.14.2

## [0.14.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.14.0...@boxxy/cli@0.14.1) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.1
    - @boxxy/contract bumped to 0.14.1
    - @boxxy/engine bumped to 0.14.1
    - @boxxy/model bumped to 0.14.1
    - @boxxy/versions bumped to 0.14.1

## [0.14.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.13.4...@boxxy/cli@0.14.0) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.14.0
    - @boxxy/contract bumped to 0.14.0
    - @boxxy/engine bumped to 0.14.0
    - @boxxy/model bumped to 0.14.0
    - @boxxy/versions bumped to 0.14.0

## [0.13.4](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.13.3...@boxxy/cli@0.13.4) (2026-12-23)

### Performance Improvements

- **store:** stop each dispatch pass from scanning every item
  ([#622](https://github.com/zgeoff/boxxy/issues/622))
  ([a006165](https://github.com/zgeoff/boxxy/commit/a0061650ce1e0c7315d4c29b9d621a2aa2338912))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.13.4
    - @boxxy/contract bumped to 0.13.4
    - @boxxy/engine bumped to 0.13.4
    - @boxxy/model bumped to 0.13.4
    - @boxxy/versions bumped to 0.13.4

## [0.13.3](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.13.2...@boxxy/cli@0.13.3) (2026-12-22)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.13.3
    - @boxxy/contract bumped to 0.13.3
    - @boxxy/engine bumped to 0.13.3
    - @boxxy/model bumped to 0.13.3
    - @boxxy/versions bumped to 0.13.3

## [0.13.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.13.1...@boxxy/cli@0.13.2) (2026-12-21)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.13.2
    - @boxxy/contract bumped to 0.13.2
    - @boxxy/engine bumped to 0.13.2
    - @boxxy/model bumped to 0.13.2
    - @boxxy/versions bumped to 0.13.2

## [0.13.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.13.0...@boxxy/cli@0.13.1) (2026-12-20)

### Features

- let a message be a union, and watch and read ended items
  ([#594](https://github.com/zgeoff/boxxy/issues/594))
  ([10d162f](https://github.com/zgeoff/boxxy/commit/10d162f4512d190a207d01dac1c4767573493cad))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.13.1
    - @boxxy/contract bumped to 0.13.1
    - @boxxy/engine bumped to 0.13.1
    - @boxxy/model bumped to 0.13.1
    - @boxxy/versions bumped to 0.13.1

## [0.13.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.12.1...@boxxy/cli@0.13.0) (2026-12-19)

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

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.13.0
    - @boxxy/contract bumped to 0.13.0
    - @boxxy/engine bumped to 0.13.0
    - @boxxy/model bumped to 0.13.0
    - @boxxy/versions bumped to 0.13.0

## [0.12.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.12.0...@boxxy/cli@0.12.1) (2026-12-19)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.12.1
    - @boxxy/contract bumped to 0.12.1
    - @boxxy/engine bumped to 0.12.1
    - @boxxy/model bumped to 0.12.1
    - @boxxy/versions bumped to 0.12.1

## [0.12.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.11.2...@boxxy/cli@0.12.0) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.12.0
    - @boxxy/contract bumped to 0.12.0
    - @boxxy/engine bumped to 0.12.0
    - @boxxy/model bumped to 0.12.0
    - @boxxy/versions bumped to 0.12.0

## [0.11.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.11.1...@boxxy/cli@0.11.2) (2026-12-18)

### Bug Fixes

- **contract:** drop the base commit that draft.put ignores
  ([ed1b939](https://github.com/zgeoff/boxxy/commit/ed1b939d185a578271bc8ea6107d5dbf7b62b0db))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.11.2
    - @boxxy/contract bumped to 0.11.2
    - @boxxy/engine bumped to 0.11.2
    - @boxxy/model bumped to 0.11.2
    - @boxxy/versions bumped to 0.11.2

## [0.11.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.11.0...@boxxy/cli@0.11.1) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.11.1
    - @boxxy/contract bumped to 0.11.1
    - @boxxy/engine bumped to 0.11.1
    - @boxxy/model bumped to 0.11.1
    - @boxxy/versions bumped to 0.11.1

## [0.11.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.10.2...@boxxy/cli@0.11.0) (2026-12-18)

### ⚠ BREAKING CHANGES

- **dispatch:** name the last return reason in holds and item.why

### Features

- **dispatch:** name the last return reason in holds and item.why
  ([df83f25](https://github.com/zgeoff/boxxy/commit/df83f2552537765c70da608a1e954e14cc146f17))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.11.0
    - @boxxy/contract bumped to 0.11.0
    - @boxxy/engine bumped to 0.11.0
    - @boxxy/model bumped to 0.11.0
    - @boxxy/versions bumped to 0.11.0

## [0.10.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.10.1...@boxxy/cli@0.10.2) (2026-12-18)

### Bug Fixes

- refuse a body key in an item's fields
  ([f95a4e7](https://github.com/zgeoff/boxxy/commit/f95a4e70ae1478c0cdf6c624e0cef1f0704c6848))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.10.2
    - @boxxy/contract bumped to 0.10.2
    - @boxxy/engine bumped to 0.10.2
    - @boxxy/model bumped to 0.10.2
    - @boxxy/versions bumped to 0.10.2

## [0.10.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.10.0...@boxxy/cli@0.10.1) (2026-12-18)

### Features

- **kit:** let a flow's hold name the key a person may retry
  ([#569](https://github.com/zgeoff/boxxy/issues/569))
  ([4fec768](https://github.com/zgeoff/boxxy/commit/4fec768a8b87a8c1835e250c3908034be1313547))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.10.1
    - @boxxy/contract bumped to 0.10.1
    - @boxxy/engine bumped to 0.10.1
    - @boxxy/model bumped to 0.10.1
    - @boxxy/versions bumped to 0.10.1

## [0.10.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.17...@boxxy/cli@0.10.0) (2026-12-17)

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
    - @boxxy/bundler-bun bumped to 0.10.0
    - @boxxy/contract bumped to 0.10.0
    - @boxxy/engine bumped to 0.10.0
    - @boxxy/model bumped to 0.10.0
    - @boxxy/versions bumped to 0.10.0

## [0.9.17](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.16...@boxxy/cli@0.9.17) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.17
    - @boxxy/contract bumped to 0.9.17
    - @boxxy/engine bumped to 0.9.17
    - @boxxy/model bumped to 0.9.17
    - @boxxy/versions bumped to 0.9.17

## [0.9.16](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.15...@boxxy/cli@0.9.16) (2026-12-15)

### Features

- **contract:** add item.watch with an awaiting filter
  ([#534](https://github.com/zgeoff/boxxy/issues/534))
  ([286e70e](https://github.com/zgeoff/boxxy/commit/286e70e51187458f3e3176051be6c97a0ad8a4d1))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.16
    - @boxxy/contract bumped to 0.9.16
    - @boxxy/engine bumped to 0.9.16
    - @boxxy/model bumped to 0.9.16
    - @boxxy/versions bumped to 0.9.16

## [0.9.15](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.14...@boxxy/cli@0.9.15) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.15
    - @boxxy/contract bumped to 0.9.15
    - @boxxy/engine bumped to 0.9.15
    - @boxxy/model bumped to 0.9.15
    - @boxxy/versions bumped to 0.9.15

## [0.9.14](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.13...@boxxy/cli@0.9.14) (2026-12-14)

### Features

- **cli:** show run progress and compare tries with --human
  ([#521](https://github.com/zgeoff/boxxy/issues/521))
  ([7c1e889](https://github.com/zgeoff/boxxy/commit/7c1e88963562fc3f1f3bc70f9ec4181efc60ddd5))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.14
    - @boxxy/contract bumped to 0.9.14
    - @boxxy/engine bumped to 0.9.14
    - @boxxy/model bumped to 0.9.14
    - @boxxy/versions bumped to 0.9.14

## [0.9.13](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.12...@boxxy/cli@0.9.13) (2026-12-14)

### Features

- **server:** restore the owner's auth admin procedures and commands
  ([#517](https://github.com/zgeoff/boxxy/issues/517))
  ([06f94be](https://github.com/zgeoff/boxxy/commit/06f94be0d08fa29cb784d5897be5fa5ab267105d))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.13
    - @boxxy/contract bumped to 0.9.13
    - @boxxy/engine bumped to 0.9.13
    - @boxxy/model bumped to 0.9.13
    - @boxxy/versions bumped to 0.9.13

## [0.9.12](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.11...@boxxy/cli@0.9.12) (2026-12-12)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.12
    - @boxxy/contract bumped to 0.9.12
    - @boxxy/engine bumped to 0.9.12
    - @boxxy/model bumped to 0.9.12
    - @boxxy/versions bumped to 0.9.12

## [0.9.11](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.10...@boxxy/cli@0.9.11) (2026-12-11)

### Bug Fixes

- **server:** refuse the unbuilt plan truthfully and hide its tool
  ([#508](https://github.com/zgeoff/boxxy/issues/508))
  ([db61fc5](https://github.com/zgeoff/boxxy/commit/db61fc51267cd445ab0ece452d936d99f4c4ec48))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.11
    - @boxxy/contract bumped to 0.9.11
    - @boxxy/engine bumped to 0.9.11
    - @boxxy/model bumped to 0.9.11
    - @boxxy/versions bumped to 0.9.11

## [0.9.10](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.9...@boxxy/cli@0.9.10) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.10
    - @boxxy/contract bumped to 0.9.10
    - @boxxy/engine bumped to 0.9.10
    - @boxxy/model bumped to 0.9.10
    - @boxxy/versions bumped to 0.9.10

## [0.9.9](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.8...@boxxy/cli@0.9.9) (2026-12-11)

### Features

- **server:** file a try as a copy of a past item
  ([#503](https://github.com/zgeoff/boxxy/issues/503))
  ([a0d6e69](https://github.com/zgeoff/boxxy/commit/a0d6e69bbc92bb6bac29121c68fee95af42ee2ba))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.9
    - @boxxy/contract bumped to 0.9.9
    - @boxxy/engine bumped to 0.9.9
    - @boxxy/model bumped to 0.9.9
    - @boxxy/versions bumped to 0.9.9

## [0.9.8](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.7...@boxxy/cli@0.9.8) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.8
    - @boxxy/contract bumped to 0.9.8
    - @boxxy/engine bumped to 0.9.8
    - @boxxy/model bumped to 0.9.8
    - @boxxy/versions bumped to 0.9.8

## [0.9.7](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.6...@boxxy/cli@0.9.7) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.7
    - @boxxy/contract bumped to 0.9.7
    - @boxxy/engine bumped to 0.9.7
    - @boxxy/model bumped to 0.9.7
    - @boxxy/versions bumped to 0.9.7

## [0.9.6](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.5...@boxxy/cli@0.9.6) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.6
    - @boxxy/contract bumped to 0.9.6
    - @boxxy/engine bumped to 0.9.6
    - @boxxy/model bumped to 0.9.6
    - @boxxy/versions bumped to 0.9.6

## [0.9.5](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.4...@boxxy/cli@0.9.5) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.5
    - @boxxy/contract bumped to 0.9.5
    - @boxxy/engine bumped to 0.9.5
    - @boxxy/model bumped to 0.9.5
    - @boxxy/versions bumped to 0.9.5

## [0.9.4](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.3...@boxxy/cli@0.9.4) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.4
    - @boxxy/contract bumped to 0.9.4
    - @boxxy/engine bumped to 0.9.4
    - @boxxy/model bumped to 0.9.4
    - @boxxy/versions bumped to 0.9.4

## [0.9.3](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.2...@boxxy/cli@0.9.3) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.3
    - @boxxy/contract bumped to 0.9.3
    - @boxxy/engine bumped to 0.9.3
    - @boxxy/model bumped to 0.9.3
    - @boxxy/versions bumped to 0.9.3

## [0.9.2](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.1...@boxxy/cli@0.9.2) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.2
    - @boxxy/contract bumped to 0.9.2
    - @boxxy/engine bumped to 0.9.2
    - @boxxy/model bumped to 0.9.2
    - @boxxy/versions bumped to 0.9.2

## [0.9.1](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.9.0...@boxxy/cli@0.9.1) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.1
    - @boxxy/contract bumped to 0.9.1
    - @boxxy/engine bumped to 0.9.1
    - @boxxy/model bumped to 0.9.1
    - @boxxy/versions bumped to 0.9.1

## [0.9.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.8.0...@boxxy/cli@0.9.0) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/cli:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/bundler-bun bumped to 0.9.0
    - @boxxy/contract bumped to 0.9.0
    - @boxxy/engine bumped to 0.9.0
    - @boxxy/model bumped to 0.9.0
    - @boxxy/versions bumped to 0.9.0

## [0.8.0](https://github.com/zgeoff/boxxy/compare/@boxxy/cli@0.7.4...@boxxy/cli@0.8.0) (2026-12-10)

### ⚠ BREAKING CHANGES

- boxxy v1 is gone; the CLI, the server and their packages no longer build or release from this
  repo.
- bump oxlint-config and reach git through an adapter
  ([#434](https://github.com/zgeoff/boxxy/issues/434))

### Features

- **api:** let a session list and read the items of its repo
  ([c1ff07c](https://github.com/zgeoff/boxxy/commit/c1ff07c940a9b3554e454c973c246cf671b093ec))
- **api:** return attempt summaries and add attempt get for the full row
  ([#315](https://github.com/zgeoff/boxxy/issues/315))
  ([dc30b65](https://github.com/zgeoff/boxxy/commit/dc30b65de0920b37706bcd756a06c71fd1af08df))
- **auth:** move the mcp oauth server to @zgeoff/mcp-auth
  ([#103](https://github.com/zgeoff/boxxy/issues/103))
  ([889da8e](https://github.com/zgeoff/boxxy/commit/889da8ec9bfceeb239e225c255d244054d2a9bda))
- **cli:** build, check and plan a deployment from the contract
  ([#476](https://github.com/zgeoff/boxxy/issues/476))
  ([32656d7](https://github.com/zgeoff/boxxy/commit/32656d781b976105097e62c202a105487ce013b7))
- **cli:** name the evidence kind of a long log in the session guide
  ([ef764d7](https://github.com/zgeoff/boxxy/commit/ef764d7a3b408ba35b8ce333c512a16031d9a43d))
- **cli:** name the item reads in the session guide and verify them
  ([3803e8b](https://github.com/zgeoff/boxxy/commit/3803e8b2c185509f5fd9c475d08ea681725598c8))
- **cli:** tell a session where its input is and how to cite evidence
  ([286934c](https://github.com/zgeoff/boxxy/commit/286934cafdee2b7344b75a8e5eca9e503f34410d))
- describe each feature as a map, on the new wringer
  ([#445](https://github.com/zgeoff/boxxy/issues/445))
  ([dea6df2](https://github.com/zgeoff/boxxy/commit/dea6df21611b06e77b777a07237162a9ce548c66))
- **dispatch:** delete the attempt of a spawn refused for capacity
  ([#317](https://github.com/zgeoff/boxxy/issues/317))
  ([0363488](https://github.com/zgeoff/boxxy/commit/036348894af5a545706aa711044a642a74936526))
- **dispatch:** file, list and release held items
  ([8b43b30](https://github.com/zgeoff/boxxy/commit/8b43b305c89d1f3dcced47779634441830f3f3fd))
- **dispatch:** give a retry what the failed attempt left
  ([#377](https://github.com/zgeoff/boxxy/issues/377))
  ([f465cbe](https://github.com/zgeoff/boxxy/commit/f465cbe1ccce966727abdef51f34c525df28afa6))
- **dispatch:** record why a session ended, and iso runner times
  ([#332](https://github.com/zgeoff/boxxy/issues/332))
  ([fb2eac1](https://github.com/zgeoff/boxxy/commit/fb2eac18f514b8bf837bef15d06806a24739eacc))
- **dispatch:** save each attempt's transcript before cleanup forgets it
  ([#373](https://github.com/zgeoff/boxxy/issues/373))
  ([92bf3ce](https://github.com/zgeoff/boxxy/commit/92bf3ced3a7081641093be9d909e550b3e88b552))
- file a build's open item in the repo it names ([#433](https://github.com/zgeoff/boxxy/issues/433))
  ([c8e2be2](https://github.com/zgeoff/boxxy/commit/c8e2be2e625b39ddd0e77bb8bfc6a0d45d8b7902))
- **item:** add the item body and build the launch prompt from it
  ([#94](https://github.com/zgeoff/boxxy/issues/94))
  ([ad95f62](https://github.com/zgeoff/boxxy/commit/ad95f621adc62bec07a941c79cfbc8942fcbc2f1))
- let a build cite a check that has not finished
  ([#379](https://github.com/zgeoff/boxxy/issues/379))
  ([4b5f9fc](https://github.com/zgeoff/boxxy/commit/4b5f9fc2372e5726a0eb70ed66320bdc4dc5ab48))
- number each item with a short reference ([#279](https://github.com/zgeoff/boxxy/issues/279))
  ([a02557f](https://github.com/zgeoff/boxxy/commit/a02557f9b2e9655843ebe874e725ee414a8ea2f9))
- record check and verdict evidence from github ([#288](https://github.com/zgeoff/boxxy/issues/288))
  ([cc6eec2](https://github.com/zgeoff/boxxy/commit/cc6eec2de0b20f58439fa7b3b978561dc9c4949b))
- **rules:** add step gates, skips and criterion tags
  ([#183](https://github.com/zgeoff/boxxy/issues/183))
  ([bc4033f](https://github.com/zgeoff/boxxy/commit/bc4033f20dec573d0d3dad7a22eafa5887dc5087))
- **runner:** record each pause and resume, and notice a long pause
  ([#173](https://github.com/zgeoff/boxxy/issues/173))
  ([dc2d9c6](https://github.com/zgeoff/boxxy/commit/dc2d9c6eab4d67d8a9cc218e6d3d4e8645e94fb2))
- **server:** give item_get and item_list a short default view
  ([#330](https://github.com/zgeoff/boxxy/issues/330))
  ([b52bc09](https://github.com/zgeoff/boxxy/commit/b52bc090ba5e75c2890d031a9db946df81250305))
- **server:** let the notice session register itself
  ([97140bc](https://github.com/zgeoff/boxxy/commit/97140bc254b2c34adf5ebda91799991aa4cffcd1))
- **server:** let the owner set and clear the security mark
  ([baa4439](https://github.com/zgeoff/boxxy/commit/baa4439a5d98eea4b177bf7e3d9b33db153627e8))
- **server:** serve the owner mcp tools on a public oauth door
  ([#91](https://github.com/zgeoff/boxxy/issues/91))
  ([ebacd1c](https://github.com/zgeoff/boxxy/commit/ebacd1c1f7d86567326a405ce273992faed3f046))
- **ships:** add the ship watch and the shipped wait
  ([#185](https://github.com/zgeoff/boxxy/issues/185))
  ([75e3a90](https://github.com/zgeoff/boxxy/commit/75e3a905760d5b3932805090f3137a8bc052637f))
- **system-tests:** add the verify harness and three journeys
  ([#93](https://github.com/zgeoff/boxxy/issues/93))
  ([732cc7f](https://github.com/zgeoff/boxxy/commit/732cc7f7b920bc5bd09f86d7d2e353302734ee30))
- **verify:** add owner mcp journey and a prod target
  ([#123](https://github.com/zgeoff/boxxy/issues/123))
  ([2b6eb85](https://github.com/zgeoff/boxxy/commit/2b6eb8523aacc9ee8bd0175ca4454695a9146cde))
- **verify:** move to wringer 0.3 and add four journeys
  ([#117](https://github.com/zgeoff/boxxy/issues/117))
  ([274d32b](https://github.com/zgeoff/boxxy/commit/274d32b7a8a72dd4f6680620deba0e91edcc1d65))
- wire owner sign-off into the merge job ([#226](https://github.com/zgeoff/boxxy/issues/226))
  ([22516cd](https://github.com/zgeoff/boxxy/commit/22516cd4f3b38f66ad26f01dc447087f6ce800e2))

### Bug Fixes

- **cli:** check the skills folder just before each skill's copy
  ([b3364ec](https://github.com/zgeoff/boxxy/commit/b3364ec892da80c115e35e6469e560a24299b411))
- **cli:** create .agents/skills when a workspace lacks it
  ([#156](https://github.com/zgeoff/boxxy/issues/156))
  ([ec07183](https://github.com/zgeoff/boxxy/commit/ec071839c94bdb2402df1a0fe7ac6e4bfb938db2))
- **cli:** install skills into .agents/skills and keep committed skills
  ([#148](https://github.com/zgeoff/boxxy/issues/148))
  ([a9afeaf](https://github.com/zgeoff/boxxy/commit/a9afeaf9b6cba7deb9140f11a699ebb644790ca8))
- **cli:** keep the server-starting test helpers out of the tarball
  ([bcbf3ad](https://github.com/zgeoff/boxxy/commit/bcbf3ade494eb11ab513c57c45221310b40f57e2))
- **cli:** keep the skills git from inheriting repository variables
  ([5d19e23](https://github.com/zgeoff/boxxy/commit/5d19e23216371126f1dcbdc544388ea5b4cf55e1))
- **cli:** point builders at test and live-check evidence only
  ([#367](https://github.com/zgeoff/boxxy/issues/367))
  ([5630a40](https://github.com/zgeoff/boxxy/commit/5630a403a0b8ce55a2df5e4e2a8d98cdda9247af))
- **cli:** read a help word that is a flag value as the value
  ([0e3af21](https://github.com/zgeoff/boxxy/commit/0e3af211b46c5ae6fc8f7b0db32a2d35f78d08f2))
- **cli:** refuse to install skills through a linked skills folder
  ([61efe00](https://github.com/zgeoff/boxxy/commit/61efe001d46a5733a56cddf9136a2b2a5da2f38c))
- **cli:** report a skill as missing when its copy fails
  ([b00ea48](https://github.com/zgeoff/boxxy/commit/b00ea481479d6a3949ad0ff268b8b7299d1f75c8))
- **cli:** tell a worker session how to close out
  ([7d397e2](https://github.com/zgeoff/boxxy/commit/7d397e2919e652d825e40f83cebb4ac55e0716b0))
- **closeout:** let triage leave the acceptance list to design
  ([#391](https://github.com/zgeoff/boxxy/issues/391))
  ([9c5989e](https://github.com/zgeoff/boxxy/commit/9c5989e278fb37bc4581bb05d05aa41ecc4d3011))
- **contract:** drop the held bind answer that no server sends
  ([9dff204](https://github.com/zgeoff/boxxy/commit/9dff204ea202f6338ddd2f1b521693fa7ce2de76))
- **contract:** name --limit and --after in the list usage lines
  ([#296](https://github.com/zgeoff/boxxy/issues/296))
  ([401ba8f](https://github.com/zgeoff/boxxy/commit/401ba8fa5c7c5a7e274c0863e7d75510e9a190ef))
- **dispatch:** record why atc refused a no-capacity attempt
  ([#176](https://github.com/zgeoff/boxxy/issues/176))
  ([f8f6607](https://github.com/zgeoff/boxxy/commit/f8f6607e19e05cb7a62b52875a57ef11d246849f))
- **model:** count the pull request of any build toward an ended item
  ([#366](https://github.com/zgeoff/boxxy/issues/366))
  ([b800217](https://github.com/zgeoff/boxxy/commit/b80021792aff7eb13f0f8d4cd235359daad3afb0))
- **verify:** flag only the features a change can reach
  ([#302](https://github.com/zgeoff/boxxy/issues/302))
  ([0b16994](https://github.com/zgeoff/boxxy/commit/0b1699489464d0507486dbb3516e1649da213a24))

### Reverts

- restore the system-tests package
  ([3fa7e41](https://github.com/zgeoff/boxxy/commit/3fa7e41906f18190c0a813dce547ce66908194ab))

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
    - @boxxy/bundler-bun bumped to 0.8.0
    - @boxxy/contract bumped to 0.8.0
    - @boxxy/engine bumped to 0.8.0
    - @boxxy/model bumped to 0.8.0
    - @boxxy/versions bumped to 0.8.0
