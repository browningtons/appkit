import { describe, expect, it } from 'vitest';
import {
  CONFIRMED_WRITE,
  READ_ONLY,
  buildMoneySnapshot,
  checkToolSurface,
  createMcpHandler,
  holding,
  mergeMoneySnapshots,
  stampFor,
  type Tool,
  type ToolSpec,
} from './index';

const NOW = new Date('2026-12-20T12:00:00Z');

describe('stampFor', () => {
  it('says how old the data is and flags it stale past the limit', () => {
    expect(stampFor({ app: 'a', asOf: '2026-12-20T09:30:00Z', now: NOW })).toMatchObject({ app: 'a', ageHours: 2, stale: false });
    expect(stampFor({ app: 'a', asOf: '2026-12-01T00:00:00Z', now: NOW }).stale).toBe(true);
    expect(stampFor({ app: 'a', asOf: '2026-12-19T00:00:00Z', now: NOW, staleAfterHours: 12 }).stale).toBe(true);
  });

  it('reads unknown time as stale, never fresh', () => {
    expect(stampFor({ app: 'a', asOf: null, now: NOW })).toMatchObject({ asOf: null, ageHours: null, stale: true });
    expect(stampFor({ app: 'a', asOf: 'not a date', now: NOW }).stale).toBe(true);
  });
});

describe('money snapshot', () => {
  const debts = [
    holding({ id: 'visa', name: 'Visa', kind: 'credit_card', balance: 1200.004, asOf: '2026-12-19', apr: 24, minimumPayment: 40 }),
    holding({ id: 'car', name: 'Car', kind: 'loan', balance: 8000, asOf: '2026-12-19' }),
  ];
  const accounts = [
    holding({ id: 'chk', name: 'Checking', kind: 'cash', balance: 2500, asOf: '2026-12-20' }),
    holding({ id: 'roth', name: 'Roth IRA', kind: 'retirement', balance: 10000, asOf: '2026-12-18' }),
    holding({ id: 'btc', name: 'Bitcoin', kind: 'crypto', balance: 700, asOf: '2026-12-20' }),
  ];

  it('puts debts on the liability side and adds totals by kind', () => {
    const snap = buildMoneySnapshot('snowball-penguin', debts);
    expect(snap.holdings.every((h) => h.side === 'liability' && h.app === 'snowball-penguin')).toBe(true);
    expect(snap.totals).toEqual({ assets: 0, liabilities: 9200, net: -9200 });
    expect(snap.byKind).toEqual({ credit_card: 1200, loan: 8000 });
  });

  it('a negative balance typed for a debt still reads as owed', () => {
    expect(holding({ id: 'x', name: 'X', kind: 'credit_card', balance: -50, asOf: null }).balance).toBe(50);
  });

  it('merges apps into one net worth, last copy of a holding wins', () => {
    const later = buildMoneySnapshot('snowball-penguin', [{ ...debts[0], balance: 1000 }]);
    const merged = mergeMoneySnapshots([
      buildMoneySnapshot('snowball-penguin', debts),
      buildMoneySnapshot('finance-app', accounts),
      later,
    ]);
    expect(merged.apps).toEqual(['snowball-penguin', 'finance-app']);
    expect(merged.holdings).toHaveLength(5);
    expect(merged.totals).toEqual({ assets: 13200, liabilities: 9000, net: 4200 });
    expect(merged.byKind.retirement).toBe(10000);
  });
});

