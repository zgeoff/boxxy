// Removes the globals that let a flow read the clock, draw a random number or schedule work the
// history can't settle. The evaluator installs it after the engine loads and before the flows do.
// It catches an honest mistake. It is no security boundary: the realm still holds other ways to
// reach the clock, such as `Intl.DateTimeFormat`.
export function installGuard(): void {
  const refuse = (name: string) => () => {
    throw new Error(`a flow may not call ${name}`);
  };
  const RefusedDate = new Proxy(Date, {
    construct: refuse('new Date()'),
    apply: refuse('Date()'),
    get: (target, property) =>
      property === 'now' ? refuse('Date.now()') : Reflect.get(target, property),
  });
  Object.assign(globalThis, {
    Date: RefusedDate,
    setTimeout: refuse('setTimeout'),
    setInterval: refuse('setInterval'),
    setImmediate: refuse('setImmediate'),
    fetch: refuse('fetch'),
  });
  Math.random = refuse('Math.random');
  performance.now = refuse('performance.now');
}
