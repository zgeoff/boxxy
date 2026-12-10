import type { StartRequest } from '@boxxy/model';
import { renderPromptTemplate } from '@boxxy/prompt-template';

// Renders the recipe's prompt template for the run. The template reads the run's input as JSON
// text in `input`, and the item's title, key and repo; every other placeholder is empty. A run on
// a try gets the try's branch rule after the template.
export function renderAgentPrompt(template: string, request: StartRequest): string {
  const prompt = renderTemplate(template, request);

  return request.try === null
    ? prompt
    : `${prompt}\n\nThis run is on the try ${request.try.id}. Push only to branches under try/${request.try.id}/, and open each pull request as a draft labelled try.`;
}

function renderTemplate(template: string, request: StartRequest): string {
  return renderPromptTemplate(template, {
    input: JSON.stringify(request.input),
    title: request.context.title,
    item_ref: request.context.item,
    repo: request.context.fields['repo'] ?? '',
    attempt_id: request.attemptId,
    ticket: '',
    outcome: '',
    body: '',
    acceptance: '',
    design: '',
    conclusion: '',
    findings: '',
    stopped: '',
    previous: '',
    notes: '',
    security: '',
    kind: '',
    design_mode: '',
  });
}
