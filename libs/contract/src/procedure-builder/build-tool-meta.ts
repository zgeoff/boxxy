import { defineMeta } from '@orpc/contract';

// The hints an MCP client reads to tell a read from a delete. A tool that sets none gets the spec's
// defaults, `readOnlyHint: false` and `destructiveHint: true`, so a client treats it as a delete.
interface ToolAnnotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint: boolean;
}

interface ToolMeta {
  readonly name: string;
  readonly description: string;
  readonly annotations: ToolAnnotations;
}

// Writes the key that `@orpc/mcp` and `@zgeoff/orpc-cli` read a tool's name, description and
// annotations from. The `mcp.tool` helper would make every caller of the contract install the MCP
// server SDK.
export const [buildToolMeta] = defineMeta('~mcp/tool', (incoming: ToolMeta) => incoming);
