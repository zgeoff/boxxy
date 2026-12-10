import { expect, test } from 'bun:test';
import { hashBytes } from '@boxxy/content-hash';
import type { Bundled } from '@boxxy/model';
import { buildVersion } from './build-version.ts';

function setupTest() {
  const bundled: { files: ReadonlyMap<string, Uint8Array> | null } = { files: null };

  const source = new Map([['deployment.ts', new TextEncoder().encode('export default {};')]]);

  const buildWith = (answer: Bundled) =>
    buildVersion(source, {
      bundle: (files) => {
        bundled.files = files;

        return Promise.resolve(answer);
      },
    });

  return { bundled, source, buildWith };
}

test('it returns the bundle with the content hash of its bytes', async () => {
  const ctx = setupTest();

  const bundle = new TextEncoder().encode('module.exports = {};');

  const built = await ctx.buildWith({ ok: true, value: bundle });

  expect(built).toStrictEqual({
    ok: true,
    value: { bundle, hash: hashBytes(new TextEncoder().encode('module.exports = {};')) },
  });
});

test('it returns each message of a bundler that refuses the files', async () => {
  const ctx = setupTest();

  const built = await ctx.buildWith({ ok: false, failure: ['deployment.ts imports left-pad'] });

  expect(built).toStrictEqual({ ok: false, failure: ['deployment.ts imports left-pad'] });
});

test('it hands the bundler the source files as given', async () => {
  const ctx = setupTest();

  await ctx.buildWith({ ok: true, value: new Uint8Array() });

  expect(ctx.bundled.files).toBe(ctx.source);
});
