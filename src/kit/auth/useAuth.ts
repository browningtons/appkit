import { useState, useEffect, useRef, useCallback } from 'react';
import { load, save, remove } from '../persistence';
import { useKitConfig } from '../use-kit-config';
import { useEntitlementContext } from '../context-internal';
import { trackProPurchase, trackRestoreAttempt } from '../analytics';
import { parseActivation } from '../activation';
import {
  reVerifyPlan,
  applyReVerifyResponse,
  applyBothReVerifyOutcome,
  revokeStillApplies,
  type ProHandles,
  type ReVerifyAction,
} from './proReverify';

const JUST_PURCHASED_KEY = 'just_purchased';
// The email a successful restore was proved with — the only handle a
// restored device holds for the boot re-verify below (checkout leaves a
// `cs_...` session id; restore leaves nothing else). Stored so a later refund
// can revoke this device the same way the buyer originally unlocked it.
const RESTORE_EMAIL_KEY = 'pro_restore_email';
// Timestamp of the last *answered* re-verify. Seeds and throttles the boot
// re-verify so a returning buyer is re-checked at most once per 24h.
const LAST_VERIFIED_KEY = 'pro_last_verified_at';

/**
 * Entitlement + admin state for the consuming app.
 *
 * - `isPro` is the boolean to gate UI on. It's `true` when the user has
 *   actually purchased OR when an admin is currently viewing as admin.
 * - `requirePro(action, source)` runs the action if Pro, else opens the
 *   upgrade modal with attribution. Use this everywhere — never check
 *   `isPro` inline before calling a premium action.
 *
 * URL activation paths (handled once on mount):
 *   #pro=1                   → instant unlock (used by Stripe Payment Link)
 *   #session_id=cs_...       → verified unlock via /api/verify-purchase
 *   #admin                   → flips admin on
 *
 * Refund revocation: a boot re-verify (throttled to once per 24h) re-checks a
 * verified unlock — by session id, by the restore email, or both when the
 * device holds both (Pro then survives while either purchase verifies) — against
 * `/api/verify-purchase`, and revokes Pro when the backend affirmatively
 * reports it is no longer entitled (a refund). It fails OPEN on any 429/5xx or
 * network error, so a flaky backend never strips Pro from a paying buyer.
 * Policy lives in `proReverify.ts`. (A handle-less `#pro=1` unlock has nothing
 * to re-check and stays unlocked — use a `session_id` success_url or server
 * mode for refund-revocable entitlement.)
 *
 * Hidden admin: tap the logo `logoTapsToToggle` times within `tapWindowMs`.
 */
