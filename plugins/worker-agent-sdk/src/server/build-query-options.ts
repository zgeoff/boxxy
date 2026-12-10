import type { Options } from '@anthropic-ai/claude-agent-sdk';
import type { z } from 'zod';
import type { agentSession } from '../agent-session.ts';
import type { AgentEntry } from './types.ts';

export interface QueryRun {
  readonly folder: string;
  readonly skillsPlugin: string;
  readonly settings: z.output<typeof agentSession.settings>;
  readonly agent: AgentEntry;
  readonly outcomes: Record<string, unknown>;
  readonly session: { readonly kind: 'fresh' | 'resume'; readonly id: string };
  readonly tryID: string | null;
  readonly abortController: AbortController;
}

// The options of one attempt's `query()`. The agent gets the recipe's tools and nothing else, and
// the agent entry's environment and nothing of the server's. With no setting sources, a repo's own
// settings can't add hooks or servers that run outside the recipe's tools.
export function buildQueryOptions(run: QueryRun): Options {
  const tryEnv = run.tryID === null ? {} : { BOXXY_TRY: run.tryID };

  const session =
    run.session.kind === 'resume' ? { resume: run.session.id } : { sessionId: run.session.id };

  return {
    cwd: run.folder,
    model: run.settings.model,
    effort: run.settings.effort,
    tools: [...run.settings.tools],
    allowedTools: [...run.settings.tools],
    permissionMode: run.agent.permissionMode ?? 'dontAsk',
    plugins: [{ type: 'local', path: run.skillsPlugin }],
    settingSources: [],
    strictMcpConfig: true,
    env: { ...run.agent.env, ...tryEnv },
    outputFormat: { type: 'json_schema', schema: run.outcomes },
    abortController: run.abortController,
    ...session,
  };
}
