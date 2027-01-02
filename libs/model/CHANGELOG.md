# Changelog

## [0.16.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.16.1...@boxxy/model@0.16.2) (2027-01-02)


### Miscellaneous Chores

* **@boxxy/model:** Synchronize boxxy versions

## [0.16.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.16.0...@boxxy/model@0.16.1) (2026-12-28)

### Features

- **dispatch:** carry on the same session after a not-now return
  ([#677](https://github.com/zgeoff/boxxy/issues/677))
  ([96ea3a5](https://github.com/zgeoff/boxxy/commit/96ea3a5c82dc5e7f5ae8f4c1da0ee32865f9c0a9))

## [0.16.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.15.1...@boxxy/model@0.16.0) (2026-12-28)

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

## [0.15.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.15.0...@boxxy/model@0.15.1) (2026-12-25)

### Features

- **model:** let a worker report that its host is down
  ([#663](https://github.com/zgeoff/boxxy/issues/663))
  ([2ef7337](https://github.com/zgeoff/boxxy/commit/2ef733725d03b0ddc7434d0bb066854aefcb221e))
- **model:** let a worker report that its host is unavailable
  ([2ef7337](https://github.com/zgeoff/boxxy/commit/2ef733725d03b0ddc7434d0bb066854aefcb221e))

## [0.15.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.9...@boxxy/model@0.15.0) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.9](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.8...@boxxy/model@0.14.9) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.8](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.7...@boxxy/model@0.14.8) (2026-12-24)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.7](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.6...@boxxy/model@0.14.7) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.6](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.5...@boxxy/model@0.14.6) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.5](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.4...@boxxy/model@0.14.5) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.4](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.3...@boxxy/model@0.14.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.3](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.2...@boxxy/model@0.14.3) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.1...@boxxy/model@0.14.2) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.14.0...@boxxy/model@0.14.1) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.14.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.13.4...@boxxy/model@0.14.0) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.13.4](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.13.3...@boxxy/model@0.13.4) (2026-12-23)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.13.3](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.13.2...@boxxy/model@0.13.3) (2026-12-22)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.13.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.13.1...@boxxy/model@0.13.2) (2026-12-21)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.13.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.13.0...@boxxy/model@0.13.1) (2026-12-20)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.13.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.12.1...@boxxy/model@0.13.0) (2026-12-19)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.12.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.12.0...@boxxy/model@0.12.1) (2026-12-19)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.12.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.11.2...@boxxy/model@0.12.0) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.11.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.11.1...@boxxy/model@0.11.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.11.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.11.0...@boxxy/model@0.11.1) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.11.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.10.2...@boxxy/model@0.11.0) (2026-12-18)

### ⚠ BREAKING CHANGES

- **dispatch:** name the last return reason in holds and item.why

### Features

- **dispatch:** name the last return reason in holds and item.why
  ([df83f25](https://github.com/zgeoff/boxxy/commit/df83f2552537765c70da608a1e954e14cc146f17))

## [0.10.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.10.1...@boxxy/model@0.10.2) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.10.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.10.0...@boxxy/model@0.10.1) (2026-12-18)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.10.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.17...@boxxy/model@0.10.0) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.17](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.16...@boxxy/model@0.9.17) (2026-12-17)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.16](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.15...@boxxy/model@0.9.16) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.15](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.14...@boxxy/model@0.9.15) (2026-12-15)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.14](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.13...@boxxy/model@0.9.14) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.13](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.12...@boxxy/model@0.9.13) (2026-12-14)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.12](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.11...@boxxy/model@0.9.12) (2026-12-12)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.11](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.10...@boxxy/model@0.9.11) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.10](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.9...@boxxy/model@0.9.10) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.9](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.8...@boxxy/model@0.9.9) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.8](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.7...@boxxy/model@0.9.8) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.7](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.6...@boxxy/model@0.9.7) (2026-12-11)

### Features

- **server:** hold a try's items when its draft expires
  ([#498](https://github.com/zgeoff/boxxy/issues/498))
  ([e8fad02](https://github.com/zgeoff/boxxy/commit/e8fad02178ba2c69c72ea09ade0f480de8bc5650))

## [0.9.6](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.5...@boxxy/model@0.9.6) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.5](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.4...@boxxy/model@0.9.5) (2026-12-11)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.4](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.3...@boxxy/model@0.9.4) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.3](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.2...@boxxy/model@0.9.3) (2026-12-10)

### Features

- **dispatch:** store items, refresh them, route through the evaluator
  ([#488](https://github.com/zgeoff/boxxy/issues/488))
  ([2e9887b](https://github.com/zgeoff/boxxy/commit/2e9887b86ad43c8d0917faad307f67ca93c83a14))

## [0.9.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.1...@boxxy/model@0.9.2) (2026-12-10)

### Features

- **plugins:** run agent steps on the claude agent sdk
  ([#486](https://github.com/zgeoff/boxxy/issues/486))
  ([7aabe92](https://github.com/zgeoff/boxxy/commit/7aabe9270feab5360d22bc41492988b3231e3729))

## [0.9.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.9.0...@boxxy/model@0.9.1) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.9.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.8.0...@boxxy/model@0.9.0) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.8.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.7.4...@boxxy/model@0.8.0) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.7.4](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.7.3...@boxxy/model@0.7.4) (2026-12-10)

### Features

- **dispatch:** run attempts through the worker port
  ([#472](https://github.com/zgeoff/boxxy/issues/472))
  ([5b334dd](https://github.com/zgeoff/boxxy/commit/5b334dda0e9af204da725c091e680ff322dd6bbb))

## [0.7.3](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.7.2...@boxxy/model@0.7.3) (2026-12-10)

### Features

- **versions:** build a deployment and evaluate it in its own process
  ([#471](https://github.com/zgeoff/boxxy/issues/471))
  ([93a274e](https://github.com/zgeoff/boxxy/commit/93a274ebdfb67209b3d470a9f2233965447b60ad))

## [0.7.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.7.1...@boxxy/model@0.7.2) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.7.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.7.0...@boxxy/model@0.7.1) (2026-12-10)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.7.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.6.0...@boxxy/model@0.7.0) (2026-12-09)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

## [0.6.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.5.0...@boxxy/model@0.6.0) (2026-12-09)

### ⚠ BREAKING CHANGES

- boxxy v1 is gone; the CLI, the server and their packages no longer build or release from this
  repo.
- bump oxlint-config and reach git through an adapter
  ([#434](https://github.com/zgeoff/boxxy/issues/434))
- **spawn:** scope credentialed agents with spawn.agents
  ([#178](https://github.com/zgeoff/boxxy/issues/178))

### Features

- add check and verdict evidence kinds to the model
  ([#285](https://github.com/zgeoff/boxxy/issues/285))
  ([19021f1](https://github.com/zgeoff/boxxy/commit/19021f112f891b9e8f54636b5309b829a6f28b76))
- **api:** return attempt summaries and add attempt get for the full row
  ([#315](https://github.com/zgeoff/boxxy/issues/315))
  ([dc30b65](https://github.com/zgeoff/boxxy/commit/dc30b65de0920b37706bcd756a06c71fd1af08df))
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
- **model:** add the fact types and their schemas
  ([#458](https://github.com/zgeoff/boxxy/issues/458))
  ([7b4801f](https://github.com/zgeoff/boxxy/commit/7b4801f1d77b57b3ef244c6e33b9f37246557708))
- **model:** add the review, verify and merge ports and loader checks
  ([dd3a810](https://github.com/zgeoff/boxxy/commit/dd3a810e811a49abb235cc38dbf78857491c82a1))
- **notices:** retry notices with backoff and keep each key on its row
  ([#89](https://github.com/zgeoff/boxxy/issues/89))
  ([b172a2b](https://github.com/zgeoff/boxxy/commit/b172a2bc47610f1a3ddf246a9123db6898358f07))
- number each item with a short reference ([#279](https://github.com/zgeoff/boxxy/issues/279))
  ([a02557f](https://github.com/zgeoff/boxxy/commit/a02557f9b2e9655843ebe874e725ee414a8ea2f9))
- **pepys:** start merge at the merge claim and sum unrelated lines
  ([6664249](https://github.com/zgeoff/boxxy/commit/66642490f633a183f0ac9425e0ffcf07122f2956))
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
- **server:** give item_get and item_list a short default view
  ([#330](https://github.com/zgeoff/boxxy/issues/330))
  ([b52bc09](https://github.com/zgeoff/boxxy/commit/b52bc090ba5e75c2890d031a9db946df81250305))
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
- **verify:** move to wringer 0.3 and add four journeys
  ([#117](https://github.com/zgeoff/boxxy/issues/117))
  ([274d32b](https://github.com/zgeoff/boxxy/commit/274d32b7a8a72dd4f6680620deba0e91edcc1d65))
- wire owner sign-off into the merge job ([#226](https://github.com/zgeoff/boxxy/issues/226))
  ([22516cd](https://github.com/zgeoff/boxxy/commit/22516cd4f3b38f66ad26f01dc447087f6ce800e2))

### Bug Fixes

- **api:** hide kept sessions and hidden relations from session reads
  ([0c141ce](https://github.com/zgeoff/boxxy/commit/0c141ce62d9920318996444f0c08f8749799bd77))
- **closeout:** let a design order the open items it files
  ([#141](https://github.com/zgeoff/boxxy/issues/141))
  ([4d4d432](https://github.com/zgeoff/boxxy/commit/4d4d43263a4964decbe6e261bf2c2e91de3f71c5))
- **closeout:** let triage leave the acceptance list to design
  ([#391](https://github.com/zgeoff/boxxy/issues/391))
  ([9c5989e](https://github.com/zgeoff/boxxy/commit/9c5989e278fb37bc4581bb05d05aa41ecc4d3011))
- **dispatch:** carry the fallback flag on a reconciled start
  ([e64b901](https://github.com/zgeoff/boxxy/commit/e64b901ef13eecf3e607bbdbf87fd06445930ea9))
- **dispatch:** end a silent agent-mode attempt only at the silence limit
  ([#139](https://github.com/zgeoff/boxxy/issues/139))
  ([d55fa2a](https://github.com/zgeoff/boxxy/commit/d55fa2a584029eb4f45d78a1820291558f9f35e2))
- **dispatch:** forget a failed review session on the next tick
  ([f06fc44](https://github.com/zgeoff/boxxy/commit/f06fc44cd0b7e7c2d7efaea61c202e62aa627cfa))
- **dispatch:** forget a settled attempt's session at once
  ([#172](https://github.com/zgeoff/boxxy/issues/172))
  ([802ce39](https://github.com/zgeoff/boxxy/commit/802ce39246d7fb33945f5fc3d35b74d2dd72200a))
- **dispatch:** forget the late session of a stray that has none
  ([bf7596d](https://github.com/zgeoff/boxxy/commit/bf7596de44b1d7e8a643d012434d0dd6e1cb4fff))
- **dispatch:** read only sendable notices so used-up ones block none
  ([c79b3b3](https://github.com/zgeoff/boxxy/commit/c79b3b3f6ad5d5b6f576dced6189d7b31a1619f9))
- **dispatch:** record why atc refused a no-capacity attempt
  ([#176](https://github.com/zgeoff/boxxy/issues/176))
  ([f8f6607](https://github.com/zgeoff/boxxy/commit/f8f6607e19e05cb7a62b52875a57ef11d246849f))
- **dispatch:** resume dropped sessions and back off an unreachable host
  ([#329](https://github.com/zgeoff/boxxy/issues/329))
  ([35b727f](https://github.com/zgeoff/boxxy/commit/35b727ff7492bf62419fe2411d1c53d1756d2913))
- **dispatch:** stop and forget a stray whose stop is unconfirmed
  ([e5bb1e8](https://github.com/zgeoff/boxxy/commit/e5bb1e813017d62459b83fa6c1dbaf0a4bc4eeae))
- **dispatch:** stop host failures from using up an item's attempts
  ([#369](https://github.com/zgeoff/boxxy/issues/369))
  ([5af3e78](https://github.com/zgeoff/boxxy/commit/5af3e781cca946c9673fac3fe68c4188ef79a7f2))
- **merge:** merge on required checks with the pr title
  ([#175](https://github.com/zgeoff/boxxy/issues/175))
  ([bd87c78](https://github.com/zgeoff/boxxy/commit/bd87c780b4e4e5808bcc3b9be3ce5a1f6211b0e3))
- **model:** count the pull request of any build toward an ended item
  ([#366](https://github.com/zgeoff/boxxy/issues/366))
  ([b800217](https://github.com/zgeoff/boxxy/commit/b80021792aff7eb13f0f8d4cd235359daad3afb0))
- **model:** read review close-outs stored before the review gate
  ([41f9de3](https://github.com/zgeoff/boxxy/commit/41f9de311c52fc915dfba989156d0277fef0707c))
- **model:** rename the store version field of the decision fact
  ([8407926](https://github.com/zgeoff/boxxy/commit/8407926275355fc3a8bd8bb016a00786136609c1))
- **prompt-template:** refuse tags and filters that bind or read clocks
  ([895bf6a](https://github.com/zgeoff/boxxy/commit/895bf6a12fe5acf8a5323ebaed48c0283145be9c))
- **review-noslop:** fail a review the forge refuses, with the reason
  ([b7be80f](https://github.com/zgeoff/boxxy/commit/b7be80fd6b9e8c5acb14912bcc937536a19a8c88))
- **review:** fail a later review when noslop findings fails
  ([#162](https://github.com/zgeoff/boxxy/issues/162))
  ([eb7ec90](https://github.com/zgeoff/boxxy/commit/eb7ec90aaeb7ae59035f94cf497874154e129eba))
- **review:** keep review history across a retry for the round cause
  ([#174](https://github.com/zgeoff/boxxy/issues/174))
  ([4f0787d](https://github.com/zgeoff/boxxy/commit/4f0787dd1454d443910d045865e911def514425b))
- **rules:** accept an empty or omitted merge.checks
  ([#192](https://github.com/zgeoff/boxxy/issues/192))
  ([5ebb370](https://github.com/zgeoff/boxxy/commit/5ebb370e9dfe359fb659735ee34f522300c5a29c))
- **rules:** refuse a review recipe that wakes the build's session
  ([887a596](https://github.com/zgeoff/boxxy/commit/887a596b146b308b0ade4ea7090c5b9eb1fdeb0c))
- **train:** hold a merge that has no pull request or head to read
  ([635679a](https://github.com/zgeoff/boxxy/commit/635679adcf42020d8022f4c1b843c15e96b7d21d))
- **verifier:** require the gate as a check run and page the statuses
  ([d124c96](https://github.com/zgeoff/boxxy/commit/d124c96bb819e85c7cbbce9fde89e23ebd2dd504))

### Miscellaneous Chores

- delete the v1 packages and admit plugins and examples
  ([#456](https://github.com/zgeoff/boxxy/issues/456))
  ([9763ba6](https://github.com/zgeoff/boxxy/commit/9763ba6023f76cf09cd3080770fd01b15a6effb2))

### Code Refactoring

- bump oxlint-config and reach git through an adapter
  ([#434](https://github.com/zgeoff/boxxy/issues/434))
  ([d19bc45](https://github.com/zgeoff/boxxy/commit/d19bc45b21e435d766c0c5912555ddb3379e5207))

## [0.4.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.4.0...@boxxy/model@0.4.1) (2026-12-09)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.4.1

## [0.4.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.14...@boxxy/model@0.4.0) (2026-12-08)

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
    - @boxxy/content-hash bumped to 0.4.0

## [0.3.14](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.13...@boxxy/model@0.3.14) (2026-12-05)

### Features

- file a build's open item in the repo it names ([#433](https://github.com/zgeoff/boxxy/issues/433))
  ([c8e2be2](https://github.com/zgeoff/boxxy/commit/c8e2be2e625b39ddd0e77bb8bfc6a0d45d8b7902))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.14

## [0.3.13](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.12...@boxxy/model@0.3.13) (2026-12-02)

### Bug Fixes

- **closeout:** let triage leave the acceptance list to design
  ([#391](https://github.com/zgeoff/boxxy/issues/391))
  ([9c5989e](https://github.com/zgeoff/boxxy/commit/9c5989e278fb37bc4581bb05d05aa41ecc4d3011))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.13

## [0.3.12](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.11...@boxxy/model@0.3.12) (2026-12-02)

### Features

- **dispatch:** gate a design step on the item's design mode
  ([#389](https://github.com/zgeoff/boxxy/issues/389))
  ([e42afab](https://github.com/zgeoff/boxxy/commit/e42afab9d78531ce8c0d56bc5a4ba265bb70cca9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.12

## [0.3.11](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.10...@boxxy/model@0.3.11) (2026-12-01)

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

- **dispatch:** stop host failures from using up an item's attempts
  ([#369](https://github.com/zgeoff/boxxy/issues/369))
  ([5af3e78](https://github.com/zgeoff/boxxy/commit/5af3e781cca946c9673fac3fe68c4188ef79a7f2))
- **model:** count the pull request of any build toward an ended item
  ([#366](https://github.com/zgeoff/boxxy/issues/366))
  ([b800217](https://github.com/zgeoff/boxxy/commit/b80021792aff7eb13f0f8d4cd235359daad3afb0))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.11

## [0.3.10](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.9...@boxxy/model@0.3.10) (2026-11-29)

### Features

- **dispatch:** record why a session ended, and iso runner times
  ([#332](https://github.com/zgeoff/boxxy/issues/332))
  ([fb2eac1](https://github.com/zgeoff/boxxy/commit/fb2eac18f514b8bf837bef15d06806a24739eacc))
- **server:** give item_get and item_list a short default view
  ([#330](https://github.com/zgeoff/boxxy/issues/330))
  ([b52bc09](https://github.com/zgeoff/boxxy/commit/b52bc090ba5e75c2890d031a9db946df81250305))

### Bug Fixes

- **dispatch:** resume dropped sessions and back off an unreachable host
  ([#329](https://github.com/zgeoff/boxxy/issues/329))
  ([35b727f](https://github.com/zgeoff/boxxy/commit/35b727ff7492bf62419fe2411d1c53d1756d2913))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.10

## [0.3.9](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.8...@boxxy/model@0.3.9) (2026-11-29)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.9

## [0.3.8](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.7...@boxxy/model@0.3.8) (2026-11-28)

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
    - @boxxy/content-hash bumped to 0.3.8

## [0.3.7](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.6...@boxxy/model@0.3.7) (2026-11-28)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.7

## [0.3.6](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.5...@boxxy/model@0.3.6) (2026-11-22)

### Features

- record check and verdict evidence from github ([#288](https://github.com/zgeoff/boxxy/issues/288))
  ([cc6eec2](https://github.com/zgeoff/boxxy/commit/cc6eec2de0b20f58439fa7b3b978561dc9c4949b))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.6

## [0.3.5](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.4...@boxxy/model@0.3.5) (2026-11-22)

### Features

- add check and verdict evidence kinds to the model
  ([#285](https://github.com/zgeoff/boxxy/issues/285))
  ([19021f1](https://github.com/zgeoff/boxxy/commit/19021f112f891b9e8f54636b5309b829a6f28b76))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.5

## [0.3.4](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.3...@boxxy/model@0.3.4) (2026-11-22)

### Features

- number each item with a short reference ([#279](https://github.com/zgeoff/boxxy/issues/279))
  ([a02557f](https://github.com/zgeoff/boxxy/commit/a02557f9b2e9655843ebe874e725ee414a8ea2f9))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.4

## [0.3.3](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.2...@boxxy/model@0.3.3) (2026-11-20)

### Features

- **train:** add sign-off rules and merge outcomes
  ([#224](https://github.com/zgeoff/boxxy/issues/224))
  ([449848c](https://github.com/zgeoff/boxxy/commit/449848ca68be4b41bee34cfad237268f6fce846d))
- wire owner sign-off into the merge job ([#226](https://github.com/zgeoff/boxxy/issues/226))
  ([22516cd](https://github.com/zgeoff/boxxy/commit/22516cd4f3b38f66ad26f01dc447087f6ce800e2))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.3

## [0.3.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.1...@boxxy/model@0.3.2) (2026-11-19)

### Features

- **dispatch:** notify the owner when an item waits too long
  ([#211](https://github.com/zgeoff/boxxy/issues/211))
  ([0a0311a](https://github.com/zgeoff/boxxy/commit/0a0311acb35e51f3302285611b5468effa500851))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.2

## [0.3.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.3.0...@boxxy/model@0.3.1) (2026-11-19)

### Bug Fixes

- **rules:** accept an empty or omitted merge.checks
  ([#192](https://github.com/zgeoff/boxxy/issues/192))
  ([5ebb370](https://github.com/zgeoff/boxxy/commit/5ebb370e9dfe359fb659735ee34f522300c5a29c))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.1

## [0.3.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.12...@boxxy/model@0.3.0) (2026-11-18)

### ⚠ BREAKING CHANGES

- **spawn:** scope credentialed agents with spawn.agents
  ([#178](https://github.com/zgeoff/boxxy/issues/178))

### Features

- **live:** add the live phase kind, notify edges and repo recipes
  ([#186](https://github.com/zgeoff/boxxy/issues/186))
  ([4d20a6e](https://github.com/zgeoff/boxxy/commit/4d20a6ee897cc4f083549253044da78eeb102208))
- **rules:** add step gates, skips and criterion tags
  ([#183](https://github.com/zgeoff/boxxy/issues/183))
  ([bc4033f](https://github.com/zgeoff/boxxy/commit/bc4033f20dec573d0d3dad7a22eafa5887dc5087))
- **runner:** record each pause and resume, and notice a long pause
  ([#173](https://github.com/zgeoff/boxxy/issues/173))
  ([dc2d9c6](https://github.com/zgeoff/boxxy/commit/dc2d9c6eab4d67d8a9cc218e6d3d4e8645e94fb2))
- **ships:** add the ship watch and the shipped wait
  ([#185](https://github.com/zgeoff/boxxy/issues/185))
  ([75e3a90](https://github.com/zgeoff/boxxy/commit/75e3a905760d5b3932805090f3137a8bc052637f))
- **spawn:** scope credentialed agents with spawn.agents
  ([#178](https://github.com/zgeoff/boxxy/issues/178))
  ([b0954ca](https://github.com/zgeoff/boxxy/commit/b0954cafc8e728abcfd07976d60dc367a3ca4fb2))

### Bug Fixes

- **dispatch:** forget a settled attempt's session at once
  ([#172](https://github.com/zgeoff/boxxy/issues/172))
  ([802ce39](https://github.com/zgeoff/boxxy/commit/802ce39246d7fb33945f5fc3d35b74d2dd72200a))
- **dispatch:** record why atc refused a no-capacity attempt
  ([#176](https://github.com/zgeoff/boxxy/issues/176))
  ([f8f6607](https://github.com/zgeoff/boxxy/commit/f8f6607e19e05cb7a62b52875a57ef11d246849f))
- **merge:** merge on required checks with the pr title
  ([#175](https://github.com/zgeoff/boxxy/issues/175))
  ([bd87c78](https://github.com/zgeoff/boxxy/commit/bd87c780b4e4e5808bcc3b9be3ce5a1f6211b0e3))
- **review:** fail a later review when noslop findings fails
  ([#162](https://github.com/zgeoff/boxxy/issues/162))
  ([eb7ec90](https://github.com/zgeoff/boxxy/commit/eb7ec90aaeb7ae59035f94cf497874154e129eba))
- **review:** keep review history across a retry for the round cause
  ([#174](https://github.com/zgeoff/boxxy/issues/174))
  ([4f0787d](https://github.com/zgeoff/boxxy/commit/4f0787dd1454d443910d045865e911def514425b))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.3.0

## [0.2.12](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.11...@boxxy/model@0.2.12) (2026-11-18)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.12

## [0.2.11](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.10...@boxxy/model@0.2.11) (2026-11-17)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.11

## [0.2.10](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.9...@boxxy/model@0.2.10) (2026-11-16)

### Bug Fixes

- **closeout:** let a design order the open items it files
  ([#141](https://github.com/zgeoff/boxxy/issues/141))
  ([4d4d432](https://github.com/zgeoff/boxxy/commit/4d4d43263a4964decbe6e261bf2c2e91de3f71c5))
- **dispatch:** end a silent agent-mode attempt only at the silence limit
  ([#139](https://github.com/zgeoff/boxxy/issues/139))
  ([d55fa2a](https://github.com/zgeoff/boxxy/commit/d55fa2a584029eb4f45d78a1820291558f9f35e2))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.10

## [0.2.9](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.8...@boxxy/model@0.2.9) (2026-11-15)

### Features

- **verify:** move to wringer 0.3 and add four journeys
  ([#117](https://github.com/zgeoff/boxxy/issues/117))
  ([274d32b](https://github.com/zgeoff/boxxy/commit/274d32b7a8a72dd4f6680620deba0e91edcc1d65))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.9

## [0.2.8](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.7...@boxxy/model@0.2.8) (2026-11-13)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.8

## [0.2.7](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.6...@boxxy/model@0.2.7) (2026-11-13)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.7

## [0.2.6](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.5...@boxxy/model@0.2.6) (2026-11-13)

### Features

- **server:** let the notice session register itself
  ([97140bc](https://github.com/zgeoff/boxxy/commit/97140bc254b2c34adf5ebda91799991aa4cffcd1))

### Bug Fixes

- **dispatch:** forget a failed review session on the next tick
  ([f06fc44](https://github.com/zgeoff/boxxy/commit/f06fc44cd0b7e7c2d7efaea61c202e62aa627cfa))
- **dispatch:** forget the late session of a stray that has none
  ([bf7596d](https://github.com/zgeoff/boxxy/commit/bf7596de44b1d7e8a643d012434d0dd6e1cb4fff))
- **dispatch:** stop and forget a stray whose stop is unconfirmed
  ([e5bb1e8](https://github.com/zgeoff/boxxy/commit/e5bb1e813017d62459b83fa6c1dbaf0a4bc4eeae))
- **review-noslop:** fail a review the forge refuses, with the reason
  ([b7be80f](https://github.com/zgeoff/boxxy/commit/b7be80fd6b9e8c5acb14912bcc937536a19a8c88))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.6

## [0.2.5](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.4...@boxxy/model@0.2.5) (2026-11-13)

### Features

- **closeout:** add needs-owner and split triage outcomes
  ([046b848](https://github.com/zgeoff/boxxy/commit/046b8481e76b26278eddf56fd138a5dbcb83b05e))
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
- **closeout:** start a design on an item with no acceptance list
  ([5944fcc](https://github.com/zgeoff/boxxy/commit/5944fccbb8a1570661781bfa22fba28f94380495))
- **dispatch:** carry a blocked design's reason into the next design
  ([f1c2293](https://github.com/zgeoff/boxxy/commit/f1c229379b74366f15fdd0a188ff6616dbf4413d))
- **dispatch:** let design and build close-outs record a wait on an item
  ([f07d757](https://github.com/zgeoff/boxxy/commit/f07d7579ae4b8574895ffede061942a84f2422fd))
- **forge:** read a pull request's base branch
  ([33e8cc7](https://github.com/zgeoff/boxxy/commit/33e8cc7cda8c40ad248fb672b5affa2e98dde702))
- **forge:** read required checks and merge a pull request at its head
  ([40a38dd](https://github.com/zgeoff/boxxy/commit/40a38dd71e5ad1ab9f3b8915084067fe95f944a4))
- **pepys:** start merge at the merge claim and sum unrelated lines
  ([6664249](https://github.com/zgeoff/boxxy/commit/66642490f633a183f0ac9425e0ffcf07122f2956))
- **rules:** let a recipe give a rework round its own prompt
  ([bf0e63c](https://github.com/zgeoff/boxxy/commit/bf0e63c12d471e201b829bfdc6db782103de1ead))
- **train:** merge a reviewed, green, verified pull request at its head
  ([3f09760](https://github.com/zgeoff/boxxy/commit/3f09760bad1cb9d409dd2930a5dacdb7679f11d8))

### Bug Fixes

- **api:** hide kept sessions and hidden relations from session reads
  ([0c141ce](https://github.com/zgeoff/boxxy/commit/0c141ce62d9920318996444f0c08f8749799bd77))
- **train:** hold a merge that has no pull request or head to read
  ([635679a](https://github.com/zgeoff/boxxy/commit/635679adcf42020d8022f4c1b843c15e96b7d21d))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.5

## [0.2.4](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.3...@boxxy/model@0.2.4) (2026-11-13)

### Features

- **closeout:** send a failed verify's features to the rework build
  ([c5222b0](https://github.com/zgeoff/boxxy/commit/c5222b0cecfc49b52198e2e9353f351e658f4908))
- **dispatch:** file, list and release held items
  ([8b43b30](https://github.com/zgeoff/boxxy/commit/8b43b305c89d1f3dcced47779634441830f3f3fd))
- **rules:** keep the read-only clone token to review sessions
  ([9bd4803](https://github.com/zgeoff/boxxy/commit/9bd4803e3e27cf641b8b2403dae4618e0458a592))
- **verifier:** read the verify gate and report at a head
  ([2097016](https://github.com/zgeoff/boxxy/commit/209701609ac965621fd22e3ee4ebb03b244b7b99))

### Bug Fixes

- **dispatch:** carry the fallback flag on a reconciled start
  ([e64b901](https://github.com/zgeoff/boxxy/commit/e64b901ef13eecf3e607bbdbf87fd06445930ea9))
- **rules:** refuse a review recipe that wakes the build's session
  ([887a596](https://github.com/zgeoff/boxxy/commit/887a596b146b308b0ade4ea7090c5b9eb1fdeb0c))
- **verifier:** require the gate as a check run and page the statuses
  ([d124c96](https://github.com/zgeoff/boxxy/commit/d124c96bb819e85c7cbbce9fde89e23ebd2dd504))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.4

## [0.2.3](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.2...@boxxy/model@0.2.3) (2026-11-12)

### Features

- **closeout:** add the verify phase on the build's kept session
  ([94b58de](https://github.com/zgeoff/boxxy/commit/94b58de300eee536b3ad2a156fa668cfa221d751))
- **dispatch:** run job attempts in the tick
  ([dbb6b5c](https://github.com/zgeoff/boxxy/commit/dbb6b5c63844557723fa82ffbf3762c1415dc1e9))
- **rules:** render launch prompts with liquid
  ([3a2d195](https://github.com/zgeoff/boxxy/commit/3a2d19545b9eecee94086364986f9cfa7601b642))

### Bug Fixes

- **prompt-template:** refuse tags and filters that bind or read clocks
  ([895bf6a](https://github.com/zgeoff/boxxy/commit/895bf6a12fe5acf8a5323ebaed48c0283145be9c))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.3

## [0.2.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.1...@boxxy/model@0.2.2) (2026-11-12)

### Features

- **review:** add the review phase on the noslop review gate
  ([303381e](https://github.com/zgeoff/boxxy/commit/303381ec2850ee40231148e0ee7931a49a30e9c3))

### Bug Fixes

- **model:** read review close-outs stored before the review gate
  ([41f9de3](https://github.com/zgeoff/boxxy/commit/41f9de311c52fc915dfba989156d0277fef0707c))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.2

## [0.2.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.2.0...@boxxy/model@0.2.1) (2026-11-12)

### Features

- **item:** add the item body and build the launch prompt from it
  ([#94](https://github.com/zgeoff/boxxy/issues/94))
  ([ad95f62](https://github.com/zgeoff/boxxy/commit/ad95f621adc62bec07a941c79cfbc8942fcbc2f1))
- **model:** add the review, verify and merge ports and loader checks
  ([dd3a810](https://github.com/zgeoff/boxxy/commit/dd3a810e811a49abb235cc38dbf78857491c82a1))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.1

## [0.2.0](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.9...@boxxy/model@0.2.0) (2026-11-12)

### Features

- **notices:** retry notices with backoff and keep each key on its row
  ([#89](https://github.com/zgeoff/boxxy/issues/89))
  ([b172a2b](https://github.com/zgeoff/boxxy/commit/b172a2bc47610f1a3ddf246a9123db6898358f07))

### Bug Fixes

- **dispatch:** read only sendable notices so used-up ones block none
  ([c79b3b3](https://github.com/zgeoff/boxxy/commit/c79b3b3f6ad5d5b6f576dced6189d7b31a1619f9))
- **model:** rename the store version field of the decision fact
  ([8407926](https://github.com/zgeoff/boxxy/commit/8407926275355fc3a8bd8bb016a00786136609c1))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.2.0

## [0.1.9](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.8...@boxxy/model@0.1.9) (2026-11-12)

### Features

- **server:** name the clone token variable of a git source
  ([bb0c0d1](https://github.com/zgeoff/boxxy/commit/bb0c0d1ecdac12235afc70d1911845053b3adf89))

### Bug Fixes

- **server:** log the reason of a refused spawn
  ([5969fea](https://github.com/zgeoff/boxxy/commit/5969feaa9b6322bbefbba1e6dbe689dc5527bc18))
- **server:** log the reason of a refused wake and atc's problem
  ([1f6ef46](https://github.com/zgeoff/boxxy/commit/1f6ef468e5ad74cad84490e3f4eec587e70873e3))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.9

## [0.1.8](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.7...@boxxy/model@0.1.8) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.8

## [0.1.7](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.6...@boxxy/model@0.1.7) (2026-11-12)

### Features

- **worker-atc:** spawn a git workspace on targets with fresh machines
  ([578228e](https://github.com/zgeoff/boxxy/commit/578228ec91ec9f17e81021226f27bc7c3f081f28))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.7

## [0.1.6](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.5...@boxxy/model@0.1.6) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.6

## [0.1.5](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.4...@boxxy/model@0.1.5) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.5

## [0.1.4](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.3...@boxxy/model@0.1.4) (2026-11-12)

### Miscellaneous Chores

- **@boxxy/model:** Synchronize boxxy versions

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.4

## [0.1.3](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.2...@boxxy/model@0.1.3) (2026-11-11)

### Features

- **closeout:** add the four v1 phase kinds and the close-out limits
  ([e2a676c](https://github.com/zgeoff/boxxy/commit/e2a676c44ddbba3b574679c77106c7733a71ef68))
- **contract:** add the contract package with its 26 procedures
  ([3000858](https://github.com/zgeoff/boxxy/commit/300085809f9abbd466abd1499a39f746b1da9a12))
- **dispatch:** add the outbox sender step, fake sink and sink suite
  ([47aa88a](https://github.com/zgeoff/boxxy/commit/47aa88a0f9388ddc4751581ceb0416845141e1c3))
- **dispatch:** add the usage-limit close and the fake worker
  ([60016a0](https://github.com/zgeoff/boxxy/commit/60016a03faa11de2a10475a1ff602528df220ac1))
- **dispatch:** export the dispatch actions and drop the reconcile types
  ([dbce0f5](https://github.com/zgeoff/boxxy/commit/dbce0f50fe3d5b8280bb9f9884d6067edf6c7dc6))
- **dispatch:** keep rework sessions, forget sessions, send notices
  ([fe1133d](https://github.com/zgeoff/boxxy/commit/fe1133d8af6357a247282dff72d0b7e13d97a5d8))
- **forge-github:** add the github forge and the pull request watch
  ([a0361e5](https://github.com/zgeoff/boxxy/commit/a0361e51550ebc1d5e0a11dc5dcd33f17c97ccc6))
- **model:** add the caller proof port and the settled and retry helpers
  ([07cfeee](https://github.com/zgeoff/boxxy/commit/07cfeee20d07bd76d3290629bce744abf1a4440f))
- **model:** add the pipeline engine, v1 item state and rules dry run
  ([19b8013](https://github.com/zgeoff/boxxy/commit/19b80135241210e031c1b6631dd4b87f8c610396))
- **model:** add the v1 rows, ports, close-outs, facts and reports
  ([ae3c02e](https://github.com/zgeoff/boxxy/commit/ae3c02e88e144578e6dbd76dd0b1c6e080cc0259))
- **pepys:** add the pepys package: sink, reader, fold and queries
  ([1a01080](https://github.com/zgeoff/boxxy/commit/1a010804302be6ef243ea4a31773a001a0e4b9b4))
- **planning:** decide with limit seats, wakes first and pool backoff
  ([ee8f1a2](https://github.com/zgeoff/boxxy/commit/ee8f1a2e73d317b98c49c08536ba7b49420bb1b8))
- **rules:** load v1 pipelines, limits, pools, sleep and skills pin
  ([63d3d54](https://github.com/zgeoff/boxxy/commit/63d3d5447d81ddc0ac4b5b8684ee0a6b7a63c8bc))
- **store:** derive item positions and v1 states in the store reads
  ([c287b21](https://github.com/zgeoff/boxxy/commit/c287b2134aad953e1c9f32ce0bb8fb149eee204e))
- **store:** move the store to v1 rows, limit seats and outbox reads
  ([70cdd17](https://github.com/zgeoff/boxxy/commit/70cdd17389d0107d761f0af5fe412552c28a957c))

### Bug Fixes

- **dispatch:** hold the pool for 24 hours when the reset time is unknown
  ([e6decc9](https://github.com/zgeoff/boxxy/commit/e6decc947a7cbe73ff56fec1f8e8e2bb5bf92939))
- **store:** keep a closed-out sleeper seatless and fold every retry
  ([2e2b13e](https://github.com/zgeoff/boxxy/commit/2e2b13e174cda416279d0974ab372e0b38b7e41a))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.3

## [0.1.2](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.1...@boxxy/model@0.1.2) (2026-11-08)

### Features

- **closeout:** parse the build close-out and dedupe its open items
  ([#42](https://github.com/zgeoff/boxxy/issues/42))
  ([d81fdfd](https://github.com/zgeoff/boxxy/commit/d81fdfd8dc2afded805e25268e0383fe6ee8b194))
- **planning:** build the frame and decide the next picks
  ([#48](https://github.com/zgeoff/boxxy/issues/48))
  ([5de3836](https://github.com/zgeoff/boxxy/commit/5de38366865fdc68a699d1c65afb89d600e8800d))
- **store-sqlite:** build the sqlite store behind the claim store port
  ([#40](https://github.com/zgeoff/boxxy/issues/40))
  ([98aac3a](https://github.com/zgeoff/boxxy/commit/98aac3aa5ed5a30ae09080f401f9e93f245230bb))

## [0.1.1](https://github.com/zgeoff/boxxy/compare/@boxxy/model@0.1.0...@boxxy/model@0.1.1) (2026-11-07)

### Features

- build the model, content hash and fact catalog libs
  ([#21](https://github.com/zgeoff/boxxy/issues/21))
  ([1428193](https://github.com/zgeoff/boxxy/commit/1428193def3e5cd0ef2a00e61c21d4b3faf0ca51))

### Dependencies

- The following workspace dependencies were updated
  - dependencies
    - @boxxy/content-hash bumped to 0.1.0

## 0.1.0 (2026-11-05)

### Bug Fixes

- say that each package installs from npm ([#5](https://github.com/zgeoff/boxxy/issues/5))
  ([f17e773](https://github.com/zgeoff/boxxy/commit/f17e773d33fe5d95db89a9bcf4aaa471abeeabaa))