describe('checkToolSurface', () => {
  const good: ToolSpec = {
    name: 'get_money_snapshot',
    title: 'Get money snapshot',
    description: 'Return every balance this app holds as holdings with totals; use it before any money question.',
    annotations: READ_ONLY,
  };

  it('passes a conforming finance surface', () => {
    expect(checkToolSurface([good], { finance: true })).toEqual([]);
  });

  it('names each problem', () => {
    const problems = checkToolSurface([
      { ...good, name: 'Snapshot', title: '', description: 'short' },
      { ...good, name: 'log_payment', annotations: CONFIRMED_WRITE, inputSchema: { type: 'object', properties: {} } },
      { ...good, name: 'half_hinted', annotations: { readOnlyHint: true } as never },
    ], { finance: true });
    expect(problems).toEqual(expect.arrayContaining([
      expect.stringContaining('"Snapshot" should be snake_case'),
      expect.stringContaining('"Snapshot" has no title'),
      expect.stringContaining('"Snapshot" needs a description'),
      expect.stringContaining('"log_payment" writes, so it must take a required boolean "confirm"'),
      expect.stringContaining('"half_hinted" does not state destructiveHint'),
      'A finance app must expose get_money_snapshot.',
    ]));
  });

  it('accepts a write that previews behind confirm', () => {
    const write: ToolSpec = {
      ...good,
      name: 'log_payment',
      annotations: CONFIRMED_WRITE,
      inputSchema: { type: 'object', properties: { confirm: { type: 'boolean' } }, required: ['confirm'] },
    };
    expect(checkToolSurface([good, write], { finance: true })).toEqual([]);
  });
});

describe('createMcpHandler', () => {
  const tools: Tool<{ user: string }>[] = [
    {
      spec: { name: 'get_money_snapshot', title: 'Get money snapshot', description: 'Return balances for the signed-in person with totals.', annotations: READ_ONLY },
      run: async (_args, ctx) => ({ data: buildMoneySnapshot('demo', [holding({ id: ctx.user, name: 'Cash', kind: 'cash', balance: 10, asOf: null })]), asOf: '2026-12-20T11:00:00Z' }),
    },
    { spec: { ...READ_ONLY_SPEC('get_broken') }, run: async () => { throw new Error('boom'); } },
  ];
  const handler = createMcpHandler({
    app: 'demo',
    version: '1.0.0',
    instructions: 'Demo.',
    tools,
    prompts: [{ spec: { name: 'bonus', description: 'Decide a bonus' }, text: (a) => `I got ${a.amount ?? '$1'}.` }],
    authorize: async (req) => (req.headers.get('authorization') === 'Bearer ok' ? { user: 'u1' } : new Response(null, { status: 401 })),
    now: () => NOW,
  });
  const call = (body: unknown, auth = 'Bearer ok') =>
    handler(new Request('https://x/api/mcp', { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(body) }));

  it('refuses without auth and on GET', async () => {
    expect((await call({ jsonrpc: '2.0', id: 1, method: 'ping' }, 'nope')).status).toBe(401);
    expect((await handler(new Request('https://x/api/mcp'))).status).toBe(405);
  });

  it('initializes with a supported protocol and lists tools with a default schema', async () => {
    const init = await (await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })).json();
    expect(init.result).toMatchObject({ protocolVersion: '2025-03-26', serverInfo: { name: 'demo' }, capabilities: { tools: {}, prompts: {} } });
    const list = await (await call({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
    expect(list.result.tools[0].inputSchema).toEqual({ type: 'object', properties: {}, additionalProperties: false });
  });

  it('stamps every tool answer and hides thrown errors', async () => {
    const ok = await (await call({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_money_snapshot' } })).json();
    const body = JSON.parse(ok.result.content[0].text);
    expect(body.holdings[0].id).toBe('u1');
    expect(body.stamp).toMatchObject({ app: 'demo', ageHours: 1, stale: false });
    const bad = await (await call({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_broken' } })).json();
    expect(bad.result.isError).toBe(true);
    expect(bad.result.content[0].text).not.toContain('boom');
  });

  it('answers batches, skips notifications, and fills prompts', async () => {
    const res = await call([
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 5, method: 'prompts/get', params: { name: 'bonus', arguments: { amount: '$4,000' } } },
      { jsonrpc: '2.0', id: 6, method: 'nope' },
    ]);
    const out = await res.json();
    expect(out).toHaveLength(2);
    expect(out[0].result.messages[0].content.text).toBe('I got $4,000.');
    expect(out[1].error.code).toBe(-32601);
    expect((await call({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
  });
});

function READ_ONLY_SPEC(name: string): ToolSpec {
  return { name, title: name, description: 'A tool used only to prove errors are hidden from the client.', annotations: READ_ONLY };
}
