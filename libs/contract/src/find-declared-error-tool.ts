import { declaredErrors } from './declared-errors.ts';

const errors: Readonly<Record<string, { readonly tool: string | null }>> = declaredErrors;

// The tool a refusal names as its next step for an MCP caller: null when no tool helps, and
// undefined for a code that no procedure declares.
export function findDeclaredErrorTool(code: string): string | null | undefined {
  return Object.hasOwn(errors, code) ? errors[code]?.tool : undefined;
}
