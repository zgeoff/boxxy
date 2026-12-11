import { McpServer, createMcpHandler as createSDKHandler } from '@modelcontextprotocol/server';
import { McpRegistrar, getMcpToolMeta } from '@orpc/mcp';
import invariant from 'tiny-invariant';
import packageJSON from '../../package.json' with { type: 'json' };
import type { RunningServer } from '../types.ts';
import type { ServedRouter } from './build-served-router.ts';

interface MCPHandler extends Pick<RunningServer, 'serveMCP'> {
  readonly close: () => Promise<void>;
}

// Serves one MCP tool for each served procedure that carries tool metadata, through the same router
// as `/rpc`, so the chain reads the MCP request's own `Authorization` header. Its close waits for
// each tool call in flight, because the SDK's close doesn't.
export function createMCPHandler(router: ServedRouter): MCPHandler {
  const calls = new Set<Promise<unknown>>();

  const registrar = new McpRegistrar(router, {
    filter: (contract) => getMcpToolMeta(contract) !== undefined,
    interceptors: [
      async (options) => {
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
      await handler.close();
      await Promise.allSettled(calls);
    },
  };
}
