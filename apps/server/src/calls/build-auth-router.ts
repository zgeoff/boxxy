import type { AuthAdmin } from '@boxxy/auth-oauth';
import type { ProcedureName } from '@boxxy/contract';
import type { AnyORPCError } from '@orpc/server';
import { match } from 'ts-pattern';
import type { ServedImplementer } from './build-served-implementer.ts';
import type { CallDependencies, Serve } from './types.ts';
import { writeCallRefused } from './write-call-refused.ts';

// the only caller that may manage the public door's sign-in
const ownerCaller = 'owner';

interface AdminErrors {
  readonly owner_only: () => AnyORPCError;
  readonly auth_not_configured: () => AnyORPCError;
  readonly door_token_refused: () => AnyORPCError;
}

// The owner's calls on the public door, for the `owner` caller only, whatever the install's
// middleware. A passkey grant's token also names `owner`, and a passkey it enrolled would outlive
// the grant, so a call made with a token the door issued is refused too.
export function buildAuthRouter(
  implementer: ServedImplementer,
  serve: Serve,
  dependencies: CallDependencies,
) {
  const refuse = async (
    name: ProcedureName,
    caller: string,
    reason: string,
    error: () => AnyORPCError,
  ): Promise<never> => {
    await writeCallRefused({
      store: dependencies.store,
      clock: dependencies.clock,
      version: dependencies.live.find()?.hash ?? '',
      refused: { name, caller, target: {}, reason },
    });

    throw error();
  };

  const readAdmin = async (
    name: ProcedureName,
    caller: string,
    request: Request,
    errors: AdminErrors,
  ): Promise<AuthAdmin> => {
    if (caller !== ownerCaller) {
      return refuse(name, caller, 'owner only', errors.owner_only);
    }

    const door = dependencies.authDoor;

    if (door === null) {
      throw errors.auth_not_configured();
    }

    const token = findBearerToken(request.headers.get('authorization'));

    if (token !== null && (await door.verifyToken(token)) !== null) {
      return refuse(name, caller, 'door token', errors.door_token_refused);
    }

    return door.admin;
  };

  return {
    passkey: {
      enroll: implementer.auth.passkey.enroll.handler((options) =>
        serve({
          name: 'auth.passkey.enroll',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async (caller) => {
            const admin = await readAdmin(
              'auth.passkey.enroll',
              caller,
              options.context.request,
              options.errors,
            );

            const enrollment = await admin.enroll();

            return { token: enrollment.token, link: enrollment.link };
          },
        }),
      ),
    },

    client: {
      add: implementer.auth.client.add.handler((options) =>
        serve({
          name: 'auth.client.add',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async (caller) => {
            const admin = await readAdmin(
              'auth.client.add',
              caller,
              options.context.request,
              options.errors,
            );

            const added = await admin.addClient(options.input.name, options.input.redirectURIs);

            return match(added)
              .with({ kind: 'added' }, (each) => ({ client: each.clientID, name: each.name }))
              .with({ kind: 'refused' }, (each) => {
                throw options.errors.client_refused({ message: each.message });
              })
              .with({ kind: 'conflict' }, (each) => {
                throw options.errors.client_name_taken({
                  message: `A client is already named '${each.name}'. Pick another name.`,
                });
              })
              .exhaustive();
          },
        }),
      ),

      list: implementer.auth.client.list.handler((options) =>
        serve({
          name: 'auth.client.list',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async (caller) => {
            const admin = await readAdmin(
              'auth.client.list',
              caller,
              options.context.request,
              options.errors,
            );

            const clients = await admin.listClients();

            return {
              clients: clients.map((each) => ({
                client: each.clientID,
                name: each.name,
                redirectURIs: [...each.redirectURIs],
                createdAt: each.createdAt,
              })),
            };
          },
        }),
      ),

      remove: implementer.auth.client.remove.handler((options) =>
        serve({
          name: 'auth.client.remove',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async (caller) => {
            const admin = await readAdmin(
              'auth.client.remove',
              caller,
              options.context.request,
              options.errors,
            );

            const removed = await admin.removeClient(options.input.client);

            return { removed: removed.kind === 'removed' };
          },
        }),
      ),
    },

    grant: {
      list: implementer.auth.grant.list.handler((options) =>
        serve({
          name: 'auth.grant.list',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async (caller) => {
            const admin = await readAdmin(
              'auth.grant.list',
              caller,
              options.context.request,
              options.errors,
            );

            const grants = await admin.listGrants();

            return {
              grants: grants.map((each) => ({
                grant: each.grantID,
                client: each.clientID,
                clientName: each.clientName,
                scopes: [...each.scopes],
                createdAt: each.createdAt,
                lastUsedAt: each.lastUsedAt,
              })),
            };
          },
        }),
      ),

      remove: implementer.auth.grant.remove.handler((options) =>
        serve({
          name: 'auth.grant.remove',
          input: options.input,
          context: options.context,
          refuse: options.errors.call_refused,
          answer: async (caller) => {
            const admin = await readAdmin(
              'auth.grant.remove',
              caller,
              options.context.request,
              options.errors,
            );

            return { revoked: await admin.revokeGrant(options.input.grant) };
          },
        }),
      ),
    },
  };
}

function findBearerToken(authorization: string | null): string | null {
  return /^Bearer (?<token>\S+)$/iu.exec(authorization ?? '')?.groups?.['token'] ?? null;
}
