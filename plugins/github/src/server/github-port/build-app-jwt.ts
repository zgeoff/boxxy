import { createPrivateKey, sign } from 'node:crypto';
import { githubLimits } from './constants.ts';

export interface AppJWTParts {
  readonly appID: number;

  // the App's private key, in PEM
  readonly privateKey: string;
  readonly nowMs: number;
}

// The App's JWT, signed RS256 with its private key, which GitHub takes to look up an installation
// and mint its token.
export function buildAppJWT(parts: AppJWTParts): string {
  const nowSeconds = Math.floor(parts.nowMs / 1000);
  const header = toBase64URL(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));

  const payload = toBase64URL(
    JSON.stringify({
      iat: nowSeconds - githubLimits.jwtStartEarlySeconds,
      exp: nowSeconds + githubLimits.jwtLifetimeSeconds,
      iss: String(parts.appID),
    }),
  );

  const signed = `${header}.${payload}`;
  const signature = sign('sha256', Buffer.from(signed), createPrivateKey(parts.privateKey));

  return `${signed}.${signature.toString('base64url')}`;
}

function toBase64URL(text: string): string {
  return Buffer.from(text).toString('base64url');
}
