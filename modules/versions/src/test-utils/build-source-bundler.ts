import type { Bundled, Bundler } from '@boxxy/model';

// The fake bundler: the source's `deployment.js`, written as one CommonJS module, is the bundle.
export function buildSourceBundler(): Bundler {
  return {
    bundle: (files) => {
      const entry = files.get('deployment.js');

      const bundled: Bundled =
        entry === undefined
          ? { ok: false, failure: ['the source has no deployment.js'] }
          : { ok: true, value: entry };

      return Promise.resolve(bundled);
    },
  };
}
