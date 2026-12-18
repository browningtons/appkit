// Shared server-side helpers for the appkit payment routes.
//
// Files prefixed with `_` are NOT turned into Vercel routes, so this is a safe
// place for code imported by verify-purchase.ts and stripe-webhook.ts.
//
// SERVER ENTITLEMENT MODE
// -----------------------
// The kit works with zero backend store: entitlement lives in the browser and
// is re-verified against Stripe on demand. That's the default ("client" mode).
//
// Setting these env vars upgrades an app to durable, server-side entitlement
// ("server" mode) WITH NO CODE CHANGE:
//
//   SUPABASE_URL                — project URL
//   SUPABASE_SERVICE_ROLE_KEY   — service role key (server-only, bypasses RLS)
//   STRIPE_WEBHOOK_SECRET       — signing secret for the stripe-webhook route
//
// In server mode:
//   - the Stripe webhook records each paid Checkout Session in the
//     `entitlements` table (so a buyer who closes the tab still gets access),
//   - refunds flip the row to `refunded` (revoking access),
//   - restore-by-email reads the table instead of scanning Stripe (fast,
//     correct past ~500 buyers, and refund-aware).

import Stripe from 'stripe';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { errorLogFields, log } from './_log';

// ---------------------------------------------------------------------------
// Stripe line-item matching
// ---------------------------------------------------------------------------

// Both PRICE and PRODUCT are checked because Stripe occasionally rotates
// prices under the same product (e.g. promotional pricing). Either match
// counts as verified.
export function lineItemMatchesPro(
  items: Stripe.ApiList<Stripe.LineItem> | null | undefined,
  priceId: string,
  productId: string,
): boolean {
  if (!items?.data) return false;
  return items.data.some((li) => {
    const liPriceId = li.price?.id;
    const liProductId =
      typeof li.price?.product === 'string'
        ? li.price.product
        : li.price?.product?.id;
    return liPriceId === priceId || liProductId === productId;
  });
}

// Stripe uses `no_payment_required` when a completed Checkout Session is
// reduced to $0 by a promotion. It is settled even though no charge exists.
export function sessionIsSettled(
  status: Stripe.Checkout.Session['payment_status'],
): boolean {
  return status === 'paid' || status === 'no_payment_required';
}

// ---------------------------------------------------------------------------
// Entitlement row mapping (pure — unit tested)
// ---------------------------------------------------------------------------

export interface EntitlementRow {
  stripe_session_id: string;
  email: string;
  stripe_customer_id: string | null;
  stripe_payment_intent_id: string | null;
  product_id: string;
  price_id: string;
  status: 'active' | 'refunded';
}

/**
 * Turn a (line-items-expanded) Checkout Session into an active entitlement
 * row, or return null if it shouldn't grant access. Pure: no network, no env.
 *
 * Returns null when the session is not settled (paid or no_payment_required),
 * has no email, or its line items don't match the configured Pro price/product.
 */
export function entitlementFromSession(
  session: Stripe.Checkout.Session,
  priceId: string,
  productId: string,
): EntitlementRow | null {
  if (!sessionIsSettled(session.payment_status)) return null;

  const email = session.customer_details?.email?.trim().toLowerCase();
  if (!email) return null;

  if (!lineItemMatchesPro(session.line_items, priceId, productId)) return null;

  const customer =
    typeof session.customer === 'string'
      ? session.customer
      : (session.customer?.id ?? null);
  const paymentIntent =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  return {
    stripe_session_id: session.id,
    email,
    stripe_customer_id: customer,
    stripe_payment_intent_id: paymentIntent,
    product_id: productId,
    price_id: priceId,
    status: 'active',
  };
}

// ---------------------------------------------------------------------------
// Supabase (server entitlement store)
// ---------------------------------------------------------------------------

/**
 * True when the app is configured for durable server-side entitlement.
 *
 * All THREE vars are required, and the third one is not decoration.
 *
 * Server mode is a claim that the `entitlements` table is the source of truth.
 * Only the Stripe webhook ever writes that table, and the webhook cannot verify
 * a signature without STRIPE_WEBHOOK_SECRET — so without it the table stays
 * permanently empty while this function still says "trust the table".
 *
 * What that cost, before this check required the secret (R6/A6):
 *
 *   1. serverModeEnabled() → true, so emailHasActiveEntitlement() returns a
 *      real boolean instead of null.
 *   2. verify-purchase returns on that boolean and never reaches its Stripe
 *      fallback — the fallback that would have found the real purchase.
 *   3. The table is empty, so the boolean is always false.
 *
 * Net effect: a customer who genuinely paid is told "no purchase found", and
 * the Stripe scan that would have rescued them is skipped *because* server mode
 * is on. Two of three vars is strictly worse than zero of three, and it fails
 * silently end to end — no exception, no retry, no log, no Stripe-side error.
 *
 * With the secret required, a partial config now means server mode is OFF,
 * `emailHasActiveEntitlement` returns null, and verify-purchase falls through
 * to Stripe. The customer is served. See stripe-webhook.ts for the second half
 * of this fix: the webhook now refuses to fail quietly in the same situation.
 */
