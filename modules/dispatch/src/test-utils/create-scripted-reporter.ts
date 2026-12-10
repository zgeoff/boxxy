import { defineReporter } from '@boxxy/kit';
import { hostReporter } from '@boxxy/kit/server';
import type { Delivery, DeliveryAnswer, ReporterPort } from '@boxxy/kit/server';
import { z } from 'zod';

export interface ScriptedReporter extends ReporterPort {
  // each delivery with the settings it came with, in order
  readonly deliveries: readonly { readonly delivery: Delivery; readonly settings: unknown }[];
}

// The reporter `chat-message`, whose settings name a channel. It answers each delivery with the
// script's next answer, then `delivered` once the script runs out, and records each delivery.
export function createScriptedReporter(answers: readonly DeliveryAnswer[]): ScriptedReporter {
  const queue = [...answers];
  const deliveries: { delivery: Delivery; settings: unknown }[] = [];

  const chatMessage = defineReporter({
    name: 'chat-message',
    settings: z.object({ channel: z.string() }),
  });

  const port = hostReporter(chatMessage, (delivery, context) => {
    deliveries.push({ delivery, settings: context.settings });

    return Promise.resolve(queue.shift() ?? { kind: 'delivered' });
  });

  return { ...port, deliveries };
}
