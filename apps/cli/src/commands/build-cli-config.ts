import { contract } from '@boxxy/contract';
import { getMcpToolMeta } from '@orpc/mcp';
import type { CLIConfig, ExtraCommand } from '@zgeoff/orpc-cli';
import type { LocalCommands } from '../types.ts';
import { formatPlan } from './format-plan.ts';

type Extra = ExtraCommand<typeof contract>;

// The CLI's shape: one command per procedure. `build` and `check` run on the working tree, and
// `plan` and `draft put` send its files, so each is written by hand in place of its generated
// command.
export function buildCLIConfig(local: LocalCommands) {
  const build: Extra = {
    description: getDescription(contract.build),
    args: {},
    run: () => local.runBuild(),
  };

  const check: Extra = {
    description: getDescription(contract.check),
    args: {},
    run: () => local.runCheck(),
  };

  const plan: Extra = {
    description:
      "Sends the working tree's files to the server's plan. The server refuses every plan, because it evaluates no working tree. To see what a change does to a real item, put a draft and file a try on it.",
    args: {
      sample: {
        type: 'number',
        default: 200,
        description: 'How many ended items to evaluate beside every open one',
      },
    },
    run: async (context) => {
      const files = await local.readFiles();

      const output = await context.client.deployment.plan({
        files,
        sample: Number(context.values['sample']),
      });

      return { kind: 'ok', output, human: formatPlan(output) };
    },
  };

  const draftPut: Extra = {
    description: getDescription(contract.draft.put),
    args: {
      'base-commit': {
        type: 'string',
        required: true,
        description: 'The commit the working tree is based on',
      },
    },
    run: async (context) => {
      const files = await local.readFiles();

      const output = await context.client.draft.put({
        files,
        baseCommit: String(context.values['base-commit']),
      });

      return { kind: 'ok', output };
    },
  };

  return {
    name: 'boxxy',
    contract,
    overrides: {
      build: { hidden: true },
      check: { hidden: true },
      'deployment.plan': { hidden: true },
      'draft.put': { hidden: true },
      'history.pull': { positionals: ['item'] },
      'item.get': { positionals: ['item'] },
      'item.why': { command: ['why'], positionals: ['item'] },
      'try.get': { positionals: ['try'] },
    },
    extra: { build, check, plan, 'draft put': draftPut },
  } satisfies CLIConfig<typeof contract>;
}

// The procedure's tool description, which the generated commands show as their help line too.
function getDescription(procedure: Parameters<typeof getMcpToolMeta>[0]): string {
  return getMcpToolMeta(procedure)?.description ?? '';
}
