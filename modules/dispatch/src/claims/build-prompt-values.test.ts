import { expect, test } from 'bun:test';
import { brandSchemas } from '@boxxy/model';
import type { ItemFields } from '@boxxy/model';
import { buildMockV1ItemView } from '@boxxy/model/test-utils/build-mock-v1-item-view';
import { renderPromptTemplate } from '@boxxy/prompt-template';
import { buildExampleLoadInput } from '@boxxy/rules/test-utils/build-example-load-input';
import { buildPromptValues } from './build-prompt-values.ts';
import type { Previous } from './types.ts';

function setupTest() {
  const previous: Previous = {
    attempt: brandSchemas.attemptId.parse('0192f0c4-7b1e-7a10-9d55-3f2a1c0e9b70'),
    number: 1,
    failure: 'stalled',
    exitDetail: null,
    ranMs: 120_000,
    pullRequest: null,
    commits: null,
    commitsError: null,
    closeOut: null,
    notes: [],
    transcript: { state: 'not-saved', command: 'boxxy attempt transcript 0192f0c4' },
  };

  return { previous };
}

test('it builds every placeholder from the item, the notes and the phase input', () => {
  const item = buildMockV1ItemView({
    title: 'Add a retry',
    outcome: 'A failed upload sends again.',
    body: '## Scope\n\nThe upload row only.',
    acceptance: [{ id: brandSchemas.criterionId.parse('a1'), text: 'It retries', evidence: [] }],
  });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [
      {
        item: item.id,
        seq: 2,
        text: 'Second',
        by: 'boxxy:owner:local',
        at: brandSchemas.instant.parse(86_400_000),
      },
      {
        item: item.id,
        seq: 1,
        text: 'First',
        by: 'boxxy:owner:local',
        at: brandSchemas.instant.parse(0),
      },
    ],
    input: {
      design: { text: 'One button.\n\n```ts\nretry();\n```', location: 'docs/design/retry.md' },
      sentBack: {
        from: 'review',
        head: 'e83c5163316f89bfbde7d9ab23ca2e25604af290',
        open: { high: 1, medium: 2, low: 0 },
        answerHint: 'Reply to each open finding.',
      },
    },
  });

  expect(values).toStrictEqual({
    title: 'Add a retry',
    outcome: 'A failed upload sends again.',
    body: '## Scope\n\nThe upload row only.',
    repo: item.repo,
    item_ref: item.ref,
    kind: 'core.issue',
    design_mode: 'agent',
    attempt_id: 'att-1',
    acceptance: '- a1: It retries',
    design: 'One button.\n\n```ts\nretry();\n```\n\nLocation: docs/design/retry.md',
    conclusion: '',
    findings:
      'The review at e83c5163316f89bfbde7d9ab23ca2e25604af290 left findings open: high 1, medium 2, low 0.\n\nReply to each open finding.',
    stopped: '',
    previous: '',
    notes: '- 1970-01-01: First\n- 1970-01-02: Second',
    security: '',
    ticket: expect.stringMatching(/^# Add a retry\n\nA failed upload sends again\.\n\n## Scope/u),
    input: expect.any(String),
  });
});

test.each([
  [
    'the head it read',
    'e83c5163316f89bfbde7d9ab23ca2e25604af290',
    'The verify at e83c5163316f89bfbde7d9ab23ca2e25604af290 failed these features:\n\n- upload-retry\n- upload-progress',
  ],
  ['no head', null, 'The verify failed these features:\n\n- upload-retry\n- upload-progress'],
])('it lists the failed features of a verify send-back, with %s', (_title, head, findings) => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    input: {
      design: null,
      sentBack: { from: 'verify', head, features: ['upload-retry', 'upload-progress'] },
    },
  });

  expect([values.findings, values.ticket]).toStrictEqual([
    findings,
    `# T\n\nO\n\n## Findings to answer\n\n${findings}`,
  ]);
});

test('it prints the owner findings of a send-back whole, with the head the owner read', () => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });
  const findings = 'The new rule contradicts the old one.\n\n- say which wins\n- {{ not a tag }}';

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    input: {
      design: null,
      sentBack: {
        from: 'owner',
        head: 'e83c5163316f89bfbde7d9ab23ca2e25604af290',
        findings,
      },
    },
  });

  expect(values.findings).toBe(
    `The owner read e83c5163316f89bfbde7d9ab23ca2e25604af290 and sent it back with these findings:\n\n${findings}`,
  );
});

