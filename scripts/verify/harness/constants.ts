import path from 'node:path';

export const repoRoot = path.join(import.meta.dir, '..', '..', '..');
export const exampleFolder = path.join(repoRoot, 'examples', 'deployment');
export const cliPath = path.join(repoRoot, 'apps', 'cli', 'src', 'main.ts');

// The owner's token on the local server only; the server listens on localhost, and each run starts
// from an empty store.
export const ownerToken = 'boxxy-verify-owner';
