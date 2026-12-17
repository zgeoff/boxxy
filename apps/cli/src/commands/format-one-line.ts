// Text from a flow, such as a thrown message, can hold a newline or a carriage return that would
// break a human line apart or write over it, so each control character prints as its `\u` escape.
export function formatOneLine(text: string): string {
  let line = '';

  for (let index = 0; index < text.length; index += 1) {
    // a code unit of a surrogate pair is never a control character, so it is kept as it is
    const code = text.codePointAt(index) ?? 0;

    line +=
      code < 0x20 || code === 0x7f
        ? `\\u${code.toString(16).padStart(4, '0')}`
        : text.charAt(index);
  }

  return line;
}
