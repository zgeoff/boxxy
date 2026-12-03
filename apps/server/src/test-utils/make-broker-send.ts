import { access } from '@boxxy/contract';
import type { ProcedureName } from '@boxxy/contract';
import type { TestServer } from './create-test-server.ts';

// The broker of a deployment: a session or hook procedure goes to the worker listener with the
// worker token, and any other request to the owner listener. `session` sends every request to the
// worker listener, as the imp broker does for a session. The CLI sends no token, as in a session.
export function makeBrokerSend(
  server: Pick<TestServer, 'owner' | 'worker' | 'workerToken'>,
  from: 'any' | 'session' = 'any',
): (request: Request) => Promise<Response> {
  return (request) => {
    if (from === 'any' && !isWorkerProcedure(readProcedure(request))) {
      return server.owner(request);
    }

    const headers = new Headers(request.headers);

    headers.set('authorization', `Bearer ${server.workerToken}`);

    return server.worker(new Request(request, { headers }));
  };
}

function isWorkerProcedure(procedure: ProcedureName | null): boolean {
  return (
    procedure !== null &&
    (access[procedure].caller === 'session' || access[procedure].caller === 'hook')
  );
}

function readProcedure(request: Request): ProcedureName | null {
  const name = new URL(request.url).pathname.replace(/^\/rpc\//u, '').replaceAll('/', '.');

  return (
    Object.keys(access).find((candidate): candidate is ProcedureName => candidate === name) ?? null
  );
}
