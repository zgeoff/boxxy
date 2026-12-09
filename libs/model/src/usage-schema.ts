import { z } from 'zod';

export const modelUsageSchema = z
  .object({
    provider: z.string().describe('The model provider, as OpenTelemetry `gen_ai.provider.name`.'),
    model: z
      .string()
      .describe('The model that answered, as OpenTelemetry `gen_ai.response.model`.'),
    inputTokens: z
      .number()
      .describe(
        'Input tokens, as OpenTelemetry `gen_ai.usage.input_tokens`. The count includes the cache read and cache write counts.',
      ),
    outputTokens: z
      .number()
      .describe('Output tokens, as OpenTelemetry `gen_ai.usage.output_tokens`.'),
    cacheReadInputTokens: z
      .number()
      .describe(
        'Input tokens read from the cache, as OpenTelemetry `gen_ai.usage.cache_read.input_tokens`.',
      ),
    cacheWriteInputTokens: z
      .number()
      .describe(
        'Input tokens written to the cache, as OpenTelemetry `gen_ai.usage.cache_write.input_tokens`.',
      ),
  })
  .readonly()
  .describe(
    "One model's token use in one attempt. The token names follow OpenTelemetry's model usage conventions.",
  );

export type ModelUsage = z.output<typeof modelUsageSchema>;

const costSchema = z
  .object({
    usd: z.number().describe('The price in US dollars.'),
    basis: z
      .enum(['charged', 'list-price'])
      .describe(
        '`charged` when the host reports what the provider billed; `list-price` when the host prices the tokens from a catalog, such as for a subscription.',
      ),
  })
  .readonly();

const reportedUsageSchema = z
  .object({
    kind: z.literal('reported').describe("The worker read this attempt's usage."),
    models: z
      .array(modelUsageSchema)
      .readonly()
      .describe(
        'One entry per model the attempt called, for this attempt alone; empty when it called none.',
      ),
    cost: costSchema
      .nullable()
      .describe(
        "What the agent's host priced these tokens at, with what the price means; null when the host gives no price.",
      ),
  })
  .readonly()
  .describe("The worker read this attempt's usage.");

const unavailableUsageSchema = z
  .object({
    kind: z.literal('unavailable').describe("The worker could not read this attempt's usage."),
  })
  .readonly()
  .describe(
    "The worker could not read this attempt's usage, or could not tell it from an earlier attempt's.",
  );

export const usageSchema = z
  .discriminatedUnion('kind', [reportedUsageSchema, unavailableUsageSchema])
  .describe('What one attempt spent on model calls.');

export type Usage = z.output<typeof usageSchema>;
