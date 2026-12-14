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
}

// The owner's calls on the public door: enroll a passkey, add and remove clients, and revoke
// grants. Each runs behind the middleware chain, then answers for the `owner` caller only, so no
// install's middleware lets a lead agent or a service manage the owner's sign-in.
export function buildAuthRouter(
  implementer: ServedImplementer,
  serve: Serve,
  dependencies: CallDependencies,
) {
  const readAdmin = async (
    name: ProcedureName,
    caller: string,
    errors: AdminErrors,
  ): Promise<AuthAdmin> => {
    if (caller !== ownerCaller) {
      await writeCallRefused({
        store: dependencies.store,
        clock: dependencies.clock,
        version: dependencies.live.find()?.hash ?? '',
        refused: { name, caller, target: {}, reason: 'owner only' },
      });

      throw errors.owner_only();
    }

    if (dependencies.authAdmin === null) {
      throw errors.auth_not_configured();
    }

    return dependencies.authAdmin;
  };

  return {
    enroll: implementer.auth.enroll.handler((options) =>
      serve({
        name: 'auth.enroll',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin('auth.enroll', caller, options.errors);
          const enrollment = await admin.enroll();

          return { token: enrollment.token, link: enrollment.link };
        },
      }),
    ),

    addClient: implementer.auth.addClient.handler((options) =>
      serve({
        name: 'auth.addClient',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin('auth.addClient', caller, options.errors);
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

    listClients: implementer.auth.listClients.handler((options) =>
      serve({
        name: 'auth.listClients',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin('auth.listClients', caller, options.errors);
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

    removeClient: implementer.auth.removeClient.handler((options) =>
      serve({
        name: 'auth.removeClient',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin('auth.removeClient', caller, options.errors);
          const removed = await admin.removeClient(options.input.client);

          return { removed: removed.kind === 'removed' };
        },
      }),
    ),

    listGrants: implementer.auth.listGrants.handler((options) =>
      serve({
        name: 'auth.listGrants',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin('auth.listGrants', caller, options.errors);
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

    revokeGrant: implementer.auth.revokeGrant.handler((options) =>
      serve({
        name: 'auth.revokeGrant',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin('auth.revokeGrant', caller, options.errors);

          return { revoked: await admin.revokeGrant(options.input.grant) };
        },
      }),
    ),
  };
}
