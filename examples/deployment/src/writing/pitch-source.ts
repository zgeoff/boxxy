import { defineSource } from '@boxxy/kit';
import { pitchReceived } from './writing-plugin.ts';

// Files an essay for a pitch, unless an essay that an earlier pitch on the same topic filed is
// still open.
export const pitchSource = defineSource({
  name: 'pitch-to-essay',
  on: pitchReceived,
  file: (fired) => {
    const payload = fired.payload;
    const topic = `pitch/${payload.topic}/`;

    if (fired.live.some((key) => key.startsWith(topic))) {
      return [];
    }

    return [
      {
        key: `${topic}${payload.pitchID}`,
        type: 'essay',
        title: `Essay on ${payload.topic}`,
        fields: { topic: payload.topic, words: payload.words },
      },
    ];
  },
});
