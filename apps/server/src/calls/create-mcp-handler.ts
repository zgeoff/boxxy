import { McpServer, createMcpHandler as createSDKHandler } from '@modelcontextprotocol/server';
import { McpRegistrar, getMcpToolMeta } from '@orpc/mcp';
import { ORPCError } from '@orpc/server';
import invariant from 'tiny-invariant';
import packageJSON from '../../package.json' with { type: 'json' };
import type { RunningServer } from '../types.ts';
import type { ServedRouter } from './build-served-router.ts';

interface MCPHandler extends Pick<RunningServer, 'serveMCP'> {
  readonly close: () => Promise<void>;
}

// Serves each served procedure with tool metadata through the same router as `/rpc`. The SDK's close
// neither waits for a tool call in flight nor stops an accepted request from starting one, so close
// refuses each tool call that starts after it begins, and waits for the rest.
export function createMCPHandler(router: ServedRouter): MCPHandler {
  const calls = new Set<Promise<unknown>>();

  let closing = false;

  const registrar = new McpRegistrar(router, {
    filter: (contract) => getMcpToolMeta(contract) !== undefined,
    interceptors: [
      async (options) => {
        if (closing) {
          throw new ORPCError('SERVICE_UNAVAILABLE', { message: 'The server is stopping.' });
        }

        const call = options.next();

        calls.add(call);

        try {
          return await call;
        } finally {
          calls.delete(call);
        }
      },
    ],
  });

  const handler = createSDKHandler(async (served) => {
    const request = served.requestInfo;

    invariant(request, 'the MCP handler serves only HTTP requests');

    const server = new McpServer({ name: 'boxxy', version: packageJSON.version });

    await registrar.register(server, { context: { request, caller: null, depth: 0 } });

    return server;
  });

  return {
    serveMCP: (request, authInfo) => handler.fetch(request, { authInfo }),
    close: async () => {
      closing = true;

      await handler.close();
      await Promise.allSettled(calls);
    },
  };
}
