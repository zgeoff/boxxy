import { expect, test } from 'bun:test';
import { buildNoteDeployment } from '../test-utils/build-note-deployment.ts';
import { resolveDeclaredInstalled } from './resolve-declared-installed.ts';

test('it names each worker, function, process and reporter the deployment plug-ins declare', async () => {
  const bundle = new TextEncoder().encode(buildNoteDeployment());

  const installed = await resolveDeclaredInstalled(bundle);

  expect(installed).toStrictEqual({
    workers: ['writer'],
    functions: [],
    processes: [],
    reporters: [],
  });
});

test('it names nothing for a bundle that throws while it loads', async () => {
  const bundle = new TextEncoder().encode(
    buildNoteDeployment({ preamble: "throw new Error('broken');" }),
  );

  const installed = await resolveDeclaredInstalled(bundle);

  expect(installed).toStrictEqual({
    workers: [],
    functions: [],
    processes: [],
    reporters: [],
  });
});
