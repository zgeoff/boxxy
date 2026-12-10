import type { Access } from '@zgeoff/mcp-auth';
import { pickBearerToken } from '../utils/pick-bearer-token.ts';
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
