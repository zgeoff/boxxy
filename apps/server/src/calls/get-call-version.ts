import type { Version } from '@boxxy/engine';
import type { ItemVersion } from '@boxxy/model';
import { ORPCError } from '@orpc/server';
import { match } from 'ts-pattern';
import type { CallDependencies } from './types.ts';

// The version a call runs on: the live one, or a pinned one the server still keeps. Versions live
// only in the server's memory, so after a restart a call that needs one fails until the next put.
export function getCallVersion(dependencies: CallDependencies, version: ItemVersion): Version {
  const found = findCallVersion(dependencies, version);

  if (found === null) {
    throw new ORPCError('SERVICE_UNAVAILABLE', {
      message:
        version.kind === 'live'
          ? 'The server keeps no live version yet: put the deployment commit again.'
          : `The server no longer keeps the version ${version.version}.`,
    });
  }

  return found;
}

export function findCallVersion(
  dependencies: CallDependencies,
  version: ItemVersion,
): Version | null {
  return match(version)
    .with({ kind: 'live' }, () => dependencies.live.find())
    .with({ kind: 'pinned' }, (pinned) => dependencies.versions.find(pinned.version))
    .exhaustive();
}
