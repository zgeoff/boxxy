import { findToolMeta } from '@boxxy/contract';
import { McpServer, createMcpHandler as createSDKHandler } from '@modelcontextprotocol/server';
import { McpRegistrar } from '@orpc/mcp';
import { DEFAULT_ERROR_STATUS, ORPCError } from '@orpc/server';
import invariant from 'tiny-invariant';
import packageJSON from '../../package.json' with { type: 'json' };
import type { RunningServer } from '../types.ts';
import { buildMCPRefusal } from './build-mcp-refusal.ts';
import type { ServedRouter } from './build-served-router.ts';

interface MCPHandler extends Pick<RunningServer, 'serveMCP'> {
  readonly close: () => Promise<void>;
}

// An install starts the listener that serves `/mcp`, and Bun closes a connection there after 10
// quiet seconds by default. The SDK's own default is 15 seconds, too late to keep a client's quiet
// listen stream open.
const mcpKeepAliveMs = 5000;

// Serves each procedure with tool metadata through the `/rpc` router. The SDK's close neither waits
// for a tool call in flight nor stops a request it accepted from starting one, so close refuses
// each tool call that starts after it begins, and waits for the rest.
export function createMCPHandler(router: ServedRouter): MCPHandler {
  const calls = new Set<Promise<unknown>>();

  let closing = false;

  const registrar = new McpRegistrar(router, {
    filter: (contract) => findToolMeta(contract) !== undefined,
    interceptors: [
      async (options) => {
        if (closing) {
          throw new ORPCError('SERVICE_UNAVAILABLE', { message: 'The server is stopping.' });
        }

        const call = options.next();

        calls.add(call);

        try {
          return await call;
        } catch (error) {
          const refusal = buildMCPRefusal(error);

          if (refusal === null) {
            throw error;
          }

          // answered here, so the handler doesn't check the data again and put the CLI's `next`
          // back; a declared code has no status of its own, so the handler would send the default
          return { status: DEFAULT_ERROR_STATUS, headers: {}, body: refusal };
        } finally {
          calls.delete(call);
        }
      },
    ],
  });

  const handler = createSDKHandler(
    async (served) => {
      const request = served.requestInfo;

      invariant(request, 'the MCP handler serves only HTTP requests');

      const server = new McpServer({ name: 'boxxy', version: packageJSON.version });

      await registrar.register(server, { context: { request, caller: null, depth: 0 } });

      return server;
    },
    { keepAliveMs: mcpKeepAliveMs },
  );

  return {
    serveMCP: (request, authInfo) => handler.fetch(request, { authInfo }),
    close: async () => {
      closing = true;

      await handler.close();
      await Promise.allSettled(calls);
    },
  };
}
