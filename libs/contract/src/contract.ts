import { itemContract } from './item-contract.ts';
import { loopContract } from './loop-contract.ts';
import { runContract } from './run-contract.ts';

// boxxy's API: the server serves it, and the CLI and the MCP tools are generated from it.
export const contract = {
  ...loopContract,
  item: itemContract,
  run: runContract,
};
