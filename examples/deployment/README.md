# Example deployment

See **`@boxxy/deployment`** for the sample writing flows used in boxxy's tests.

From the repo root, run `bun test examples/deployment`.

Find the writing functions and process implementation in `src/writing/server/`. The harness in
`scripts/verify/harness/` registers the functions and passes the implementation to the built-in
process worker.

To run the example on a local server, follow the
[verify skill's instructions](../../.agents/skills/verify/SKILL.md#check-a-change).
