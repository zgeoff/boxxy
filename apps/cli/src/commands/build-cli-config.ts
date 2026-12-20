import { contract, findCLIDescription } from '@boxxy/contract';
import { getMcpToolMeta } from '@orpc/mcp';
import type { CLIConfig, ExtraCommand } from '@zgeoff/orpc-cli';
import type { LocalCommands, StreamCommands } from '../types.ts';
import { formatPlan } from './format-plan.ts';
import { formatTry } from './format-try.ts';
import { formatWhy } from './format-why.ts';

type Extra = ExtraCommand<typeof contract>;

// The CLI's shape: one command per procedure. `build` and `check` run on the working tree, `plan`
// and `draft put` send its files, and `item watch` streams, which `@zgeoff/orpc-cli` can't, so
// each is written by hand in place of its generated command.
export function buildCLIConfig(local: LocalCommands, streams: StreamCommands) {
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
    description:
      "Sends the working tree's files to the server, which builds and checks them into a draft, and returns the draft's id, its version hash and when it expires. Run boxxy check first, so you can fix every fault at once. The server refuses a put while it holds 20 drafts. A draft never changes, and expires 24 hours after the put.",
    args: {},
    run: async (context) => {
      const files = await local.readFiles();
      const output = await context.client.draft.put({ files });

      return { kind: 'ok', output };
    },
  };

  const addClient: Extra = {
    description: findCLIDescription(contract.auth.addClient)?.description ?? '',
    args: {
      name: {
        type: 'positional',
        required: true,
        description: "The client's name, which the sign-in page shows",
      },
      'redirect-uri': {
        type: 'string',
        multiple: true,
        required: true,
        description: 'A URI the client may send the owner back to; repeat it for each URI',
      },
    },
    run: async (context) => {
      const [name] = context.positionals;
      const redirectURIs = readRedirectURIs(context.values['redirect-uri']);

      const output = await context.client.auth.addClient({ name: name ?? '', redirectURIs });

      return { kind: 'ok', output };
    },
  };

  const watch: Extra = {
    description: findCLIDescription(contract.item.watch)?.description ?? '',
    args: {
      awaiting: {
        type: 'boolean',
        description: 'Watch the items that wait on a message; pass this or --ended',
      },
      ended: {
        type: 'boolean',
        description: 'Watch the items that end; pass this or --awaiting',
      },
      since: {
        type: 'number',
        description:
          'With --ended: first print each ending after this record sequence, then the new ones',
      },
    },
    run: (context) => streams.runWatch(context),
  };

  return {
    name: 'boxxy',
    contract,
    overrides: {
      build: { hidden: true },
      check: { hidden: true },
      'deployment.plan': { hidden: true },
      'draft.put': { hidden: true },
      'auth.addClient': { hidden: true },
      'auth.enroll': {
        human: (output) =>
          `Enrollment link: ${output.link}\nToken: ${output.token}\nOpen the link in your browser now and enter the token when it asks. The token enrolls one passkey and expires soon.`,
      },
      'auth.listClients': { command: ['auth', 'clients', 'list'] },
      'auth.removeClient': { command: ['auth', 'clients', 'remove'], positionals: ['client'] },
      'auth.listGrants': { command: ['auth', 'grants', 'list'] },
      'auth.revokeGrant': { command: ['auth', 'grants', 'revoke'], positionals: ['grant'] },
      'history.pull': { positionals: ['item'] },
      'item.get': { positionals: ['item'] },
      'item.why': { command: ['why'], positionals: ['item'], human: formatWhy },
      'try.get': { positionals: ['try'], human: formatTry },
    },
    extra: {
      build,
      check,
      plan,
      'draft put': draftPut,
      'auth clients add': addClient,
      'item watch': watch,
    },
  } satisfies CLIConfig<typeof contract>;
}

// The procedure's tool description, which the generated commands show as their help line too.
function getDescription(procedure: Parameters<typeof getMcpToolMeta>[0]): string {
  return getMcpToolMeta(procedure)?.description ?? '';
}

// The flag's values, which gunshi gives as a list when the flag repeats.
function readRedirectURIs(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}
