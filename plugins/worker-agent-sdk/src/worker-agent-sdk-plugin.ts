import { definePlugin } from '@boxxy/kit';
import { agentSession } from './agent-session.ts';
import { pluginSettingsSchema } from './plugin-settings-schema.ts';

export const workerAgentSdkPlugin = definePlugin({
  name: 'worker-agent-sdk',
  workers: [agentSession],
  settings: pluginSettingsSchema,
});
