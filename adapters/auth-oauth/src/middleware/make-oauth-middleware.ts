import type { Access } from '@zgeoff/mcp-auth';
import type { GrantScope } from '../utils/types.ts';

// What the middleware reads of the server's call, and the caller it sets. A call's effect is the
// scope a token needs to make it: `read` for a call that changes nothing, `write` for one that
// changes state.
export interface OAuthCall {
  readonly effect: GrantScope;
  readonly request: Request;
  caller?: string;
}

export interface OAuthRefusal {
  readonly kind: 'refused';
  readonly reason: string;
}

export type OAuthMiddleware = <Answer>(
  call: OAuthCall,
  next: () => Promise<Answer>,
) => Promise<Answer | OAuthRefusal>;

// Names the caller of a call whose bearer token verifies, as the client's name, and refuses the
// call when the token lacks the scope of its effect. Passes on a call with no token it verifies,
// and leaves a call whose caller is already set as it is.
export function makeOAuthMiddleware(
  verify: (bearer: string) => Promise<Access<GrantScope, null> | null>,
): OAuthMiddleware {
  return async (call, next) => {
    const token = pickBearerToken(call.request.headers.get('authorization'));

    if (call.caller !== undefined || token === null) {
      return next();
    }

    const access = await verify(token);

    if (access === null) {
      return next();
    }

    call.caller = access.clientName;

    if (!access.scopes.includes(call.effect)) {
      return { kind: 'refused', reason: `the token holds no ${call.effect} scope` };
    }

    return next();
  };
}

function pickBearerToken(authorization: string | null): string | null {
  return /^Bearer (?<token>\S+)$/iu.exec(authorization ?? '')?.groups?.['token'] ?? null;
}
