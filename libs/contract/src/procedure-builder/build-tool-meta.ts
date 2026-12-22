import { defineMeta } from '@orpc/contract';
import type { ToolAnnotations } from './types.ts';

interface ToolMeta {
  readonly name: string;
  readonly description: string;
  readonly annotations: ToolAnnotations;
}

// Writes the key that `@orpc/mcp` and `@zgeoff/orpc-cli` read a tool's name, description and
// annotations from. The `mcp.tool` helper would make every caller of the contract install the MCP
// server SDK.
export const [buildToolMeta, findToolMeta] = defineMeta(
  '~mcp/tool',
  (incoming: ToolMeta) => incoming,
);
