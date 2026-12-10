import vm from 'node:vm';
import type { Result } from '@boxxy/engine';

// Runs the bundle in a fresh context on each call, so no module-level value carries from one
// evaluation to the next.
export type DeploymentLoad = () => Promise<Result<unknown, string>>;

// A fresh context has no timers, `fetch` or `performance`, so the script removes only `Date` and
// `Math.random`. A flow that reaches for any of them throws.
const removalScript = 'delete globalThis.Date; delete Math.random;';

export function makeDeploymentLoader(bundle: Uint8Array): DeploymentLoad {
  const script = buildScript(bundle);
  const shared = readSharedModules();

  return async () => {
    if (!script.ok) {
      return script;
    }

    const modules = await shared;

    try {
      const context = vm.createContext({});

      vm.runInContext(removalScript, context);

      const exported: { exports: unknown } = { exports: {} };
      const run: unknown = script.value.runInContext(context);

      if (typeof run !== 'function') {
        return { ok: false, failure: 'the bundle is not one module' };
      }

      Reflect.apply(run, undefined, [makeSharedRequire(modules), exported]);

      return isDefaultExport(exported.exports)
        ? { ok: true, value: exported.exports.default }
        : { ok: false, failure: 'the deployment has no default export' };
    } catch (error) {
      return { ok: false, failure: describeError(error) };
    }
  };
}

// A bundle that doesn't compile fails each load with its error, so a check answers at once.
function buildScript(bundle: Uint8Array): Result<vm.Script, string> {
  try {
    const script = new vm.Script(
      `(function (require, module) {${new TextDecoder().decode(bundle)}\n})`,
      { filename: 'deployment.js' },
    );

    return { ok: true, value: script };
  } catch (error) {
    return { ok: false, failure: describeError(error) };
  }
}

function describeError(error: unknown): string {
  return Error.isError(error) ? error.message : String(error);
}

// The bundle holds every import but the kit and zod, which resolve to the evaluator's own copies.
async function readSharedModules(): Promise<ReadonlyMap<string, unknown>> {
  const [kit, zod] = await Promise.all([import('@boxxy/kit'), import('zod')]);

  return new Map<string, unknown>([
    ['@boxxy/kit', kit],
    ['zod', zod],
  ]);
}

function makeSharedRequire(modules: ReadonlyMap<string, unknown>): (name: string) => unknown {
  return (name) => {
    if (!modules.has(name)) {
      throw new Error(`the evaluator has no module ${name}`);
    }

    return modules.get(name);
  };
}

function isDefaultExport(value: unknown): value is { readonly default: unknown } {
  return typeof value === 'object' && value !== null && 'default' in value;
}