export function useAuth() {
  const config = useKitConfig();
  const sessionStorageKey = `${config.app.storagePrefix}${JUST_PURCHASED_KEY}`;

  const [isAdmin, setIsAdmin] = useState(() => load('admin', false));
  const [viewAs, setViewAs] = useState<'admin' | 'user'>('admin');
  const { isProReal, setIsProReal } = useEntitlementContext();
  const [upgradeSource, setUpgradeSource] = useState<string | null>(null);

  const openUpgrade = useCallback((source: string) => setUpgradeSource(source), []);
  const closeUpgrade = useCallback(() => setUpgradeSource(null), []);

  // Survives a refresh, clears on tab close. Used to show a celebration
  // banner once after a successful Stripe redirect.
  const [justPurchased, setJustPurchased] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(sessionStorageKey) === '1';
  });

  const logoTapCount = useRef(0);
  const logoTapTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Unlocks this tab made itself: the `#pro=1` / `session_id` activation
  // above, or a restore below. The server told this tab those purchases are
  // paid, so a boot re-verify that started before one of them never takes
  // this tab's Pro by following storage — storage can lag an in-tab unlock
  // when its own save() throws (full quota, private mode).
  const unlocksHere = useRef(0);

  const markJustPurchased = useCallback(() => {
    setJustPurchased(true);
    try {
      window.sessionStorage.setItem(sessionStorageKey, '1');
    } catch {
      /* private mode */
    }
  }, [sessionStorageKey]);

  const dismissJustPurchased = useCallback(() => {
    setJustPurchased(false);
    try {
      window.sessionStorage.removeItem(sessionStorageKey);
    } catch {
      /* private mode */
    }
  }, [sessionStorageKey]);

  // Effective Pro: an admin viewing-as-admin is always Pro. An admin
  // viewing-as-user falls back to the real flag, so admins can preview the
  // free experience by toggling.
  const isPro = isAdmin && viewAs === 'admin' ? true : isProReal;

  // One-time URL activation on mount.
  useEffect(() => {
    const { pro, sessionId, admin } = parseActivation(
      `${window.location.hash}${window.location.search}`,
    );

    if (pro) {
      unlocksHere.current += 1;
      setIsProReal(true);
      save('pro', true);
      markJustPurchased(); // eslint-disable-line react-hooks/set-state-in-effect
      window.history.replaceState(null, '', window.location.pathname);
    }
    if (sessionId) {
      fetch(`/api/verify-purchase?session_id=${encodeURIComponent(sessionId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { verified?: boolean } | null) => {
          if (data?.verified) {
            unlocksHere.current += 1;
            setIsProReal(true);
            save('pro', true);
            save('stripe_session_id', sessionId);
            // Seed the throttle clock from this verify so the boot re-verify
            // effect won't immediately re-check on the buyer's next visit — it
            // fires 24h after this initial confirmation.
            save(LAST_VERIFIED_KEY, Date.now());
            markJustPurchased();
            trackProPurchase();
          }
        })
        .catch(() => {
          /* network — swallow; restore flow covers the gap */
        });
    }
    if (admin) {
      setIsAdmin(true);
      save('admin', true);
      window.history.replaceState(null, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-verify the purchase when the tab regains visibility. The activation
  // effect above calls /api/verify-purchase exactly once — on the mount that
  // carries the Stripe redirect — so a refund processed while this tab sat
  // backgrounded (or the laptop slept) would otherwise go undetected until
  // the buyer's next full reload. Only devices holding a `cs_...` session id
  // can re-check (the #pro=1 and restore-by-email paths leave no handle
  // behind). We revoke only on an explicit `verified: false` and fail open
  // on network errors or a drifted response shape — never strip Pro from a
  // buyer because of a blip.
  useEffect(() => {
    if (!isProReal) return;
    const recheck = () => {
      if (document.visibilityState !== 'visible') return;
      const sessionId = load<string>('stripe_session_id', '');
      if (!sessionId.startsWith('cs_')) return;
      fetch(`/api/verify-purchase?session_id=${encodeURIComponent(sessionId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { verified?: boolean } | null) => {
          if (data?.verified === false) {
            setIsProReal(false);
          }
        })
        .catch(() => {
          /* network — fail open, keep Pro */
        });
    };
    document.addEventListener('visibilitychange', recheck);
    return () => document.removeEventListener('visibilitychange', recheck);
  }, [isProReal, setIsProReal]);
  useEffect(() => {
    save('admin', isAdmin);
  }, [isAdmin]);

  // Boot re-verify against the backend — catches refunds (or any revocation)
  // that happened since this device last opened the app. Without it, a Pro
  // unlock cached in localStorage is permanent on the device by every route
  // and a refund never revokes. Decision policy lives in `proReverify.ts`;
  // this effect is the I/O wrapper around it. Throttled to once per 24h, and
  // it FAILS OPEN on any non-2xx (429 rate-limit, 5xx) or network error — a
  // flaky backend must never strip Pro from a paying buyer.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const plan = reVerifyPlan({
      isProReal,
      sessionId: load<string>('stripe_session_id', ''),
      restoreEmail: load<string>(RESTORE_EMAIL_KEY, ''),
      lastCheck: load<number>(LAST_VERIFIED_KEY, 0),
      now: Date.now(),
    });
    if (plan.kind === 'skip') return;

    // Read fresh when the answer lands: the checkout verify above, a restore,
    // or another tab can change the handles while this re-verify is out.
    // Compared as stored, unparsed (see `ProHandles`).
    const prefix = config.app.storagePrefix;
    const readStored = (name: string): string | null => {
      try {
        return window.localStorage.getItem(`${prefix}${name}`);
      } catch {
        return null;
      }
    };
    const storedHandles = (): ProHandles => ({
      sessionId: readStored('stripe_session_id'),
      restoreEmail: readStored(RESTORE_EMAIL_KEY),
    });
    // The handles this re-verify started from.
    const checked = storedHandles();
    const unlocksAtStart = unlocksHere.current;

    const settle = (action: ReVerifyAction) => {
      // fail open: leave Pro and the throttle untouched so we retry next mount.
      if (action.kind === 'fail_open') return;
      if (action.kind === 'revoke' && !revokeStillApplies(checked, storedHandles())) {
        // The handles changed while this was out: a newer unlock saved its
        // own, so this answer isn't about what the device holds now, or a
        // revoke already cleared them. Write nothing and leave that in place.
        return;
      }
      save(LAST_VERIFIED_KEY, Date.now());
      // `revokeStillApplies` reads `true` here too when a newer unlock in
      // this tab couldn't persist its own handle (a full quota): storage
      // never changed, so `checked` still matches it, and this branch would
      // otherwise revoke a purchase the server just confirmed in this very
      // tab. Guard it the same way the dropped-handles branch above protects
      // against the same race when storage *did* change.
      if (action.kind === 'revoke' && unlocksHere.current !== unlocksAtStart) return;
      if (action.kind === 'revoke') {
        setIsProReal(false);
        save('pro', false);
        remove('stripe_session_id');
        remove(RESTORE_EMAIL_KEY);
      }
    };

    // Both paths hit /api/verify-purchase and return { verified: boolean };
    // read through the same wrapper so 429/5xx collapse to null → fail open.
    const verifySession = (sessionId: string): Promise<ReVerifyAction> =>
      fetch(`/api/verify-purchase?session_id=${encodeURIComponent(sessionId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { verified?: boolean } | null) => applyReVerifyResponse(data))
        .catch(() => ({ kind: 'fail_open' }) as const);
    const verifyRestore = (email: string): Promise<ReVerifyAction> =>
      fetch('/api/verify-purchase', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { verified?: boolean } | null) => applyReVerifyResponse(data))
        .catch(() => ({ kind: 'fail_open' }) as const);

    if (plan.kind === 'session') {
      verifySession(plan.sessionId).then(settle);
    } else if (plan.kind === 'restore') {
      verifyRestore(plan.email).then(settle);
    } else {
      // Device holds both a checkout session and a restore email — likely
      // two different purchases. Check both and only revoke if neither still
      // holds up (ported from our-family-lizard#144, A-R1 item 1).
      Promise.all([verifySession(plan.sessionId), verifyRestore(plan.email)]).then(
        ([sessionAction, restoreAction]) =>
          settle(applyBothReVerifyOutcome(sessionAction, restoreAction)),
      );
    }
    // Mount-only. Admin viewAs toggling shouldn't trigger backend calls, and a
    // re-verify completing in this same effect doesn't need to re-fire.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Secret logo tap → toggle admin.
  const handleLogoTap = useCallback(() => {
    const { logoTapsToToggle, tapWindowMs } = config.admin;
    logoTapCount.current += 1;
    if (logoTapTimer.current) clearTimeout(logoTapTimer.current);
    if (logoTapCount.current >= logoTapsToToggle) {
      logoTapCount.current = 0;
      const next = !isAdmin;
      setIsAdmin(next);
      save('admin', next);
    } else {
      logoTapTimer.current = setTimeout(() => {
        logoTapCount.current = 0;
      }, tapWindowMs);
    }
  }, [isAdmin, config.admin]);

  const requirePro = useCallback(
    (action: () => void, source = 'pro_gate') => {
      if (isPro) {
        action();
      } else {
        setUpgradeSource(source);
      }
    },
    [isPro],
  );

  const handleRestore = useCallback(async () => {
    const email = prompt('Enter the email address you used at checkout:');
    if (email === null) return; // cancelled
    const trimmedEmail = email.trim();
    if (!trimmedEmail) return; // submitted blank — treat like cancel
    if (!trimmedEmail.includes('@')) {
      alert("That doesn't look like an email address. Enter the address from your Stripe receipt.");
      return;
    }
    try {
      const resp = await fetch('/api/verify-purchase', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const data = (await resp.json()) as { verified?: boolean };
      if (data.verified) {
        unlocksHere.current += 1;
        setIsProReal(true);
        save('pro', true);
        // Keep the email as the handle so the boot re-verify can revoke this
        // device if the purchase is later refunded, and seed the throttle so
        // the next boot doesn't immediately re-POST.
        save(RESTORE_EMAIL_KEY, trimmedEmail);
        save(LAST_VERIFIED_KEY, Date.now());
        setUpgradeSource(null);
        trackRestoreAttempt(true);
        alert('Pro unlocked. Welcome back.');
      } else {
        trackRestoreAttempt(false);
        alert(
          "We couldn't find a paid purchase for that email. Double-check the address on your Stripe receipt, or reply to the receipt email for help.",
        );
      }
    } catch {
      trackRestoreAttempt(false);
      alert('Something went wrong verifying your purchase. Try again in a moment.');
    }
  }, [setIsProReal]);

  return {
    isAdmin,
    setIsAdmin,
    viewAs,
    setViewAs,
    isPro,
    isProReal,
    setIsProReal,
    upgradeSource,
    openUpgrade,
    closeUpgrade,
    justPurchased,
    dismissJustPurchased,
    handleLogoTap,
    requirePro,
    handleRestore,
  };
}
