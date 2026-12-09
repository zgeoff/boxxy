import { defineMeta } from '@orpc/contract';

interface ToolMeta {
  readonly name: string;
  readonly description: string;
}

// Writes the key that `@orpc/mcp` and `@zgeoff/orpc-cli` read a tool's name and description from.
// The `mcp.tool` helper would make every caller of the contract install the MCP server SDK.
export const [buildToolMeta] = defineMeta('~mcp/tool', (incoming: ToolMeta) => incoming);
