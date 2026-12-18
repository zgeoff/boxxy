import type { Middleware, ServerPlugin } from '../types.ts';

// Each reason the server install's parts can't start: an empty middleware list, a name two
// plug-ins declare, a worker, function or reporter a plug-in declares and doesn't host, and an
// event whose declaration and feed differ.
export function collectStartRefusals(
  plugins: readonly ServerPlugin[],
  middleware: readonly Middleware[],
): readonly string[] {
  return [
    ...(middleware.length === 0 ? ['middleware is empty: list at least one middleware'] : []),
    ...collectDuplicates(
      'worker',
      plugins.map((plugin) => [plugin, plugin.plugin.workers ?? []]),
    ),
    ...collectDuplicates(
      'function',
      plugins.map((plugin) => [plugin, plugin.plugin.functions ?? []]),
    ),
    ...collectDuplicates(
      'reporter',
      plugins.map((plugin) => [plugin, plugin.plugin.reporters ?? []]),
    ),
    ...collectDuplicates(
      'event',
      plugins.map((plugin) => [plugin, plugin.plugin.events ?? []]),
    ),
    ...collectDuplicates(
      'sink',
      plugins.map((plugin) => [plugin, plugin.sinks ?? []]),
    ),
    ...plugins.flatMap((plugin) => [
      ...collectUnhosted(plugin, 'worker', plugin.plugin.workers ?? [], plugin.hosts),
      ...collectUnhosted(plugin, 'function', plugin.plugin.functions ?? [], plugin.functions),
      ...collectUnhosted(plugin, 'reporter', plugin.plugin.reporters ?? [], plugin.reporters ?? {}),
      ...collectUnfed(plugin),
    ]),
  ];
}

interface Named {
  readonly name: string;
}

// Each plug-in with the parts of one kind it brings.
function collectDuplicates(
  part: string,
  declared: readonly (readonly [ServerPlugin, readonly Named[]])[],
): readonly string[] {
  const owners = new Map<string, string[]>();

  for (const [plugin, parts] of declared) {
    for (const named of parts) {
      owners.set(named.name, [...(owners.get(named.name) ?? []), plugin.plugin.name]);
    }
  }

  return [...owners.entries()]
    .filter(([, names]) => names.length > 1)
    .map(([name, names]) => `the ${part} ${name} is declared by the plug-ins ${names.join(', ')}`);
}

function collectUnhosted(
  plugin: ServerPlugin,
  part: string,
  declared: readonly Named[],
  hosted: Readonly<Record<string, unknown>>,
): readonly string[] {
  return declared
    .filter((named) => !Object.hasOwn(hosted, named.name))
    .map(
      (named) =>
        `the plug-in ${plugin.plugin.name} declares the ${part} ${named.name} and hosts none`,
    );
}

// The events a plug-in declares and the feeds it gives must be the same names.
function collectUnfed(plugin: ServerPlugin): readonly string[] {
  const feeds = plugin.feeds ?? {};
  const declared = (plugin.plugin.events ?? []).map((event) => event.name);

  return [
    ...declared
      .filter((name) => !Object.hasOwn(feeds, name))
      .map((name) => `the plug-in ${plugin.plugin.name} declares the event ${name} and feeds none`),
    ...Object.keys(feeds)
      .filter((name) => !declared.includes(name))
      .map((name) => `the plug-in ${plugin.plugin.name} feeds the event ${name} and declares none`),
  ];
}
