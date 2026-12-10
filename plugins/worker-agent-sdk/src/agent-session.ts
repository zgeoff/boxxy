import { defineWorker, deploymentFile } from '@boxxy/kit';
import { z } from 'zod';

const names = z.array(z.string());

export const agentSession = defineWorker({
  name: 'agent-session',
  settings: z.object({
    // an entry in the server install's configuration, which gives the environment
    agent: z.string(),
    model: z.string(),
    effort: z.enum(['low', 'medium', 'high', 'max']),

    // a Liquid template that reads the run's input
    prompt: deploymentFile(),

    // the run's whole tool inventory, within the agent entry's
    tools: names,

    // skill names from the deployment's pinned skills source
    skills: names,
  }),
  can: { continue: true },
  effects: 'write',
});
