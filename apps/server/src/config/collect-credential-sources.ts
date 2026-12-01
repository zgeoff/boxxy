import type { GitSource } from '@boxxy/model';
import type { ServerConfig } from './server-config-schema.ts';

// the git sources of the configured repos that name a credential
export function collectCredentialSources(repos: ServerConfig['spawn']['repos']): GitSource[] {
  return Object.values(repos).filter(
    (checkout): checkout is GitSource =>
      typeof checkout !== 'string' && checkout.credentialRef !== undefined,
  );
}
