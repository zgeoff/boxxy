import { itemContract } from './procedure-groups/item-contract.ts';
import { loopContract } from './procedure-groups/loop-contract.ts';
import { runContract } from './procedure-groups/run-contract.ts';

// boxxy's API: the server serves it, and the CLI and the MCP tools are generated from it.
export const contract = {
  ...loopContract,
  item: itemContract,
  run: runContract,
};
