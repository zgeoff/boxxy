import { expect, test } from 'bun:test';
import { checkBundle } from '@boxxy/versions';
import { buildStampDeployment } from './build-stamp-deployment.ts';

test('it builds a deployment that passes the check, with its report bound to notify', async () => {
  const checked = await checkBundle(new TextEncoder().encode(buildStampDeployment()));

  expect(checked).toStrictEqual({
    kind: 'checked',
    faults: [],
    bindings: [{ flow: 'stamp', report: 'status', reporter: 'notify' }],
  });
});
