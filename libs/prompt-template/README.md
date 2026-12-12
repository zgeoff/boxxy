<div align="center">
  <h1>@boxxy/prompt-template</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/prompt-template"><img src="https://img.shields.io/npm/v/@boxxy/prompt-template" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/design/boxxy/README.md">Documentation</a>
  </p>
</div>

**prompt-template** checks and renders the Liquid launch prompt of a boxxy recipe.

A recipe's prompt is a [Liquid](https://liquidjs.com/) template. The agent worker renders it with
the attempt's inputs from dispatch.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/prompt-template) with Bun.

```bash
bun add @boxxy/prompt-template
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { findPromptTemplateFault, renderPromptTemplate } from '@boxxy/prompt-template';

const values = {
  ticket: '',
  title: 'Add a retry',
  outcome: 'Uploads resend.',
  body: '',
  acceptance: '',
  design: '',
  conclusion: '',
  findings: '',
  stopped: '',
  previous: '',
  notes: '',
  security: '',
  repo: '',
  item_ref: '',
  attempt_id: '',
  input: '',
  kind: '',
  design_mode: '',
};

findPromptTemplateFault('{{title}}: {{ outcome }}'); // null, or the fault
renderPromptTemplate('{{title}}: {{ outcome }}', values); // 'Add a retry: Uploads resend.'
```

## Features

- Find the allowed placeholder names in `promptPlaceholders`.
- Call `findPromptTemplateFault` to check a template. The function returns the reason the template
  cannot render, or `null` if it can.
- Call `renderPromptTemplate` to render a template with a value for each placeholder.
