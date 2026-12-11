import { isRecord } from '@zgeoff/std';

// The paths where the two JSON values differ, such as `pullRequest.head`, `sections.1` or `["a.b"]`
// for a name with a dot, or `[""]` for the empty name. Two objects or two arrays differ at each child path that differs, and any
// other two values at their own path, where the empty path is the whole value.
export function collectValueDiff(left: unknown, right: unknown, path = ''): string[] {
  const children = collectChildren(left, right);

  if (children === null) {
    return Object.is(left, right) ? [] : [path];
  }

  return children.flatMap(([name, leftChild, rightChild]) =>
    collectValueDiff(leftChild, rightChild, toChildPath(path, name)),
  );
}

type Child = readonly [name: string, left: unknown, right: unknown];

// each child of two objects or of two arrays, by name; null for any other two values
function collectChildren(left: unknown, right: unknown): Child[] | null {
  if (Array.isArray(left) && Array.isArray(right)) {
    const length = Math.max(left.length, right.length);

    return Array.from({ length }, (_, index) => [String(index), left[index], right[index]]);
  }

  if (isRecord(left) && isRecord(right)) {
    const names = [...new Set([...Object.keys(left), ...Object.keys(right)])];

    return names.map((name) => [name, left[name], right[name]]);
  }

  return null;
}

function toChildPath(path: string, name: string): string {
  if (name === '' || /[.[\]"]/u.test(name)) {
    return `${path}[${JSON.stringify(name)}]`;
  }

  return path === '' ? name : `${path}.${name}`;
}
