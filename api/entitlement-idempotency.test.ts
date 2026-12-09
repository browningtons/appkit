import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// Stripe delivers webhooks at-least-once and expects retries on anything
// other than a 2xx — `checkout.session.completed` for the same Checkout
// Session can and does arrive more than once in production. metrics.md
// tracked this as "idempotent record (upsert on session id) | implicit
// (PK), no test" since the 2026-07-12 seed: the `entitlements` migration
// makes `stripe_session_id` the primary key and `recordEntitlement` upserts
// with `onConflict: 'stripe_session_id'` (api/_lib.ts), so a redelivered
// event should overwrite the same row rather than insert a second one — but
// nothing proved it. This file backs a real upsert-by-primary-key table
// (a Map keyed by stripe_session_id) instead of a bare mock, so a duplicate
// delivery that *did* double-insert would show up as two rows, not just a
// second mock call.

const stripeCalls = vi.hoisted(() => ({
  retrieve: vi.fn(),
}));

const fakeTable = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock('stripe', async (importOriginal) => {
  const actual = await importOriginal<typeof import('stripe')>();
  const Real = actual.default;
  class FakeStripe {
    static errors = Real.errors;
    checkout = { sessions: { retrieve: stripeCalls.retrieve } };
    webhooks = new Real('sk_test_not_a_real_key').webhooks;
  }
  return { default: FakeStripe };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from: vi.fn(() => ({
      // Mirrors Postgres ON CONFLICT (stripe_session_id) DO UPDATE: a second
      // upsert for the same key overwrites the existing row in place rather
      // than adding a new one, matching the migration's `primary key`.
      upsert: vi.fn((row: Record<string, unknown>, opts: { onConflict: string }) => {
        const key = row[opts.onConflict] as string;
        fakeTable.set(key, row);
        return Promise.resolve({ error: null });
      }),
    })),
  })),
}));

const { default: stripeWebhook } = await import('./stripe-webhook');
const { default: RealStripe } = await vi.importActual<typeof import('stripe')>('stripe');

const PRICE_ID = 'price_pro';
const PRODUCT_ID = 'prod_pro';
const WEBHOOK_SECRET = 'whsec_not_a_real_secret';
const BUYER_SESSION = 'cs_live_idempotencytest';
const BUYER_EMAIL = 'buyer@example.com';

function fakeResponse() {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return res;
}

function signedRequest(payload: string): VercelRequest {
  const signature = new RealStripe('sk_test_not_a_real_key').webhooks.generateTestHeaderString({
    payload,
    secret: WEBHOOK_SECRET,
  });
  return {
    method: 'POST',
    headers: { 'stripe-signature': signature },
    body: Buffer.from(payload),
  } as unknown as VercelRequest;
}

beforeEach(() => {
  vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_not_a_real_key');
  vi.stubEnv('STRIPE_PRICE_ID', PRICE_ID);
  vi.stubEnv('STRIPE_PRODUCT_ID', PRODUCT_ID);
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', WEBHOOK_SECRET);
  vi.stubEnv('SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'not-a-real-service-role-key');
  stripeCalls.retrieve.mockReset();
  stripeCalls.retrieve.mockResolvedValue({
    id: BUYER_SESSION,
    payment_status: 'paid',
    customer_details: { email: BUYER_EMAIL },
    customer: null,
    payment_intent: null,
    line_items: { data: [{ price: { id: PRICE_ID, product: PRODUCT_ID } }] },
  });
  fakeTable.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('stripe-webhook: a redelivered checkout.session.completed does not double-grant', () => {
  it('two deliveries of the same event (Stripe retry) upsert the same row once', async () => {
    const payload = JSON.stringify({
      id: 'evt_test_redelivered',
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: { id: BUYER_SESSION, object: 'checkout.session' } },
    });

    const first = fakeResponse();
    await stripeWebhook(signedRequest(payload), first as unknown as VercelResponse);
    const second = fakeResponse();
    await stripeWebhook(signedRequest(payload), second as unknown as VercelResponse);

    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(200);
    expect(first.body).toMatchObject({ received: true, handled: true });
    expect(second.body).toMatchObject({ received: true, handled: true });
    // The proof: one row, not two — a real double-insert would leave two
    // entries keyed differently or inflate this table's size.
    expect(fakeTable.size).toBe(1);
    expect(fakeTable.get(BUYER_SESSION)).toMatchObject({
      stripe_session_id: BUYER_SESSION,
      email: BUYER_EMAIL,
      status: 'active',
    });
  });

  it('two distinct sessions for the same buyer each get their own row', async () => {
    const otherSession = 'cs_live_idempotencytest_2';
    const firstPayload = JSON.stringify({
      id: 'evt_test_a',
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: { id: BUYER_SESSION, object: 'checkout.session' } },
    });
    const secondPayload = JSON.stringify({
      id: 'evt_test_b',
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: { id: otherSession, object: 'checkout.session' } },
    });

    await stripeWebhook(signedRequest(firstPayload), fakeResponse() as unknown as VercelResponse);
    stripeCalls.retrieve.mockResolvedValue({
      id: otherSession,
      payment_status: 'paid',
      customer_details: { email: BUYER_EMAIL },
      customer: null,
      payment_intent: null,
      line_items: { data: [{ price: { id: PRICE_ID, product: PRODUCT_ID } }] },
    });
    await stripeWebhook(signedRequest(secondPayload), fakeResponse() as unknown as VercelResponse);

    expect(fakeTable.size).toBe(2);
  });
});
