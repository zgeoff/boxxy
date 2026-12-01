import type { TranscriptRow } from '@boxxy/model';

// The rows as an async stream that ends, or fails with the error after the last row when given one.
export function buildMockRowStream(
  rows: readonly TranscriptRow[],
  error?: Error,
): AsyncIterable<TranscriptRow> {
  let index = 0;

  return new ReadableStream<TranscriptRow>({
    pull: (controller) => {
      const row = rows[index];

      if (row !== undefined) {
        controller.enqueue(row);

        index += 1;
      } else if (error === undefined) {
        controller.close();
      } else {
        controller.error(error);
      }
    },
  });
}
