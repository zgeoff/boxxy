<div align="center">
  <h1>@boxxy/prompt-template</h1>

  <p>
    <a href="https://www.npmjs.com/package/@boxxy/prompt-template"><img src="https://img.shields.io/npm/v/@boxxy/prompt-template" alt="npm version"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
  </p>

  <p>
    <a href="../../docs/architecture/overview.md">Documentation</a>
  </p>
</div>

**prompt-template** checks and renders the Liquid launch prompt of a boxxy recipe.

A recipe's prompt is a [Liquid](https://liquidjs.com/) template. The rules loader checks each
template when it loads the rules, and dispatch renders it when it claims an attempt.

## Install

Install the package from [npm](https://www.npmjs.com/package/@boxxy/prompt-template) with Bun:

```bash
bun add @boxxy/prompt-template
```

The package runs on [Bun](https://bun.sh) 1.3 or newer.

## Usage

```ts
import { findPromptTemplateFault, renderPromptTemplate } from '@boxxy/prompt-template';

findPromptTemplateFault('{{title}}: {{ outcome }}'); // null, or the fault
renderPromptTemplate('{{title}}: {{ outcome }}', values); // 'Add a retry: Uploads resend.'
```

## Features

- `promptPlaceholders`, the names a template may use.
- `findPromptTemplateFault`, which returns why a template cannot render, or `null` when it can.
- `renderPromptTemplate`, which renders a template with a value for each placeholder.

## Documentation

For each placeholder and its value, see
[The launch prompt](../../docs/architecture/work/pipeline.md#the-launch-prompt).