test('it joins the ticket in order, with each section that has content under its heading', () => {
  const item = buildMockV1ItemView({
    title: 'Add a retry',
    outcome: 'Done.',
    body: 'Body.',
    acceptance: [{ id: brandSchemas.criterionId.parse('a1'), text: 'It retries', evidence: [] }],
  });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [
      {
        item: item.id,
        seq: 1,
        text: 'A note',
        by: 'boxxy:owner:local',
        at: brandSchemas.instant.parse(0),
      },
    ],
    input: { design: { text: 'The design.', location: null } },
  });

  expect(values.ticket).toBe(
    [
      '# Add a retry',
      'Done.',
      'Body.',
      '## Acceptance\n\n- a1: It retries',
      '## Design\n\nThe design.',
      '## Notes from the owner\n\n- 1970-01-01: A note',
    ].join('\n\n'),
  );
});

test('it gives the conclusion of the design, and puts it in the ticket after the design', () => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    input: {
      design: { text: 'Read the upload logs.', location: null },
      conclusion: 'The retries come from the proxy timeout.',
    },
  });

  expect([values.conclusion, values.ticket]).toStrictEqual([
    'The retries come from the proxy timeout.',
    '# T\n\nO\n\n## Design\n\nRead the upload logs.\n\n## Conclusion\n\nThe retries come from the proxy timeout.',
  ]);
});

test('it renders the conclusion of the design in the example build prompt', () => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    input: {
      design: { text: 'Read the upload logs.', location: null },
      conclusion: 'The retries come from the proxy timeout.',
    },
  });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/build-v1.md'),
  );

  expect(renderPromptTemplate(template, values)).toContain(
    '## Design\n\nRead the upload logs.\n\n## Conclusion\n\nThe retries come from the proxy timeout.\n\n',
  );
});

test('it renders the rule against attribution trailers in the example build prompt', () => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });
  const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input: {} });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/build-v1.md'),
  );

  expect(renderPromptTemplate(template, values)).toContain(
    'Add no attribution to a commit message, a pull request title or a pull request body: no\n`Co-Authored-By` trailer, and no line that names the tool or the model that wrote the change.',
  );
});

test('it builds each empty section as the empty string', () => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    input: { acceptance: [] },
  });

  expect([
    values.body,
    values.acceptance,
    values.design,
    values.conclusion,
    values.findings,
    values.stopped,
    values.notes,
  ]).toStrictEqual(['', '', '', '', '', '', '']);

  expect(values.ticket).toBe('# T\n\nO');
});

test.each<[string, string, ItemFields, string]>([
  [
    'no kind and no design mode',
    'core.idea',
    {},
    'The request was filed with no kind and the design mode `agent`.',
  ],
  [
    'a kind and the attended design mode',
    'bug',
    { designMode: 'attended' },
    'The request was filed with the kind `bug` and the design mode `attended`.',
  ],
  [
    'a kind and the agent design mode',
    'core.issue',
    { designMode: 'agent' },
    'The request was filed with the kind `core.issue` and the design mode `agent`.',
  ],
])(
  'it renders the kind and the design mode of an item filed with %s',
  (_title, kind, fields, sentence) => {
    const item = buildMockV1ItemView({ kind: brandSchemas.itemKindName.parse(kind), fields });
    const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input: {} });

    const template =
      'The request was filed with {% if kind %}the kind `{{ kind }}`{% else %}no kind{% endif %} and the design mode `{{ design_mode }}`.';

    expect(renderPromptTemplate(template, values)).toBe(sentence);
  },
);

test('it renders the kind and the design mode in the example triage prompt', () => {
  const item = buildMockV1ItemView({
    kind: brandSchemas.itemKindName.parse('core.idea'),
    fields: { designMode: 'attended' },
  });

  const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input: {} });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/triage-v1.md'),
  );

  expect(renderPromptTemplate(template, values)).toContain(
    'The item was filed with no kind and the\ndesign mode `attended`.',
  );
});

test('it gives the security placeholder the text true for an item with the security mark', () => {
  const item = buildMockV1ItemView({ fields: { security: true } });
  const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input: {} });

  expect(values.security).toBe('true');
});

test('it gives the reason the last design stopped at, and puts it in the ticket before the notes', () => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [
      {
        item: item.id,
        seq: 1,
        text: 'Dark.',
        by: 'boxxy:owner:local',
        at: brandSchemas.instant.parse(0),
      },
    ],
    input: { acceptance: [], stopped: 'Should the default be light or dark?' },
  });

  expect([values.stopped, values.ticket]).toStrictEqual([
    'Should the default be light or dark?',
    '# T\n\nO\n\n## Where the last attempt stopped\n\nShould the default be light or dark?\n\n## Notes from the owner\n\n- 1970-01-01: Dark.',
  ]);
});

test.each([
  'prompts/triage-v1.md',
  'prompts/design-v1.md',
  'prompts/design-attended-v1.md',
  'prompts/build-v1.md',
])('it renders where the last attempt stopped in the example prompt %s', (path) => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    input: { acceptance: [], stopped: 'Should the default be light or dark?' },
  });

  const template = new TextDecoder().decode(buildExampleLoadInput().checkout.files.get(path));

  expect(renderPromptTemplate(template, values)).toContain(
    '# T\n\nO\n\n## Where the last attempt stopped\n\nShould the default be light or dark?\n\n',
  );
});

