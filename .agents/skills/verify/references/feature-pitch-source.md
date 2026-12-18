# pitch-source

A writer's pitch reaches boxxy through a plug-in's feed, and the deployment's source files an essay
for it. The example's feed reads a file in the run's folder, and the owner adds a pitch to that file
with `bun verify boxxy pitch`.

## Sub-features

- feed: the feed reads each new line of the pitches file and delivers it within a second. A pitch
  that arrived before the server had a live version is sent again once it has one.
- source: the `pitch-to-essay` source files one essay under the key `pitch/<topic>/<pitch>`, with
  the topic and the word count of the pitch, and the essay runs as
  [carry-item](feature-carry-item.md) says. The item records the source as the one that filed it.
- repeat: a pitch that the feed sends again files nothing.
- skip: a pitch on a topic whose earlier essay is still open files nothing. A pitch of more than
  2000 words holds its essay, as [hold-item](feature-hold-item.md) says, so that essay stays open.

## How a user reaches it

- The owner runs `bun verify boxxy pitch` with a pitch ID, a topic and optionally a word count. The
  pitch ID must be new in the run.

## How to drive it

```wringer
bun verify boxxy pitch --pitch p1 --topic Tides
bun verify boxxy wait pitch/Tides/p1
bun verify boxxy record --item pitch/Tides/p1
bun verify boxxy pitch --pitch p2 --topic Moons --words 9000
bun verify boxxy wait pitch/Moons/p2
bun verify boxxy pitch --pitch p3 --topic Moons
bun verify boxxy run -- item list
```

- `pitch` adds the line, and prints it. The essay for `p1` appears under `pitch/Tides/p1`.
- `wait` on the essay shows it end as it does in `carry-item`.
- `record` shows its `item.filed` fact, whose `filedBy` names the source `pitch-to-essay`.
- The `Moons` pitch asks for 9000 words, so its essay holds and stays open. The next `Moons` pitch
  files no item, and `item list` shows no `pitch/Moons/p3`.

## Gotchas

- The feed reads the file every 50 ms, so the essay can be missing for a moment after `pitch`. When
  `wait` fails because the item doesn't exist, run it again.
- The essay for a pitch that the feed has delivered stays in the store for the whole run, so use a
  pitch ID no earlier check used.
