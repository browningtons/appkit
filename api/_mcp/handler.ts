// A small, dependency-free Streamable HTTP MCP handler for apps that do not
// have a server yet (finance-app next). JSON responses only, stateless, one
// request at a time; the same wire behaviour as goldendata.app/api/mcp.
//
// Auth is the app's: `authorize` turns the request into the app's own context
// (a Supabase client on the person's JWT, say) or returns the 401 Response.
// Apps already on @modelcontextprotocol/sdk keep it and use only the contract.

import { stampFor, type AnswerStamp, type PromptSpec, type ToolSpec } from './contract';

export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;

export interface ToolResult {
  /** Becomes the tool's JSON text. A stamp is added unless the data has one. */
  data: object;
  /** ISO time the data was last written, for the stamp. */
  asOf?: string | Date | null;
  isError?: boolean;
}

export interface Tool<Ctx> {
  spec: ToolSpec;
  run: (args: Record<string, unknown>, ctx: Ctx) => Promise<ToolResult | string>;
}

export interface Prompt {
  spec: PromptSpec;
  /** The user message text, from the prompt's arguments. */
  text: (args: Record<string, string>) => string;
}

export interface McpServerOptions<Ctx> {
  app: string;
  version: string;
  instructions: string;
  tools: Tool<Ctx>[];
  prompts?: Prompt[];
  staleAfterHours?: number;
  authorize: (request: Request) => Promise<Ctx | Response>;
  now?: () => Date;
}

interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const rpcError = (id: RpcRequest['id'], code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
const rpcResult = (id: RpcRequest['id'], result: unknown) => ({ jsonrpc: '2.0', id: id ?? null, result });

function negotiate(requested: unknown): string {
  return typeof requested === 'string' && (PROTOCOL_VERSIONS as readonly string[]).includes(requested)
    ? requested
    : PROTOCOL_VERSIONS[0];
}

/** Calls one JSON-RPC message; null for a notification (no answer). */
export async function dispatch<Ctx>(options: McpServerOptions<Ctx>, msg: RpcRequest, ctx: Ctx): Promise<object | null> {
  const id = msg.id;
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(id, -32600, 'Invalid request');
  if (id === undefined) return null;
  const now = (options.now ?? (() => new Date()))();
  switch (msg.method) {
    case 'initialize':
      return rpcResult(id, {
        protocolVersion: negotiate(msg.params?.protocolVersion),
        capabilities: { tools: {}, ...(options.prompts?.length ? { prompts: {} } : {}) },
        serverInfo: { name: options.app, version: options.version },
        instructions: options.instructions,
      });
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, {
        tools: options.tools.map(({ spec }) => ({ ...spec, inputSchema: spec.inputSchema ?? { type: 'object', properties: {}, additionalProperties: false } })),
      });
    case 'tools/call': {
      const name = msg.params?.name;
      const tool = options.tools.find((t) => t.spec.name === name);
      if (!tool) return rpcError(id, -32602, `Unknown tool "${String(name)}"`);
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const out = await tool.run(args, ctx);
        if (typeof out === 'string') return rpcResult(id, { content: [{ type: 'text', text: out }] });
        const stamp: AnswerStamp = stampFor({ app: options.app, asOf: out.asOf, now, staleAfterHours: options.staleAfterHours });
        const body = 'stamp' in out.data ? out.data : { ...out.data, stamp };
        return rpcResult(id, { content: [{ type: 'text', text: JSON.stringify(body) }], ...(out.isError ? { isError: true } : {}) });
      } catch {
        return rpcResult(id, { content: [{ type: 'text', text: 'That could not be answered just now. Try again in a moment.' }], isError: true });
      }
    }
    case 'prompts/list':
      return rpcResult(id, { prompts: (options.prompts ?? []).map((p) => p.spec) });
    case 'prompts/get': {
      const prompt = options.prompts?.find((p) => p.spec.name === msg.params?.name);
      if (!prompt) return rpcError(id, -32602, `Unknown prompt "${String(msg.params?.name)}"`);
      const args = (msg.params?.arguments ?? {}) as Record<string, string>;
      return rpcResult(id, {
        description: prompt.spec.description,
        messages: [{ role: 'user', content: { type: 'text', text: prompt.text(args) } }],
      });
    }
    default:
      return rpcError(id, -32601, `Method not found: ${msg.method}`);
  }
}

/** The route: `export const POST = createMcpHandler({...})` style, Web Request in, Response out. */
export function createMcpHandler<Ctx>(options: McpServerOptions<Ctx>): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const ctx = await options.authorize(request);
    if (ctx instanceof Response) return ctx;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json(rpcError(null, -32700, 'Parse error'), 400);
    }
    if (Array.isArray(body)) {
      const answers = (await Promise.all(body.map((m) => dispatch(options, m as RpcRequest, ctx)))).filter(Boolean);
      return answers.length ? json(answers) : new Response(null, { status: 202 });
    }
    const answer = await dispatch(options, body as RpcRequest, ctx);
    return answer ? json(answer) : new Response(null, { status: 202 });
  };
}
