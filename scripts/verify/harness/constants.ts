import path from 'node:path';

export const repoRoot = path.join(import.meta.dir, '..', '..', '..');
export const exampleFolder = path.join(repoRoot, 'examples', 'deployment');
export const cliPath = path.join(repoRoot, 'apps', 'cli', 'src', 'main.ts');

// The owner's token on the local server only; the server listens on localhost, and each run starts
// from an empty store.
export const ownerToken = 'boxxy-verify-owner';

// The invented secrets of the local door's two service clients: `verify-agent` holds the read and
// write scopes, and `verify-reader` the read scope only. The service-token file holds only digests.
export const agentSecret = 'svcs_verifyagentverifyagentverifyagent01';
export const readerSecret = 'svcs_verifyreaderverifyreaderverifyrea01';
