import type { Version } from '@boxxy/engine';
import type { ItemVersion } from '@boxxy/model';
import { ORPCError } from '@orpc/server';
import type { CallDependencies } from './types.ts';

// The version a call runs on: the live one, or a pinned one the server still keeps. A restart loses
// a draft's version, and loses the live one only when its saved copy failed to load.
export function getCallVersion(dependencies: CallDependencies, version: ItemVersion): Version {
  const found =
    version.kind === 'live'
      ? dependencies.live.find()
      : dependencies.versions.find(version.version);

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
