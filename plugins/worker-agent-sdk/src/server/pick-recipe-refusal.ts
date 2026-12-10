import type { JudgedRecipe } from '@boxxy/kit';
import { agentSession } from '../agent-session.ts';
import type { WorkerAgentSdkConfig } from './types.ts';

// the built-in tool that waits on a person mid-run
const askTool = 'AskUserQuestion';

// The reason a version's put refuses a recipe on `agent-session`, or null to take it.
export function pickRecipeRefusal(
  config: WorkerAgentSdkConfig,
  recipe: JudgedRecipe,
): string | null {
  if (recipe.worker !== agentSession.name) {
    return null;
  }

  const settings = agentSession.settings.parse(recipe.settings);
  const agent = config.agents[settings.agent];

  if (agent === undefined) {
    return `the server install has no agent named ${settings.agent}`;
  }

  const reasons = [
    ...collectOutsideTools(settings.tools, agent.tools).map(
      (tool) => `the tool ${tool} is outside agent ${settings.agent}'s tools`,
    ),
    ...(settings.tools.includes(askTool)
      ? [`the tool ${askTool} waits on a person mid-run; declare an outcome for that instead`]
      : []),
    ...(agent.steps !== undefined && !agent.steps.includes(recipe.step)
      ? [`agent ${settings.agent} may run only the steps ${agent.steps.join(', ')}`]
      : []),
    ...(agent.steps === undefined && (config.requireListed ?? []).includes(recipe.step)
      ? [`the step ${recipe.step} needs an agent that lists it, and ${settings.agent} lists none`]
      : []),
  ];

  return reasons.length === 0 ? null : reasons.join('; ');
}

function collectOutsideTools(tools: readonly string[], allowed: readonly string[]): string[] {
  return tools.filter((tool) => !allowed.includes(tool));
}
