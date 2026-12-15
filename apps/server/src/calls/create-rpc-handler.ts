import type { Context, Router } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';

// The handler that serves the router's procedures over HTTP. Bun closes a connection that sends
// nothing for its idle timeout, so each stream sends a ping at half that time.
export function createRPCHandler<T extends Context>(
  router: Router<T>,
  idleTimeoutSeconds: number,
): RPCHandler<T> {
  return new RPCHandler(router, {
    toFetchResponse: {
      eventStream: { keepAlive: { interval: (idleTimeoutSeconds * 1000) / 2 } },
    },
  });
}
