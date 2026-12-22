import { COMMON_ERROR_STATUSES, ORPCError, RPCSerializer } from '@orpc/server';
import type { Context, Router } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';

// The handler that serves the router's procedures over HTTP. Bun closes a connection that sends
// nothing for its idle timeout, so each stream sends a ping at half that time.
export function createRPCHandler<T extends Context>(
  router: Router<T>,
  idleTimeoutSeconds: number,
): RPCHandler<T> {
  const serializer = new RPCSerializer();

  return new RPCHandler(router, {
    toFetchResponse: {
      eventStream: { keepAlive: { interval: (idleTimeoutSeconds * 1000) / 2 } },
    },
    routingInterceptors: [
      // the handler alone answers nothing for a path that names no procedure, and an RPC client
      // reads a bare 404 as a malformed response, so it never sees why
      async (options) => {
        const result = await options.next();

        if (result.matched) {
          return result;
        }

        const error = new ORPCError('NOT_FOUND', {
          message:
            'The server has no procedure at that path. It may run an older boxxy than the caller: update the server, or call it with a client of its version.',
        });

        return {
          matched: true,
          response: {
            status: COMMON_ERROR_STATUSES.NOT_FOUND,
            headers: {},
            body: serializer.serialize(error.toJSON()),
          },
        };
      },
    ],
  });
}
