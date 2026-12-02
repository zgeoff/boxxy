import { expect, test } from 'bun:test';
import { renderPromptTemplate } from './render-prompt-template.ts';

test('it writes each value in place of its name, with or without spaces in the braces', () => {
  expect(
    renderPromptTemplate('{{title}}: {{ outcome }}', {
      ticket: '',
      title: 'Add a retry',
      outcome: 'A failed upload sends again.',
      body: '',
      acceptance: '',
      design: '',
      conclusion: '',
      findings: '',
      stopped: '',
      previous: '',
      notes: '',
      security: '',
      repo: 'acme/app',
      item_ref: 'i-1',
      attempt_id: 'att-1',
      kind: '',
      design_mode: 'agent',
      input: '{}',
    }),
  ).toBe('Add a retry: A failed upload sends again.');
});

test.each([
  ['an empty section', '', 'Start\nEnd'],
  ['a section with content', 'One button.', 'Start\n## Design\n\nOne button.\nEnd'],
])('it renders an if block for %s', (_, design, expected) => {
  expect(
    renderPromptTemplate('Start\n{% if design %}## Design\n\n{{ design }}\n{% endif %}End', {
      ticket: '',
      title: 'T',
      outcome: 'O',
      body: '',
      acceptance: '',
      design,
      conclusion: '',
      findings: '',
      stopped: '',
      previous: '',
      notes: '',
      security: '',
      repo: 'acme/app',
      item_ref: 'i-1',
      attempt_id: 'att-1',
      kind: '',
      design_mode: 'agent',
      input: '{}',
    }),
  ).toBe(expected);
});

test('it writes a value that holds Liquid markup as text, never running it', () => {
  expect(
    renderPromptTemplate('{{ body }}', {
      ticket: '',
      title: 'T',
      outcome: 'O',
      body: 'Keep {{ title }} and {% if design %}this{% endif %} and {%- raw -%}.',
      acceptance: '',
      design: 'yes',
      conclusion: '',
      findings: '',
      stopped: '',
      previous: '',
      notes: '',
      security: '',
      repo: 'acme/app',
      item_ref: 'i-1',
      attempt_id: 'att-1',
      kind: '',
      design_mode: 'agent',
      input: '{}',
    }),
  ).toBe('Keep {{ title }} and {% if design %}this{% endif %} and {%- raw -%}.');
});

test('it writes a value with HTML characters unescaped', () => {
  expect(
    renderPromptTemplate('{{ body }}', {
      ticket: '',
      title: 'T',
      outcome: 'O',
      body: 'Use `a < b && c > "d"`.',
      acceptance: '',
      design: '',
      conclusion: '',
      findings: '',
      stopped: '',
      previous: '',
      notes: '',
      security: '',
      repo: 'acme/app',
      item_ref: 'i-1',
      attempt_id: 'att-1',
      kind: '',
      design_mode: 'agent',
      input: '{}',
    }),
  ).toBe('Use `a < b && c > "d"`.');
});
