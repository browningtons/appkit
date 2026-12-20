// The shared MCP contract: the shape every app's MCP server agrees on, so an
// assistant (or Mission Control) that learned one app's server already knows
// the next one. Zero dependencies and no I/O: apps on the official SDK
// (snowball-penguin), on a hand-rolled JSON-RPC handler (golden-data-app,
// mission-control), or on this kit's own handler (./handler.ts) all import it.
//
// Modeled on the Golden Data MCP (goldendata.app/api/mcp): every tool states
// its four annotation hints, every answer carries a stamp saying whose data it
// is and how fresh it is, and the server ships starter prompts.

/** The four hints every tool states explicitly; clients auto-approve on them. */
export interface ToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

/** A read of the app's own data. Clients may run it without asking. */
export const READ_ONLY: ToolAnnotations = Object.freeze({
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

/**
 * A write. destructiveHint makes clients ask the person first; the tool also
 * takes a `confirm` boolean and previews with `confirm: false`, because not
 * every client honours the hint.
 */
export const CONFIRMED_WRITE: ToolAnnotations = Object.freeze({
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
});

/** JSON Schema for a tool's arguments (the subset MCP clients read). */
export interface JsonSchemaObject {
  type: 'object';
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
}

/** One tool as `tools/list` shows it. */
export interface ToolSpec {
  /** snake_case verb_noun, e.g. get_money_snapshot. */
  name: string;
  /** Sentence-case label clients show, e.g. "Get money snapshot". */
  title: string;
  /** Written as an instruction: what it returns and when to use it. */
  description: string;
  annotations: ToolAnnotations;
  inputSchema?: JsonSchemaObject;
}

/** A starter prompt, as `prompts/list` shows it. */
export interface PromptSpec {
  name: string;
  description: string;
  arguments?: { name: string; description: string; required?: boolean }[];
}

/**
 * Stamped on every answer: whose data, as of when, and whether it is stale.
 * Golden Data stamps a trust verdict the same way; here freshness is the
 * verdict, because personal data is only as good as its last sync.
 */
export interface AnswerStamp {
  /** The app slug that answered, e.g. "snowball-penguin". */
  app: string;
  /** ISO timestamp the underlying data was last written, or null if unknown. */
  asOf: string | null;
  /** Whole hours between asOf and now, or null if asOf is unknown. */
  ageHours: number | null;
  /** asOf is older than the app's staleAfterHours, or unknown. */
  stale: boolean;
  /** One line for the assistant to repeat when it quotes figures. */
  note: string;
}

export const DEFAULT_NOTE = 'Figures come from the numbers the person entered or synced; they are estimates, not financial advice.';

export interface StampOptions {
  app: string;
  asOf: string | Date | null | undefined;
  now: Date;
  /** Older than this many hours reads as stale. Default 24 * 7. */
  staleAfterHours?: number;
  note?: string;
}

export function stampFor(options: StampOptions): AnswerStamp {
  const { app, now } = options;
  const limit = options.staleAfterHours ?? 24 * 7;
  const raw = options.asOf instanceof Date ? options.asOf.getTime() : options.asOf ? Date.parse(options.asOf) : NaN;
  const known = Number.isFinite(raw);
  const ageHours = known ? Math.max(0, Math.floor((now.getTime() - raw) / 3_600_000)) : null;
  return {
    app,
    asOf: known ? new Date(raw).toISOString() : null,
    ageHours,
    stale: ageHours === null || ageHours > limit,
    note: options.note ?? DEFAULT_NOTE,
  };
}

/** `data` with the stamp beside it, under one fixed key every app uses. */
export function stamped<T extends object>(data: T, stamp: AnswerStamp): T & { stamp: AnswerStamp } {
  return { ...data, stamp };
}
