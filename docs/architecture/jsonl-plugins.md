# The JSONL sink and reporter

boxxy ships its own fact sink and its own reporter, so an owner needs no outside system to keep the
record or receive a report, and an agent reads the record from a file. Each is a plug-in that
appends one JSON line to a file: the sink one line per fact, the reporter one line per delivery.
Each answers only after its lines are flushed to disk, and answers `retry` when the write fails, so
the outbox sends the same batch or the same fact again.

The sink is `@boxxy/sink-jsonl`, and its one sink is named `jsonl-file`. The reporter is
`@boxxy/reporter-jsonl`, and declares the reporter `jsonl-file`, which takes no settings. Bind a
deployment's reports to that reporter through the plug-in's declaration entry. The server install
passes each plug-in's server entry the path of its file, so name neither path in a deployment.

Read [the server](./server.md) for how the server takes a plug-in's sinks and reporters. The server
sends the outbox to its sinks only, so in a running server no delivery reaches the reporter. Read
[the outbox](./dispatch.md#the-outbox) for the batches, the reporter's deliveries, and what the
sender does with each answer. Read [the kit](./kit.md#reporters) for how a flow binds a report to a
reporter.

## The lines

The sink writes each fact as the record holds it, in the batch's order, which is sequence order. The
reporter writes each delivery whole: a report with its sequence, item, item type, key, report name
and value, or one of boxxy's own facts under `fact`. Read either file one line at a time.

## Repeats

Each batch, and each delivery, is one append to the file, flushed before the answer. A write that
fails before the append leaves the file as it was, so the batch or delivery sent again after a
`retry` writes each line once. A line lands in the file twice when:

- The server stops after the append and before the outbox moves the reader's cursor, so the outbox
  sends the same lines again after the restart.
- A write fails partway through a batch, such as on a full disk, so the batch sent again repeats the
  lines that reached the file. A line cut off partway has no newline, so the next write's first line
  joins it, and the joined line doesn't parse. When the cut-off fact is the first of the next write,
  as it always is for the reporter, the file loses that fact's line.

The reporter also writes one line for each binding of a fact, and the outbox delivers a fact again
under every binding after a `retry`. Each binding's line differs, and a repeat is the same text as
the line it repeats, so drop a line that matches an earlier line exactly.

The plug-ins create no folder, so create the folder of each configured path yourself. Until you do,
each send answers `retry`, and the facts wait in the outbox.

## The server entry

A plug-in imports only libs and other plug-ins, so neither plug-in imports the server's plug-in
type. Each server entry declares the shape it returns from lib types, and that shape matches the
server's type by its structure. No package in the repo imports both, so no check compares them. When
you change the server's plug-in type, change both shapes in the same pull request.
