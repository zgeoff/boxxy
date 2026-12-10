import { repoNameSchema } from '../repo-name-schema.ts';
import type { AgentEntry } from './types.ts';

const skillNamePattern = /^(?!\.\.?$)[\w.-]+$/u;

export interface StartScope {
  readonly agentName: string;
  readonly agent: AgentEntry | undefined;
  readonly step: string;
  readonly repo: string | null;

  // the recipe's tools, and the server install's steps that need an agent which lists them
  readonly tools: readonly string[];
  readonly requireListed: readonly string[];
  readonly skills: readonly string[];
  readonly hasSkillsSource: boolean;
}

// The reason a start refuses a run, or null to start it. The put checked the recipe's agent, but
// the server's configuration can change after the claim, and only a start sees the run's repo.
// So a start checks the agent's steps, tools and repos against the configuration again.
export function pickStartRefusal(scope: StartScope): string | null {
  if (scope.repo !== null && !repoNameSchema.safeParse(scope.repo).success) {
    return `the repo ${scope.repo} is not an owner/name pair`;
  }

  const badSkill = scope.skills.find((skill) => !skillNamePattern.test(skill));

  if (badSkill !== undefined) {
    return `the skill ${badSkill} is not a folder name`;
  }

  if (scope.agent === undefined) {
    return `the server install has no agent named ${scope.agentName}`;
  }

  const allowed = scope.agent.tools;
  const steps = scope.agent.steps;

  if (
    (steps !== undefined && !steps.includes(scope.step)) ||
    (steps === undefined && scope.requireListed.includes(scope.step)) ||
    scope.tools.some((tool) => !allowed.includes(tool))
  ) {
    return 'agent out of scope';
  }

  if (
    scope.agent.repos !== undefined &&
    (scope.repo === null || !scope.agent.repos.includes(scope.repo))
  ) {
    return 'agent out of scope';
  }

  if (scope.skills.length > 0 && !scope.hasSkillsSource) {
    return "the recipe names skills, and the deployment's settings name no skills source";
  }

  return null;
}
