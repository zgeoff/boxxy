import type { Router } from '@orpc/server';
import { RPCHandler } from '@orpc/server/fetch';
import { startStubServer } from '@zgeoff/testing/server';
import type { StubServer } from '@zgeoff/testing/server';

// A stand-in for boxxy's server: it serves the procedures the test implements from the contract,
// under the path the CLI calls, and hands each request to `onRequest` first. The test stops it
// after the test.
export function startStandInServer(
  router: Router<Record<never, never>>,
  onRequest: (request: Request) => void = () => {},
): StubServer {
  const handler = new RPCHandler(router);

  return startStubServer(async (request) => {
    onRequest(request);

    const handled = await handler.handle(request, { prefix: '/rpc', context: {} });

    return handled.response ?? new Response('No procedure has that path.', { status: 404 });
  });
}
