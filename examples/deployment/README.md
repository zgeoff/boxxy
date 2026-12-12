# Example deployment

**`@boxxy/deployment`** contains sample writing flows for boxxy's tests.

From the repo root, run `bun test examples/deployment`.

`src/writing/server/` holds the code the server install runs for the example's functions and its
process. The local server in `scripts/verify/harness/` installs it beside the built-in plug-ins.

To run the example on a local server, follow the
[verify skill's instructions](../../.agents/skills/verify/SKILL.md#check-a-change).
