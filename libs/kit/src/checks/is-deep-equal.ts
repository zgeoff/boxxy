export function isDeepEqual(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((entry, index) => isDeepEqual(entry, right[index]))
    );
  }

  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) {
    return left === right;
  }

  const leftEntries = Object.entries(left);
  const rightKeys = Object.keys(right);

  return (
    leftEntries.length === rightKeys.length &&
    leftEntries.every(
      ([key, value]) =>
        Object.hasOwn(right, key) &&
        isDeepEqual(value, Object.getOwnPropertyDescriptor(right, key)?.value),
    )
  );
}
