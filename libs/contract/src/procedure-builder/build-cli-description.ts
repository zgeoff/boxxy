import { defineMeta } from '@orpc/contract';

interface CLIDescription {
  readonly description: string;
}

// Writes the key that `@zgeoff/orpc-cli` reads a command's help line from when a procedure has no
// MCP tool.
export const [buildCLIDescription, findCLIDescription] = defineMeta(
  '~openapi',
  (incoming: CLIDescription) => incoming,
);
