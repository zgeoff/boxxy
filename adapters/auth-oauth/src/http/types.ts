import type { GrantScope } from '../utils/types.ts';

// Who holds a token the door issued: the owner's passkey sign-in, which holds each grant the owner
// approved, or a service client of the service-token file.
export interface DoorAccess {
  readonly kind: 'passkey' | 'service';

  // the name the owner gave the client, or `service:` and the service client's name
  readonly clientName: string;
  readonly scopes: readonly GrantScope[];
}

// What the MCP transport reads of a verified token: the scopes it holds, and the resource metadata
// that a scope challenge points at.
export interface McpAuthInfo {
  readonly token: string;
  readonly clientId: string;
  readonly scopes: string[];
  readonly resourceMetadataUrl: string;
}

// Serves one MCP request for a token that verified.
export type McpServe = (request: Request, authInfo: McpAuthInfo) => Promise<Response>;
