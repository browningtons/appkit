// The money snapshot: one shape every finance app's MCP returns from
// `get_money_snapshot`, so Mission Control can add Snowball Penguin's debts,
// finance-app's bank accounts, a Roth IRA and crypto balances into one picture
// without knowing which app holds what. Pure: no I/O.

import type { AnswerStamp } from './contract';

export const HOLDING_KINDS = [
  'cash', // checking, savings, money market
  'credit_card',
  'loan', // car, student, personal, mortgage
  'personal_debt', // owed to a person
  'retirement', // Roth IRA, 401(k), IRA
  'brokerage',
  'crypto',
  'property',
  'other',
] as const;

export type HoldingKind = (typeof HOLDING_KINDS)[number];

/** Debts are liabilities; everything else is an asset unless said otherwise. */
const LIABILITY_KINDS: ReadonlySet<HoldingKind> = new Set(['credit_card', 'loan', 'personal_debt']);

export interface Holding {
  /** Stable within its app. Mission Control keys a merged list by app + id. */
  id: string;
  name: string;
  kind: HoldingKind;
  side: 'asset' | 'liability';
  /** Positive currency units. A liability's balance is what is owed. */
  balance: number;
  /** ISO date or timestamp this balance was true. */
  asOf: string | null;
  institution?: string;
  /** Liabilities: the APR charging now, in percent. */
  apr?: number;
  /** Liabilities: the monthly minimum. */
  minimumPayment?: number;
  /** Liabilities: YYYY-MM the app's plan clears it, or null if never. */
  payoffMonth?: string | null;
}

export interface MoneyTotals {
  assets: number;
  liabilities: number;
  /** assets − liabilities. */
  net: number;
}

export interface MoneySnapshot {
  /** Which apps contributed, in order. One entry for a single app. */
  apps: string[];
  currency: 'USD';
  holdings: (Holding & { app: string })[];
  totals: MoneyTotals;
  /** Totals by kind, only kinds present. */
  byKind: Partial<Record<HoldingKind, number>>;
  stamp?: AnswerStamp;
}

const cents = (n: number) => Math.round(n * 100) / 100;

export function sideFor(kind: HoldingKind): 'asset' | 'liability' {
  return LIABILITY_KINDS.has(kind) ? 'liability' : 'asset';
}

/** A holding with `side` filled from its kind and the balance rounded to cents. */
export function holding(input: Omit<Holding, 'side'> & { side?: Holding['side'] }): Holding {
  return { ...input, side: input.side ?? sideFor(input.kind), balance: cents(Math.abs(input.balance)) };
}

function totalsOf(holdings: Holding[]): { totals: MoneyTotals; byKind: MoneySnapshot['byKind'] } {
  let assets = 0;
  let liabilities = 0;
  const byKind: MoneySnapshot['byKind'] = {};
  for (const h of holdings) {
    if (h.side === 'liability') liabilities += h.balance;
    else assets += h.balance;
    byKind[h.kind] = cents((byKind[h.kind] ?? 0) + h.balance);
  }
  return { totals: { assets: cents(assets), liabilities: cents(liabilities), net: cents(assets - liabilities) }, byKind };
}

/** One app's snapshot. */
export function buildMoneySnapshot(app: string, holdings: Holding[], stamp?: AnswerStamp): MoneySnapshot {
  const { totals, byKind } = totalsOf(holdings);
  return {
    apps: [app],
    currency: 'USD',
    holdings: holdings.map((h) => ({ ...h, app })),
    totals,
    byKind,
    ...(stamp ? { stamp } : {}),
  };
}

/**
 * Several apps' snapshots as one: what Mission Control asks every finance
 * MCP for and adds up. A holding seen twice (same app and id) keeps the
 * later snapshot's copy. Stamps are dropped; each holding keeps its own asOf.
 */
export function mergeMoneySnapshots(snapshots: MoneySnapshot[]): MoneySnapshot {
  const apps: string[] = [];
  const seen = new Map<string, Holding & { app: string }>();
  for (const snap of snapshots) {
    for (const app of snap.apps) if (!apps.includes(app)) apps.push(app);
    for (const h of snap.holdings) seen.set(`${h.app}\u0000${h.id}`, h);
  }
  const holdings = [...seen.values()];
  const { totals, byKind } = totalsOf(holdings);
  return { apps, currency: 'USD', holdings, totals, byKind };
}

/** One payment the plan expects soon, as `get_upcoming_payments` lists it. */
export interface UpcomingPayment {
  /** YYYY-MM-DD it is due, or null when the app has no due day for it. */
  dueOn: string | null;
  /** YYYY-MM month it belongs to. */
  month: string;
  holdingId: string;
  name: string;
  /** What the plan sends that month. */
  amount: number;
  /** The part of amount that is the minimum; the rest is extra. */
  minimum: number;
  /** True in the month the plan clears it. */
  paysOff: boolean;
}
