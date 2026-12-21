import { expect, test } from 'bun:test';
import { shouldReturnLostVersion } from './should-return-lost-version.ts';

test.each([
  { liveLoaded: true, versionLoaded: false, returned: true },
  { liveLoaded: true, versionLoaded: true, returned: false },
  { liveLoaded: false, versionLoaded: false, returned: false },
  { liveLoaded: false, versionLoaded: true, returned: false },
])(
  'it answers $returned with the live version loaded $liveLoaded and the attempt version loaded $versionLoaded',
  (row) => {
    expect(shouldReturnLostVersion(row)).toStrictEqual(row.returned);
  },
);
