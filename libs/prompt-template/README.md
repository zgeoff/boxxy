<div align="center">
  <h1>@boxxy/prompt-template</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/prompt-template"><img src="https://img.shields.io/npm/v/@boxxy/prompt-template" alt="npm version"></a>
    <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/README.md">Documentation</a>
  </p>
</div>

**@boxxy/prompt-template** checks and renders the Liquid launch prompt of a boxxy recipe.

## Install

Use Bun 1.3 or newer.

```bash
bun add @boxxy/prompt-template
```

## Usage

```ts
import {
  findPromptTemplateFault,
  promptPlaceholders,
  renderPromptTemplate,
} from '@boxxy/prompt-template';

const placeholders = Object.fromEntries(promptPlaceholders.map((name) => [name, ''])) as Record<
  (typeof promptPlaceholders)[number],
  string
>;
const values = { ...placeholders, title: 'Add a retry', outcome: 'Uploads resend.' };

findPromptTemplateFault('{{title}}: {{ outcome }}'); // null, or the fault
renderPromptTemplate('{{title}}: {{ outcome }}', values); // 'Add a retry: Uploads resend.'
```

## Features

- **Validation**. Check templates against `promptPlaceholders`.
- **Rendering**. Render a valid template with a value for each placeholder.

## Documentation

Read the [boxxy documentation](../../docs/README.md).
