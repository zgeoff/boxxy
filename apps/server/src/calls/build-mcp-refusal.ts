import { findDeclaredErrorTool } from '@boxxy/contract';
import { ORPCError } from '@orpc/server';
import { isRecord } from '@zgeoff/std';

// A declared error as an MCP tool result's JSON. Its `next` names the tool the error declares in
// place of the CLI command, and is left out when no tool helps; the rest stays as the procedure
// threw it. Null for any other error, which the registrar encodes unchanged.
export function buildMCPRefusal(error: unknown) {
  if (!(error instanceof ORPCError) || !error.defined) {
    return null;
  }

  const code: unknown = error.code;
  const thrown: unknown = error.data;
  const tool = typeof code === 'string' ? findDeclaredErrorTool(code) : undefined;

  if (tool === undefined || !isRecord(thrown)) {
    return null;
  }

  const { next: _next, ...data } = thrown;

  return {
    defined: true,
    code,
    message: error.message,
    data: tool === null ? data : { ...data, next: tool },
  };
}
