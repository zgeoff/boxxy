// A call reads or writes boxxy's own store, and a put also runs the deployment's check in an
// evaluator the server starts, so no tool is open-world.
export interface ToolAnnotations {
  readonly readOnlyHint: boolean;
  readonly destructiveHint?: boolean;
  readonly idempotentHint?: boolean;
  readonly openWorldHint: false;
}
