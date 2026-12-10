import type { Version } from '@boxxy/engine';

// Each file the recipe's `deploymentFile()` settings name, a folder as each file under it, path to
// text, from the files the version stored at its put.
export function collectRecipeFiles(version: Version, recipe: string): Record<string, string> {
  const paths = version.deploymentFiles
    .filter((file) => file.recipe === recipe)
    .map((file) => file.path);

  return Object.fromEntries(
    [...version.files].filter(([path]) =>
      paths.some((named) => path === named || path.startsWith(`${named}/`)),
    ),
  );
}
