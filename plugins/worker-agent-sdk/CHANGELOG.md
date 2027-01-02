# Changelog

## [0.16.2](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.16.1...@boxxy/worker-agent-sdk@0.16.2) (2027-01-02)


### Miscellaneous Chores

* **@boxxy/worker-agent-sdk:** Synchronize boxxy versions


### Dependencies

* The following workspace dependencies were updated
  * dependencies
    * @boxxy/kit bumped to 0.16.2
    * @boxxy/model bumped to 0.16.2
    * @boxxy/prompt-template bumped to 0.16.2

## [0.16.1](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.16.0...@boxxy/worker-agent-sdk@0.16.1) (2026-12-28)

### Features

- **dispatch:** carry on the same session after a not-now return
  ([#677](https://github.com/zgeoff/boxxy/issues/677))
  ([96ea3a5](https://github.com/zgeoff/boxxy/commit/96ea3a5c82dc5e7f5ae8f4c1da0ee32865f9c0a9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.16.1
    - @boxxy/model bumped to 0.16.1
    - @boxxy/prompt-template bumped to 0.16.1

## [0.16.0](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.15.1...@boxxy/worker-agent-sdk@0.16.0) (2026-12-28)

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
    - @boxxy/kit bumped to 0.16.0
    - @boxxy/model bumped to 0.16.0
    - @boxxy/prompt-template bumped to 0.16.0

## [0.15.1](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.15.0...@boxxy/worker-agent-sdk@0.15.1) (2026-12-25)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.15.1
    - @boxxy/model bumped to 0.15.1
    - @boxxy/prompt-template bumped to 0.15.1

## [0.15.0](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.9...@boxxy/worker-agent-sdk@0.15.0) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.15.0
    - @boxxy/model bumped to 0.15.0
    - @boxxy/prompt-template bumped to 0.15.0

## [0.14.9](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.8...@boxxy/worker-agent-sdk@0.14.9) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.9
    - @boxxy/model bumped to 0.14.9
    - @boxxy/prompt-template bumped to 0.14.9

## [0.14.8](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.7...@boxxy/worker-agent-sdk@0.14.8) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.8
    - @boxxy/model bumped to 0.14.8
    - @boxxy/prompt-template bumped to 0.14.8

## [0.14.7](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.6...@boxxy/worker-agent-sdk@0.14.7) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.7
    - @boxxy/model bumped to 0.14.7
    - @boxxy/prompt-template bumped to 0.14.7

## [0.14.6](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.5...@boxxy/worker-agent-sdk@0.14.6) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.6
    - @boxxy/model bumped to 0.14.6
    - @boxxy/prompt-template bumped to 0.14.6

## [0.14.5](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.4...@boxxy/worker-agent-sdk@0.14.5) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.5
    - @boxxy/model bumped to 0.14.5
    - @boxxy/prompt-template bumped to 0.14.5

## [0.14.4](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.3...@boxxy/worker-agent-sdk@0.14.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.4
    - @boxxy/model bumped to 0.14.4
    - @boxxy/prompt-template bumped to 0.14.4

## [0.14.3](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.2...@boxxy/worker-agent-sdk@0.14.3) (2026-12-23)

### Bug Fixes

- **server:** keep one item or worker from holding up dispatch
  ([#637](https://github.com/zgeoff/boxxy/issues/637))
  ([3b4fd37](https://github.com/zgeoff/boxxy/commit/3b4fd375bb63c6893ab3cca7d2765c8aea93d8fd))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.3
    - @boxxy/model bumped to 0.14.3
    - @boxxy/prompt-template bumped to 0.14.3

## [0.14.2](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.1...@boxxy/worker-agent-sdk@0.14.2) (2026-12-23)

### Bug Fixes

- trust a git folder only once git has finished it
  ([#641](https://github.com/zgeoff/boxxy/issues/641))
  ([6d000d8](https://github.com/zgeoff/boxxy/commit/6d000d82dd9898b1eb53a32baeeb630c6a645f96))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.2
    - @boxxy/model bumped to 0.14.2
    - @boxxy/prompt-template bumped to 0.14.2

## [0.14.1](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.14.0...@boxxy/worker-agent-sdk@0.14.1) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.1
    - @boxxy/model bumped to 0.14.1
    - @boxxy/prompt-template bumped to 0.14.1

## [0.14.0](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.13.4...@boxxy/worker-agent-sdk@0.14.0) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.14.0
    - @boxxy/model bumped to 0.14.0
    - @boxxy/prompt-template bumped to 0.14.0

## [0.13.4](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.13.3...@boxxy/worker-agent-sdk@0.13.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.13.4
    - @boxxy/model bumped to 0.13.4
    - @boxxy/prompt-template bumped to 0.13.4

## [0.13.3](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.13.2...@boxxy/worker-agent-sdk@0.13.3) (2026-12-22)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.13.3
    - @boxxy/model bumped to 0.13.3
    - @boxxy/prompt-template bumped to 0.13.3

## [0.13.2](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.13.1...@boxxy/worker-agent-sdk@0.13.2) (2026-12-21)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.13.2
    - @boxxy/model bumped to 0.13.2
    - @boxxy/prompt-template bumped to 0.13.2

## [0.13.1](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.13.0...@boxxy/worker-agent-sdk@0.13.1) (2026-12-20)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.13.1
    - @boxxy/model bumped to 0.13.1
    - @boxxy/prompt-template bumped to 0.13.1

## [0.13.0](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.12.1...@boxxy/worker-agent-sdk@0.13.0) (2026-12-19)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.13.0
    - @boxxy/model bumped to 0.13.0
    - @boxxy/prompt-template bumped to 0.13.0

## [0.12.1](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.12.0...@boxxy/worker-agent-sdk@0.12.1) (2026-12-19)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.12.1
    - @boxxy/model bumped to 0.12.1
    - @boxxy/prompt-template bumped to 0.12.1

## [0.12.0](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.11.2...@boxxy/worker-agent-sdk@0.12.0) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.12.0
    - @boxxy/model bumped to 0.12.0
    - @boxxy/prompt-template bumped to 0.12.0

## [0.11.2](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.11.1...@boxxy/worker-agent-sdk@0.11.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.11.2
    - @boxxy/model bumped to 0.11.2
    - @boxxy/prompt-template bumped to 0.11.2

## [0.11.1](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.11.0...@boxxy/worker-agent-sdk@0.11.1) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.11.1
    - @boxxy/model bumped to 0.11.1
    - @boxxy/prompt-template bumped to 0.11.1

## [0.11.0](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.10.2...@boxxy/worker-agent-sdk@0.11.0) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.11.0
    - @boxxy/model bumped to 0.11.0
    - @boxxy/prompt-template bumped to 0.11.0

## [0.10.2](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.10.1...@boxxy/worker-agent-sdk@0.10.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.10.2
    - @boxxy/model bumped to 0.10.2
    - @boxxy/prompt-template bumped to 0.10.2

## [0.10.1](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.10.0...@boxxy/worker-agent-sdk@0.10.1) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.10.1
    - @boxxy/model bumped to 0.10.1
    - @boxxy/prompt-template bumped to 0.10.1

## [0.10.0](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.17...@boxxy/worker-agent-sdk@0.10.0) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.10.0
    - @boxxy/model bumped to 0.10.0
    - @boxxy/prompt-template bumped to 0.10.0

## [0.9.17](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.16...@boxxy/worker-agent-sdk@0.9.17) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.17
    - @boxxy/model bumped to 0.9.17
    - @boxxy/prompt-template bumped to 0.9.17

## [0.9.16](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.15...@boxxy/worker-agent-sdk@0.9.16) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.16
    - @boxxy/model bumped to 0.9.16
    - @boxxy/prompt-template bumped to 0.9.16

## [0.9.15](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.14...@boxxy/worker-agent-sdk@0.9.15) (2026-12-15)

### Bug Fixes

- **dispatch:** forget an ended item's attempts ([#531](https://github.com/zgeoff/boxxy/issues/531))
  ([457cb38](https://github.com/zgeoff/boxxy/commit/457cb3846a09dfa5a1e1f7145e7e730da42aef91))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.15
    - @boxxy/model bumped to 0.9.15
    - @boxxy/prompt-template bumped to 0.9.15

## [0.9.14](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.13...@boxxy/worker-agent-sdk@0.9.14) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.14
    - @boxxy/model bumped to 0.9.14
    - @boxxy/prompt-template bumped to 0.9.14

## [0.9.13](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.12...@boxxy/worker-agent-sdk@0.9.13) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.13
    - @boxxy/model bumped to 0.9.13
    - @boxxy/prompt-template bumped to 0.9.13

## [0.9.12](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.11...@boxxy/worker-agent-sdk@0.9.12) (2026-12-12)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.12
    - @boxxy/model bumped to 0.9.12
    - @boxxy/prompt-template bumped to 0.9.12

## [0.9.11](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.10...@boxxy/worker-agent-sdk@0.9.11) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.11
    - @boxxy/model bumped to 0.9.11
    - @boxxy/prompt-template bumped to 0.9.11

## [0.9.10](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.9...@boxxy/worker-agent-sdk@0.9.10) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.10
    - @boxxy/model bumped to 0.9.10
    - @boxxy/prompt-template bumped to 0.9.10

## [0.9.9](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.8...@boxxy/worker-agent-sdk@0.9.9) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.9
    - @boxxy/model bumped to 0.9.9
    - @boxxy/prompt-template bumped to 0.9.9

## [0.9.8](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.7...@boxxy/worker-agent-sdk@0.9.8) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.8
    - @boxxy/model bumped to 0.9.8
    - @boxxy/prompt-template bumped to 0.9.8

## [0.9.7](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.6...@boxxy/worker-agent-sdk@0.9.7) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.7
    - @boxxy/model bumped to 0.9.7
    - @boxxy/prompt-template bumped to 0.9.7

## [0.9.6](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.5...@boxxy/worker-agent-sdk@0.9.6) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.6
    - @boxxy/model bumped to 0.9.6
    - @boxxy/prompt-template bumped to 0.9.6

## [0.9.5](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.4...@boxxy/worker-agent-sdk@0.9.5) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.5
    - @boxxy/model bumped to 0.9.5
    - @boxxy/prompt-template bumped to 0.9.5

## [0.9.4](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.3...@boxxy/worker-agent-sdk@0.9.4) (2026-12-10)

### Features

- **plugins:** run a hosted command as a step's process
  ([#490](https://github.com/zgeoff/boxxy/issues/490))
  ([b975959](https://github.com/zgeoff/boxxy/commit/b975959e12a58a85632be75dba61d023222a51e6))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.4
    - @boxxy/model bumped to 0.9.4
    - @boxxy/prompt-template bumped to 0.9.4

## [0.9.3](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.2...@boxxy/worker-agent-sdk@0.9.3) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/worker-agent-sdk:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.3
    - @boxxy/model bumped to 0.9.3
    - @boxxy/prompt-template bumped to 0.9.3

## [0.9.2](https://github.com/zgeoff/boxxy/compare/@boxxy/worker-agent-sdk@0.9.1...@boxxy/worker-agent-sdk@0.9.2) (2026-12-10)

### Features

- **plugins:** run agent steps on the claude agent sdk
  ([#486](https://github.com/zgeoff/boxxy/issues/486))
  ([7aabe92](https://github.com/zgeoff/boxxy/commit/7aabe9270feab5360d22bc41492988b3231e3729))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/kit bumped to 0.9.2
    - @boxxy/model bumped to 0.9.2
    - @boxxy/prompt-template bumped to 0.9.2
