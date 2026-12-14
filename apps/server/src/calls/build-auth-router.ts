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
    enroll: implementer.auth.enroll.handler((options) =>
      serve({
        name: 'auth.enroll',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin(
            'auth.enroll',
            caller,
            options.context.request,
            options.errors,
          );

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
          const admin = await readAdmin(
            'auth.addClient',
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

    listClients: implementer.auth.listClients.handler((options) =>
      serve({
        name: 'auth.listClients',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin(
            'auth.listClients',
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

    removeClient: implementer.auth.removeClient.handler((options) =>
      serve({
        name: 'auth.removeClient',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin(
            'auth.removeClient',
            caller,
            options.context.request,
            options.errors,
          );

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
          const admin = await readAdmin(
            'auth.listGrants',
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

    revokeGrant: implementer.auth.revokeGrant.handler((options) =>
      serve({
        name: 'auth.revokeGrant',
        input: options.input,
        context: options.context,
        refuse: options.errors.call_refused,
        answer: async (caller) => {
          const admin = await readAdmin(
            'auth.revokeGrant',
            caller,
            options.context.request,
            options.errors,
          );

          return { revoked: await admin.revokeGrant(options.input.grant) };
        },
      }),
    ),
  };
}

function findBearerToken(authorization: string | null): string | null {
  return /^Bearer (?<token>\S+)$/iu.exec(authorization ?? '')?.groups?.['token'] ?? null;
}
