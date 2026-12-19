import {
  Client,
  ClientCredentialsProvider,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client';
import type { CallToolResult, Tool } from '@modelcontextprotocol/client';
import { agentSecret, readerSecret } from './constants.ts';

// The local door's service client a command signs in as: `agent` holds the read and write scopes,
// and `reader` the read scope only.
export type MCPClientName = 'agent' | 'reader';

export interface MCPSignIn {
  readonly mcpURL: string;
  readonly client: MCPClientName;
  readonly signal: AbortSignal;
}

export interface MCPSession {
  readonly connected: Client;

  // the caller that each fact of the session's calls names
  readonly caller: string;
  readonly signal: AbortSignal;
}

// Signs in afresh at the MCP URL as the service client given, with the MCP SDK's own client and
// OAuth flow, runs `use` on the session, and closes the client, also when `use` throws.
export async function runMCP<T>(
  signIn: MCPSignIn,
  use: (session: MCPSession) => Promise<T>,
): Promise<T> {
  const issuer = new URL(signIn.mcpURL).origin;

  const caller = `service:verify-${signIn.client}`;

  const authProvider =
    signIn.client === 'agent'
      ? new ClientCredentialsProvider({
          clientId: caller,
          clientSecret: agentSecret,
          expectedIssuer: issuer,
        })
      : createReadOnlyProvider(caller, issuer);

  const transport = new StreamableHTTPClientTransport(new URL(signIn.mcpURL), { authProvider });
  const connected = new Client({ name: 'boxxy-verify', version: '0.0.0' });

  try {
    await connected.connect(transport, { signal: signIn.signal });

    return await use({ connected, caller, signal: signIn.signal });
  } finally {
    await connected.close();
  }
}

// The stock provider asks for every scope the door advertises, and the door refuses that request
// from a read-only client, so the reader's token request asks for `read` alone.
function createReadOnlyProvider(caller: string, issuer: string): ClientCredentialsProvider {
  const provider = new ClientCredentialsProvider({
    clientId: caller,
    clientSecret: readerSecret,
    expectedIssuer: issuer,
  });

  const prepare = provider.prepareTokenRequest.bind(provider);

  provider.prepareTokenRequest = () => prepare('read');

  return provider;
}

export interface MCPTools {
  readonly client: string;
  readonly tools: Tool[];
}

// each tool as `tools/list` served it
export async function readMCPTools(session: MCPSession): Promise<MCPTools> {
  const listed = await session.connected.listTools(undefined, { signal: session.signal });

  return { client: session.caller, tools: listed.tools };
}

export interface MCPCall {
  readonly client: string;
  readonly tool: string;
  readonly result: CallToolResult;
}

// Lists the tools, and calls the tool given with its listed definition, so the SDK checks the
// result against the tool's output schema. A tool's error result is the answer. A tool that isn't
// listed throws, as does a result the SDK refuses.
export async function runMCPTool(
  session: MCPSession,
  tool: string,
  args: Readonly<Record<string, unknown>>,
): Promise<MCPCall> {
  const served = await readMCPTools(session);

  const tools = served.tools;
  const definition = tools.find((listed) => listed.name === tool);

  if (definition === undefined) {
    const names = tools.map((listed) => listed.name);

    throw new Error(`the server lists no tool ${tool}; it lists ${names.join(', ')}`);
  }

  const result = await session.connected.callTool(
    { name: tool, arguments: { ...args } },
    { toolDefinition: definition, signal: session.signal },
  );

  return { client: session.caller, tool, result };
}
