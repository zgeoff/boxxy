import type { Feed } from '@boxxy/kit/server';

export interface PitchFeedOptions {
  // a JSON-lines file; each complete line is one pitch's payload
  readonly path: string;

  // the time between two reads of the file
  readonly pollMs: number;
  readonly log: (line: string) => void;
}

// Reads a file that a writer's tools append pitches to, and delivers each new line in order. The
// feed keeps its place in memory only: after a restart it sends each line again, and the sources
// file nothing for a pitch they have seen.
export function createPitchFeed(options: PitchFeedOptions): Feed {
  return {
    start: (deliver) => {
      let passed = 0;
      let isStopped = false;
      let reading: Promise<void> = Promise.resolve();

      const readOnce = async (): Promise<void> => {
        const lines = await readCompleteLines(options.path);

        for (const line of lines.slice(passed)) {
          if (isStopped) {
            return;
          }

          const answer = await deliver(parsePitch(line));

          if (answer.kind === 'retry') {
            options.log(`pitch feed: a pitch will be sent again: ${answer.reason}`);

            return;
          }

          if (answer.kind === 'refused') {
            options.log(`pitch feed: a pitch was refused: ${answer.reason}`);
          }

          passed += 1;
        }
      };

      // each read waits for the one before, so no line is delivered twice at once
      const readInTurn = async (previous: Promise<void>): Promise<void> => {
        await previous;

        try {
          await readOnce();
        } catch (error) {
          options.log(`pitch feed: ${Error.isError(error) ? error.message : String(error)}`);
        }
      };

      const timer = setInterval(() => {
        reading = readInTurn(reading);
      }, options.pollMs);

      return {
        stop: async () => {
          isStopped = true;

          clearInterval(timer);

          await reading;
        },
      };
    },
  };
}

// the lines of the file that end in a newline, none for a file not written yet
async function readCompleteLines(path: string): Promise<readonly string[]> {
  const file = Bun.file(path);

  if (!(await file.exists())) {
    return [];
  }

  const text = await file.text();

  return text
    .slice(0, text.lastIndexOf('\n') + 1)
    .split('\n')
    .filter((line) => line !== '');
}

// A line that isn't JSON goes on as text, which the source's schema refuses.
function parsePitch(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return line;
  }
}
