export interface TokenAuthOptions {
  // each caller's name, and the token it sends as `Authorization: Bearer <token>`
  readonly tokens: Readonly<Record<string, string>>;
}

// What the middleware reads of the server's call, and the caller it sets.
export interface TokenCall {
  readonly request: Request;
  caller?: string;
}

// Names the caller of a call whose bearer token the options hold, and passes every call on. Throws
// when two callers share a token, because the token could then name either one.
export function tokenAuth(
  options: TokenAuthOptions,
): <Answer>(call: TokenCall, next: () => Promise<Answer>) => Promise<Answer> {
  const callers = new Map<string, string>();

  for (const [caller, token] of Object.entries(options.tokens)) {
    const holder = callers.get(token);

    if (holder !== undefined) {
      throw new Error(`the callers ${holder} and ${caller} share a token; give each its own`);
    }

    callers.set(token, caller);
  }

  return (call, next) => {
    const token = pickBearerToken(call.request.headers.get('authorization'));
    const caller = token === null ? undefined : callers.get(token);

    if (call.caller === undefined && caller !== undefined) {
      call.caller = caller;
    }

    return next();
  };
}

function pickBearerToken(authorization: string | null): string | null {
  return /^Bearer (?<token>\S+)$/iu.exec(authorization ?? '')?.groups?.['token'] ?? null;
}