export function serverModeEnabled(): boolean {
  return Boolean(
    process.env.SUPABASE_URL &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.STRIPE_WEBHOOK_SECRET,
  );
}

/**
 * True when the Supabase half of server mode is configured — regardless of
 * whether the webhook secret is.
 *
 * Only the webhook uses this, to tell two situations apart that
 * `!serverModeEnabled()` alone cannot distinguish:
 *   - a client-mode app that merely has this route deployed → ack and ignore
 *   - a half-configured server-mode app → a real misconfiguration, fail loudly
 */
export function serverModePartiallyConfigured(): boolean {
  return (
    Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) &&
    !process.env.STRIPE_WEBHOOK_SECRET
  );
}

let cachedClient: SupabaseClient | null = null;

/** Returns a service-role Supabase client, or null if server mode is off. */
export function getSupabase(): SupabaseClient | null {
  if (!serverModeEnabled()) return null;
  if (!cachedClient) {
    cachedClient = createClient(
      process.env.SUPABASE_URL as string,
      process.env.SUPABASE_SERVICE_ROLE_KEY as string,
      { auth: { persistSession: false } },
    );
  }
  return cachedClient;
}

const TABLE = 'entitlements';

/**
 * Record an active entitlement. No-op (returns false) if server mode is off.
 *
 * `ignoreDuplicates` makes this ON CONFLICT DO NOTHING, not DO UPDATE: a row
 * that already exists for the session is left exactly as it is. A plain upsert
 * would overwrite a `refunded` row back to `active` whenever the grant is
 * replayed — a late `checkout.session.completed` redelivery, or the buyer
 * reloading the success URL (verify-purchase GET also records) — handing a
 * refunded buyer Pro again via restore-by-email.
 */
export async function recordEntitlement(row: EntitlementRow): Promise<boolean> {
  const db = getSupabase();
  if (!db) return false;
  const { error } = await db
    .from(TABLE)
    .upsert({ ...row, updated_at: new Date().toISOString() }, {
      onConflict: 'stripe_session_id',
      ignoreDuplicates: true,
    });
  if (error) {
    log.error('recordEntitlement error', errorLogFields(error));
    return false;
  }
  return true;
}

/**
 * True only when a charge has been refunded in full.
 *
 * `charge.refunded` (Stripe's own "fully refunded" flag) and
 * `charge.amount_refunded >= charge.amount` (belt-and-suspenders against a
 * currency oddity where the boolean lags the amounts) both have to agree the
 * refund is complete before the caller may treat this as "take the access
 * back." A partial refund satisfies neither.
 */
export function isFullRefund(
  charge: Pick<Stripe.Charge, 'refunded' | 'amount' | 'amount_refunded'>,
): boolean {
  return charge.refunded === true && charge.amount_refunded >= charge.amount;
}

/**
 * Read a charge's payment intent id, whichever form Stripe sent it in — a
 * bare id string on most events, an expanded object when the API call that
 * produced it asked for one.
 */
export function paymentIntentIdFromCharge(
  charge: Pick<Stripe.Charge, 'payment_intent'>,
): string | null {
  return typeof charge.payment_intent === 'string'
    ? charge.payment_intent
    : (charge.payment_intent?.id ?? null);
}

/**
 * True when a Checkout Session's underlying charge has been refunded in full.
 *
 * False whenever there's no expanded charge to check — a `no_payment_required`
 * (100%-off promo) session never had one, and a caller that forgot to expand
 * `payment_intent.latest_charge` gets "not refunded" rather than a crash. This
 * is R2's fix: client-mode restore (`verify-purchase.ts` POST) scans Stripe
 * directly instead of reading the `entitlements` table, so unlike server mode
 * it never saw a refund unless it checks the charge itself.
 */
export function sessionRefundedInFull(
  session: Pick<Stripe.Checkout.Session, 'payment_intent'>,
): boolean {
  const pi = session.payment_intent;
  if (!pi || typeof pi === 'string') return false;
  const charge = pi.latest_charge;
  if (!charge || typeof charge === 'string') return false;
  return isFullRefund(charge);
}

/** Flip any entitlement(s) for a payment intent to refunded. */
export async function revokeByPaymentIntent(
  paymentIntentId: string,
): Promise<boolean> {
  const db = getSupabase();
  if (!db) return false;
  const { error } = await db
    .from(TABLE)
    .update({ status: 'refunded', updated_at: new Date().toISOString() })
    .eq('stripe_payment_intent_id', paymentIntentId);
  if (error) {
    log.error('revokeByPaymentIntent error', errorLogFields(error));
    return false;
  }
  return true;
}

/**
 * Does this email have an active entitlement in the durable store?
 * Returns null if server mode is off (caller should fall back to Stripe).
 */
export async function emailHasActiveEntitlement(
  email: string,
): Promise<boolean | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db
    .from(TABLE)
    .select('stripe_session_id')
    .eq('email', email.trim().toLowerCase())
    .eq('status', 'active')
    .limit(1);
  if (error) {
    log.error('emailHasActiveEntitlement error', errorLogFields(error));
    return null;
  }
  return (data?.length ?? 0) > 0;
}
