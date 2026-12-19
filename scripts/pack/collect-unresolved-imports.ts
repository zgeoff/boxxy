import type { Expression, ParseResult } from 'oxc-parser';
import { Visitor, parseSync } from 'oxc-parser';

export interface PackedSource {
  // relative to the package folder
  readonly path: string;

  readonly text: string;
}

// The faults of a package whose shipped source imports a bare name that a consumer's install does
// not bring: a dev dependency is never installed, and an optional peer counts as listed. A source
// that doesn't parse is a fault too, because its imports can't be read.
export function collectUnresolvedImports(
  manifestText: string,
  sources: readonly PackedSource[],
): string[] {
  const manifest: unknown = JSON.parse(manifestText);
  const listed = collectListedNames(manifest);

  return sources.flatMap((source) => {
    const parsed = parseSync(source.path, source.text);

    if (parsed.errors.length > 0) {
      return parsed.errors.map((error) => `${source.path} does not parse: ${error.message}`);
    }

    return collectSpecifiers(parsed)
      .map((specifier) => toPackageName(specifier))
      .filter((name) => isBareName(name) && !listed.has(name))
      .toSorted()
      .filter((name, index, names) => names.indexOf(name) === index)
      .map(
        (name) => `${source.path} imports ${name}, which the manifest lists in no dependency field`,
      );
  });
}

const dependencyFields = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const;

function collectListedNames(manifest: unknown): Set<string> {
  const names = new Set<string>(['bun']);

  if (typeof manifest !== 'object' || manifest === null) {
    return names;
  }

  if ('name' in manifest && typeof manifest.name === 'string') {
    names.add(manifest.name);
  }

  for (const field of dependencyFields) {
    const value: unknown = Reflect.get(manifest, field);

    if (typeof value === 'object' && value !== null) {
      for (const name of Object.keys(value)) {
        names.add(name);
      }
    }
  }

  return names;
}

// The module record holds the static imports and re-exports, type-only ones too. It holds a
// dynamic import only as a span, and a type query `import('x').T` or an `import x = require('x')`
// not at all, so those come from the tree, when their source is a string with no substitution.
function collectSpecifiers(parsed: ParseResult): string[] {
  const sourceNodes: Expression[] = [];

  new Visitor({
    ImportExpression: (node) => {
      sourceNodes.push(node.source);
    },
    TSImportType: (node) => {
      sourceNodes.push(node.source);
    },
    TSExternalModuleReference: (node) => {
      sourceNodes.push(node.expression);
    },
  }).visit(parsed.program);

  return [
    ...parsed.module.staticImports.map((entry) => entry.moduleRequest.value),
    ...parsed.module.staticExports.flatMap((entry) =>
      entry.entries.flatMap((exported) =>
        exported.moduleRequest === null ? [] : [exported.moduleRequest.value],
      ),
    ),
    ...sourceNodes.flatMap((node) => collectStringLiteral(node)),
  ];
}

function collectStringLiteral(node: Expression): string[] {
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return [node.value];
  }

  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    const cooked = node.quasis[0]?.value.cooked;

    return cooked === undefined || cooked === null ? [] : [cooked];
  }

  return [];
}

function toPackageName(specifier: string): string {
  const parts = specifier.split('/');

  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier);
}

function isBareName(name: string): boolean {
  return !name.startsWith('.') && !name.startsWith('node:') && !name.startsWith('bun:');
}
