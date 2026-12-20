// @browningtons/appkit/mcp — the shared MCP shape for every app.
// See docs/mcp-kit.md.

export {
  READ_ONLY,
  CONFIRMED_WRITE,
  DEFAULT_NOTE,
  stampFor,
  stamped,
  type ToolAnnotations,
  type ToolSpec,
  type PromptSpec,
  type JsonSchemaObject,
  type AnswerStamp,
  type StampOptions,
} from './contract';
export {
  HOLDING_KINDS,
  sideFor,
  holding,
  buildMoneySnapshot,
  mergeMoneySnapshots,
  type HoldingKind,
  type Holding,
  type MoneySnapshot,
  type MoneyTotals,
  type UpcomingPayment,
} from './money';
export { checkToolSurface, FINANCE_TOOLS, type ConformanceOptions } from './conformance';
export {
  createMcpHandler,
  dispatch,
  PROTOCOL_VERSIONS,
  type Tool,
  type ToolResult,
  type Prompt,
  type McpServerOptions,
} from './handler';
export {
  supabaseIssuer,
  protectedResourceMetadata,
  resourceMetadataUrl,
  unauthorizedResponse,
  bearerToken,
  safeNextPath,
  type ProtectedResourceOptions,
} from './oauth';
