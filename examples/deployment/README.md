# Example deployment

An unpublished deployment of invented writing steps. The repo's tests and `bun verify` drive it. Its
declarations import only what a deployment in another repo imports: the kit, zod, and the plug-ins'
declaration entries. The code in `src/writing/server/` also imports the kit's and the process
worker's server entries.

- An `essay` item outlines its topic, races a quick draft on the `fn` worker against a careful draft
  on the process worker, files a `proofread` item for the draft that landed first, and ends
  `published` once that item ends.
- An essay of more than 2000 words gets a refused outline, and its flow holds for the owner.
- Every report and every `item.ended` fact goes to `@boxxy/reporter-jsonl`'s `jsonl-file` reporter.

`src/writing/server/` holds the code the server install runs for the example's functions and its
process. The local server in `scripts/verify/harness/` installs it beside the built-in plug-ins.

Read [Verify maps](../../docs/architecture/repo/verify-maps.md) for how `bun verify` runs the
example, and [the kit](../../docs/architecture/kit.md) for the declarations it is written with.
