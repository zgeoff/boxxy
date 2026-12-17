// Text from a flow, such as a thrown message, can hold a newline or a carriage return that would
// break a human line apart or write over it, so each control character prints as its `\u` escape.
export function formatOneLine(text: string): string {
  return [...text]
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;

      return code < 0x20 || code === 0x7f ? `\\u${code.toString(16).padStart(4, '0')}` : character;
    })
    .join('');
}
