// The checks every app runs over its own tool list in a unit test, so the
// servers stay the same shape as they grow. Each problem is one sentence an
// agent can act on. Pure.

import type { JsonSchemaObject, ToolSpec } from './contract';

export interface ConformanceOptions {
  /** A finance app must expose the shared money tools. */
  finance?: boolean;
}

/** Every finance app answers these, with the shapes in ./money.ts. */
export const FINANCE_TOOLS = ['get_money_snapshot'] as const;

const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/;
const HINTS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'] as const;

function hasConfirm(schema: JsonSchemaObject | undefined): boolean {
  const confirm = schema?.properties?.confirm as { type?: unknown } | undefined;
  return confirm?.type === 'boolean' && (schema?.required ?? []).includes('confirm');
}

/** Problems with a tool list; empty means it conforms. */
export function checkToolSurface(tools: ToolSpec[], options: ConformanceOptions = {}): string[] {
  const problems: string[] = [];
  const names = new Set<string>();
  for (const tool of tools) {
    const at = `Tool "${tool.name}"`;
    if (names.has(tool.name)) problems.push(`${at} is listed twice.`);
    names.add(tool.name);
    if (!SNAKE.test(tool.name)) problems.push(`${at} should be snake_case verb_noun, like get_money_snapshot.`);
    if (!tool.title?.trim()) problems.push(`${at} has no title.`);
    if ((tool.description ?? '').trim().length < 40) problems.push(`${at} needs a description that says what it returns and when to use it.`);
    for (const hint of HINTS) {
      if (typeof tool.annotations?.[hint] !== 'boolean') problems.push(`${at} does not state ${hint}.`);
    }
    if (tool.annotations?.readOnlyHint === false) {
      if (tool.annotations.destructiveHint !== true) problems.push(`${at} writes, so it must set destructiveHint: true.`);
      if (!hasConfirm(tool.inputSchema)) problems.push(`${at} writes, so it must take a required boolean "confirm" and preview when it is false.`);
    }
  }
  if (options.finance) {
    for (const required of FINANCE_TOOLS) {
      if (!names.has(required)) problems.push(`A finance app must expose ${required}.`);
    }
  }
  return problems;
}