test.each([
  'prompts/triage-v1.md',
  'prompts/design-v1.md',
  'prompts/design-attended-v1.md',
  'prompts/build-v1.md',
])(
  'it renders the example prompt %s with no stopped section when the last attempt did not stop',
  (path) => {
    const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

    const values = buildPromptValues({
      item,
      attempt: 'att-1',
      notes: [],
      input: { acceptance: [], stopped: null },
    });

    const template = new TextDecoder().decode(buildExampleLoadInput().checkout.files.get(path));

    expect(renderPromptTemplate(template, values)).not.toContain(
      '## Where the last attempt stopped',
    );
  },
);

test('it renders the example build prompt with no design and no findings sections', () => {
  const item = buildMockV1ItemView({
    title: 'Add a dark theme',
    outcome: 'The app follows the system theme.',
    body: '## Scope\n\nOnly the theme.',
    acceptance: [
      {
        id: brandSchemas.criterionId.parse('a1'),
        text: 'The theme follows the system',
        evidence: [],
      },
    ],
  });

  const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input: { pr: null } });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/build-v1.md'),
  );

  expect(renderPromptTemplate(template, values)).toStartWith(
    [
      'Build this item to its design and acceptance list, and open a pull request.',
      '# Add a dark theme',
      'The app follows the system theme.',
      '## Scope',
      'Only the theme.',
      '## Acceptance',
      '- a1: The theme follows the system',
      "The attempt's input, as JSON, names the pull request when one exists:",
      '{\n  "pr": null\n}',
      'Add no attribution to a commit message, a pull request title or a pull request body: no\n`Co-Authored-By` trailer, and no line that names the tool or the model that wrote the change.',
      'Run the checks',
    ].join('\n\n'),
  );
});

test('it renders the example review prompt with the command of the review input', () => {
  const item = buildMockV1ItemView({
    title: 'Add a dark theme',
    outcome: 'The app follows the system theme.',
    acceptance: [],
  });

  const input = {
    pullRequest: { repo: 'example/widget', number: 7 },
    round: 1,
    cause: 'first',
    command: "bun -e 'review'",
  };

  const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/review-run.md'),
  );

  expect(renderPromptTemplate(template, values)).toContain(
    [
      "The attempt's input, as JSON, holds the review round and the command to run:",
      JSON.stringify(input, null, 2),
      "In the folder the session starts in, run the input's `command` exactly as it is given.",
    ].join('\n\n'),
  );
});

test('it renders a body that holds Liquid markup as written', () => {
  const item = buildMockV1ItemView({
    title: 'Fix the {{ title }} tag',
    outcome: 'The tag renders.',
    body: 'The page shows {% if design %}raw{% endif %} and {{ notes }}.',
    acceptance: [],
  });

  const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input: { pr: null } });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/build-v1.md'),
  );

  expect(renderPromptTemplate(template, values)).toContain(
    '# Fix the {{ title }} tag\n\nThe tag renders.\n\nThe page shows {% if design %}raw{% endif %} and {{ notes }}.\n\nThe attempt',
  );
});

test('it gives the failed previous attempt as the previous placeholder, and leaves it out of the ticket', () => {
  const ctx = setupTest();
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    previous: ctx.previous,
    input: {},
  });

  expect([values.previous, values.ticket]).toStrictEqual([
    'Attempt 1 failed: stalled, after 2 minutes.\n\nPull request: none\n\nTranscript: not saved yet. Read it with `boxxy attempt transcript 0192f0c4`.',
    '# T\n\nO',
  ]);
});

test('it renders the previous attempt in the example build prompt, under its heading', () => {
  const ctx = setupTest();
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });

  const values = buildPromptValues({
    item,
    attempt: 'att-1',
    notes: [],
    previous: ctx.previous,
    input: {},
  });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/build-v1.md'),
  );

  expect(renderPromptTemplate(template, values)).toContain(
    [
      '## What the previous attempt left',
      'A previous attempt left work. When the lines below name a pull request, check out its branch, read\nits commits, and continue from there. Never force-push over its commits unless you say why in the\nclose-out.',
      'Attempt 1 failed: stalled, after 2 minutes.',
    ].join('\n\n'),
  );
});

test('it renders the example build prompt with no previous section when no attempt failed', () => {
  const item = buildMockV1ItemView({ title: 'T', outcome: 'O', body: '', acceptance: [] });
  const values = buildPromptValues({ item, attempt: 'att-1', notes: [], input: {} });

  const template = new TextDecoder().decode(
    buildExampleLoadInput().checkout.files.get('prompts/build-v1.md'),
  );

  expect(renderPromptTemplate(template, values)).not.toContain('A previous attempt left work');
});
