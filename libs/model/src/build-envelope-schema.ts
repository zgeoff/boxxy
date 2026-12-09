import { z } from 'zod';

export function buildEnvelopeSchema<Type extends string>(type: Type) {
  return z.object({
    sequence: z
      .number()
      .describe(
        "The fact's place in the stream, from the outbox. It rises by one per fact, with no gap, and it is the only order a consumer may rely on.",
      ),
    type: z.literal(type).describe('The fact type, which names the shape of the rest of the fact.'),
    item: z
      .string()
      .nullable()
      .describe("The item's key, or null for a fact about no item, such as `version.loaded`."),
    at: z
      .string()
      .describe(
        'When the server wrote the fact. Use it for display and for durations, never for order.',
      ),
    version: z.string().describe('The hash of the deployment version the fact was decided under.'),
    try: z
      .boolean()
      .describe('True for a fact about a try item, or about a run or an attempt of one.'),
  });
}

export type Envelope<Type extends string> = Readonly<
  z.output<ReturnType<typeof buildEnvelopeSchema<Type>>>
>;
