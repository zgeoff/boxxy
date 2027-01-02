# Changelog

## [0.16.2](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.16.1...@boxxy/kit@0.16.2) (2027-01-02)


### Miscellaneous Chores

* **@boxxy/kit:** Synchronize boxxy versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @boxxy/model bumped to 0.16.2

## [0.16.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.16.0...@boxxy/kit@0.16.1) (2026-12-28)

### Features

- **dispatch:** carry on the same session after a not-now return
  ([#677](https://github.com/zgeoff/boxxy/issues/677))
  ([96ea3a5](https://github.com/zgeoff/boxxy/commit/96ea3a5c82dc5e7f5ae8f4c1da0ee32865f9c0a9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.16.1

## [0.16.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.15.1...@boxxy/kit@0.16.0) (2026-12-28)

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
    - @boxxy/model bumped to 0.16.0

## [0.15.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.15.0...@boxxy/kit@0.15.1) (2026-12-25)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.15.1

## [0.15.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.9...@boxxy/kit@0.15.0) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.15.0

## [0.14.9](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.8...@boxxy/kit@0.14.9) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.9

## [0.14.8](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.7...@boxxy/kit@0.14.8) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.8

## [0.14.7](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.6...@boxxy/kit@0.14.7) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.7

## [0.14.6](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.5...@boxxy/kit@0.14.6) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.6

## [0.14.5](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.4...@boxxy/kit@0.14.5) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.5

## [0.14.4](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.3...@boxxy/kit@0.14.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.4

## [0.14.3](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.2...@boxxy/kit@0.14.3) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.3

## [0.14.2](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.1...@boxxy/kit@0.14.2) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.2

## [0.14.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.14.0...@boxxy/kit@0.14.1) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.1

## [0.14.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.13.4...@boxxy/kit@0.14.0) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.14.0

## [0.13.4](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.13.3...@boxxy/kit@0.13.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.13.4

## [0.13.3](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.13.2...@boxxy/kit@0.13.3) (2026-12-22)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.13.3

## [0.13.2](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.13.1...@boxxy/kit@0.13.2) (2026-12-21)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.13.2

## [0.13.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.13.0...@boxxy/kit@0.13.1) (2026-12-20)

### Features

- let a message be a union, and watch and read ended items
  ([#594](https://github.com/zgeoff/boxxy/issues/594))
  ([10d162f](https://github.com/zgeoff/boxxy/commit/10d162f4512d190a207d01dac1c4767573493cad))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.13.1

## [0.13.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.12.1...@boxxy/kit@0.13.0) (2026-12-19)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.13.0

## [0.12.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.12.0...@boxxy/kit@0.12.1) (2026-12-19)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.12.1

## [0.12.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.11.2...@boxxy/kit@0.12.0) (2026-12-18)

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
    - @boxxy/model bumped to 0.12.0

## [0.11.2](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.11.1...@boxxy/kit@0.11.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.11.2

## [0.11.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.11.0...@boxxy/kit@0.11.1) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.11.1

## [0.11.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.10.2...@boxxy/kit@0.11.0) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.11.0

## [0.10.2](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.10.1...@boxxy/kit@0.10.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.10.2

## [0.10.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.10.0...@boxxy/kit@0.10.1) (2026-12-18)

### Features

- **kit:** let a flow's hold name the key a person may retry
  ([#569](https://github.com/zgeoff/boxxy/issues/569))
  ([4fec768](https://github.com/zgeoff/boxxy/commit/4fec768a8b87a8c1835e250c3908034be1313547))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.10.1

## [0.10.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.17...@boxxy/kit@0.10.0) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.10.0

## [0.9.17](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.16...@boxxy/kit@0.9.17) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.17

## [0.9.16](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.15...@boxxy/kit@0.9.16) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.16

## [0.9.15](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.14...@boxxy/kit@0.9.15) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.15

## [0.9.14](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.13...@boxxy/kit@0.9.14) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.14

## [0.9.13](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.12...@boxxy/kit@0.9.13) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.13

## [0.9.12](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.11...@boxxy/kit@0.9.12) (2026-12-12)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.12

## [0.9.11](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.10...@boxxy/kit@0.9.11) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.11

## [0.9.10](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.9...@boxxy/kit@0.9.10) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.10

## [0.9.9](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.8...@boxxy/kit@0.9.9) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.9

## [0.9.8](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.7...@boxxy/kit@0.9.8) (2026-12-11)

### Features

- **plugins:** wait for pending checks before a merge
  ([#500](https://github.com/zgeoff/boxxy/issues/500))
  ([a37edaf](https://github.com/zgeoff/boxxy/commit/a37edaf8e98745a221e0c5558ebc6720bbb9360d))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.8

## [0.9.7](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.6...@boxxy/kit@0.9.7) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.7

## [0.9.6](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.5...@boxxy/kit@0.9.6) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.6

## [0.9.5](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.4...@boxxy/kit@0.9.5) (2026-12-11)

### Features

- **server:** serve every contract call and run the dispatch loops
  ([#492](https://github.com/zgeoff/boxxy/issues/492))
  ([174404b](https://github.com/zgeoff/boxxy/commit/174404b047a126dd39888a7257ec437ec2743993))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.5

## [0.9.4](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.3...@boxxy/kit@0.9.4) (2026-12-10)

### Features

- **plugins:** run a hosted command as a step's process
  ([#490](https://github.com/zgeoff/boxxy/issues/490))
  ([b975959](https://github.com/zgeoff/boxxy/commit/b975959e12a58a85632be75dba61d023222a51e6))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.4

## [0.9.3](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.2...@boxxy/kit@0.9.3) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.3

## [0.9.2](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.1...@boxxy/kit@0.9.2) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.2

## [0.9.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.9.0...@boxxy/kit@0.9.1) (2026-12-10)

### Features

- **plugins:** merge pull requests at the heads a flow approved
  ([#484](https://github.com/zgeoff/boxxy/issues/484))
  ([2fe0cde](https://github.com/zgeoff/boxxy/commit/2fe0cdef8c83f9370e860cbd3bb23ba3ee44f0fc))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.1

## [0.9.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.8.0...@boxxy/kit@0.9.0) (2026-12-10)

### Features

- **server:** host plug-ins and serve the contract behind middleware
  ([#479](https://github.com/zgeoff/boxxy/issues/479))
  ([96093a5](https://github.com/zgeoff/boxxy/commit/96093a541189fef79915a77b4b38e1c158c8078a))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.9.0

## [0.8.0](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.7.4...@boxxy/kit@0.8.0) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.8.0

## [0.7.4](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.7.3...@boxxy/kit@0.7.4) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/kit:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.7.4

## [0.7.3](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.7.2...@boxxy/kit@0.7.3) (2026-12-10)

### Features

- **versions:** build a deployment and evaluate it in its own process
  ([#471](https://github.com/zgeoff/boxxy/issues/471))
  ([93a274e](https://github.com/zgeoff/boxxy/commit/93a274ebdfb67209b3d470a9f2233965447b60ad))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.7.3

## [0.7.2](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.7.1...@boxxy/kit@0.7.2) (2026-12-10)

### Features

- **testing:** drive a deployment's flows with history fixtures
  ([#468](https://github.com/zgeoff/boxxy/issues/468))
  ([fbadb5d](https://github.com/zgeoff/boxxy/commit/fbadb5dc9259e292a0157736167c74f19def416a))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.7.2

## [0.7.1](https://github.com/zgeoff/boxxy/compare/@boxxy/kit@0.7.0...@boxxy/kit@0.7.1) (2026-12-10)

### Features

- **engine:** evaluate a flow over an item's history
  ([#464](https://github.com/zgeoff/boxxy/issues/464))
  ([529bb2f](https://github.com/zgeoff/boxxy/commit/529bb2fb5e771198deb5ccdb7b4e12bf8a9ae56e))
- **kit:** add item types, flows, limits, pools and the deployment
  ([#463](https://github.com/zgeoff/boxxy/issues/463))
  ([9b90d9c](https://github.com/zgeoff/boxxy/commit/9b90d9c18105f5bf08ede293e9b560d85046598a))
- **kit:** add steps, workers, recipes, functions and processes
  ([#460](https://github.com/zgeoff/boxxy/issues/460))
  ([eed5a3c](https://github.com/zgeoff/boxxy/commit/eed5a3cbfbbfe9fc5addebcb2fe2a49a0c0ceb6a))
- **kit:** check a deployment and publish the kit
  ([#465](https://github.com/zgeoff/boxxy/issues/465))
  ([fd71cbc](https://github.com/zgeoff/boxxy/commit/fd71cbcf056919a7dd22795631f9dcc9fd829608))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/model bumped to 0.7.1
