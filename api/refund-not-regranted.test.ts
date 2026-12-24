import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// A refunded buyer must stay refunded. Two ways the grant used to come back:
//   1. recordEntitlement upserted with DO UPDATE, so a replayed grant (late
//      checkout.session.completed redelivery, or the buyer reloading the
//      success URL — verify-purchase GET also records) flipped a `refunded`
//      row back to `active`, and restore-by-email then said yes.
//   2. charge.refunded arriving BEFORE checkout.session.completed (Stripe does
//      not order deliveries): the revoke matched no row, then the grant landed.
// The fake table honours ON CONFLICT semantics from the upsert options, so a
// regression to DO UPDATE would show up as status 'active' again.

type Row = Record<string, unknown>;
const table = vi.hoisted(() => new Map<string, Row>());
const stripeCalls = vi.hoisted(() => ({ retrieve: vi.fn() }));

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
      upsert: vi.fn((row: Row, opts: { onConflict: string; ignoreDuplicates?: boolean }) => {
        const key = row[opts.onConflict] as string;
        if (!(opts.ignoreDuplicates && table.has(key))) table.set(key, row);
        return Promise.resolve({ error: null });
      }),
      update: vi.fn((patch: Row) => ({
        eq: vi.fn((col: string, val: unknown) => {
          for (const [k, r] of table) if (r[col] === val) table.set(k, { ...r, ...patch });
          return Promise.resolve({ error: null });
        }),
      })),
    })),
  })),
}));

const { default: stripeWebhook } = await import('./stripe-webhook');
const { recordEntitlement, revokeByPaymentIntent } = await import('./_lib');
const { default: RealStripe } = await vi.importActual<typeof import('stripe')>('stripe');

const PRICE_ID = 'price_pro';
const PRODUCT_ID = 'prod_pro';
const WEBHOOK_SECRET = 'whsec_not_a_real_secret';
const SESSION = 'cs_live_refundtest';
const PI = 'pi_refundtest';

const grant = {
  stripe_session_id: SESSION,
  email: 'buyer@example.com',
  stripe_customer_id: null,
  stripe_payment_intent_id: PI,
  product_id: PRODUCT_ID,
  price_id: PRICE_ID,
  status: 'active' as const,
};

function fakeResponse() {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(c: number) {
      res.statusCode = c;
      return res;
    },
    json(b: unknown) {
      res.body = b;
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
  table.clear();
  stripeCalls.retrieve.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('a refunded entitlement is never re-granted', () => {
  it('replaying the grant after a refund leaves the row refunded', async () => {
    expect(await recordEntitlement(grant)).toBe(true);
    expect(await revokeByPaymentIntent(PI)).toBe(true);
    expect(table.get(SESSION)?.status).toBe('refunded');

    expect(await recordEntitlement(grant)).toBe(true);
    expect(table.get(SESSION)?.status).toBe('refunded');
  });

  it('checkout.session.completed for a session already refunded in full writes no grant', async () => {
    stripeCalls.retrieve.mockResolvedValue({
      id: SESSION,
      payment_status: 'paid',
      customer_details: { email: grant.email },
      customer: null,
      payment_intent: {
        id: PI,
        latest_charge: { refunded: true, amount: 5000, amount_refunded: 5000 },
      },
      line_items: { data: [{ price: { id: PRICE_ID, product: PRODUCT_ID } }] },
    });
    const payload = JSON.stringify({
      id: 'evt_late_grant',
      object: 'event',
      type: 'checkout.session.completed',
      data: { object: { id: SESSION, object: 'checkout.session' } },
    });
    const res = fakeResponse();
    await stripeWebhook(signedRequest(payload), res as unknown as VercelResponse);

    expect(res.statusCode).toBe(200);
    expect(table.size).toBe(0);
    // The retrieve must ask for the charge, or sessionRefundedInFull sees nothing.
    expect(stripeCalls.retrieve).toHaveBeenCalledWith(
      SESSION,
      expect.objectContaining({
        expand: expect.arrayContaining(['payment_intent.latest_charge']),
      }),
    );
  });
});
