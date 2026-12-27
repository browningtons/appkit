# Agent Backlog — appkit

Ranked work for the building pack. Score = `Impact + Confidence + Risk Reduction
− Effort` (each 1–5); higher is sooner. See
[docs/agent-operating-loop.md](agent-operating-loop.md) for the loop and rubric.

Seeded 2026-07-12 by the **Revenue Rail** wolf (first pack visit). These map to
risks in [docs/launch-risk-register.md](launch-risk-register.md).

## Active

### 2026-12-27 - Trust Ledger: setup docs described old server-mode behaviour

- `.env.example` still said two of the three server-mode vars turn server mode
  on and fail silently. Since 2026-08-01 all three are required and the webhook
  returns 500 on the half-configured case.
- The `ADOPTING.md` smoke test used `stripe trigger`, which cannot create or
  flip a row for your own price. It now uses a test-mode purchase and refund
  (read from the code and Stripe's fixture behaviour, not run against Stripe).
- Install commands pinned `v1.0.0`. They now pin `v1.1.0` and say what it lacks.
- `[→ launch-shield]` Nothing checks the install pin against the newest tag, or
  that `package.json`'s version (1.3.0) has one (newest is `v1.1.0`).

### ~~A1~~ CLOSED 2026-07-24 — promo/$0 checkout now unlocks Pro (see Completed)

### ~~A2~~ CLOSED 2026-09-04 — partial refund no longer revokes Pro (see Completed)

### ~~A3~~ CLOSED 2026-09-13 — client-mode restore is now refund-aware (see Completed)

### ~~A7~~ CLOSED 2026-09-04 — obvious placeholder shipped (see Completed; this
was a stale duplicate of the same item, never removed when it closed)

### ~~A8~~ CLOSED 2026-08-25 — flipped by hand with `workflow` scope (see Completed)

### A28 — Make the modal's Restore link and fine print legible — 2026-12-18
*(User Journey)*

Traced the gate: fresh load → locked panel → `UpgradeModal` → Restore. The only
recovery path for a returning buyer ("Already purchased? Restore") was 11px
`stone-400` on white (~2.5:1, fails WCAG AA); the price caption and trust line
were 12px/10px in the same grey. Bumped Restore to `text-xs text-stone-600`, the
caption and trust line to `text-xs text-stone-500`. Class-only change; no logic.
2026-12-20 follow-up: `LockedOverlay`'s 10px `stone-400` price line got the same treatment, and a test now guards the modal's Restore link.
**Left open (Revenue Rail's seam):** `handleRestore` uses `prompt()`/`alert()` and
shows no in-flight state while `/api/verify-purchase` runs, so a slow response
looks like nothing happened.

### A24 — `main` has no branch protection, so a red `verify` run merges exactly as easily as a green one — needs-paul
**Score: 7** — Impact 4, Confidence 5, Risk Reduction 3, Effort 1

`gh api repos/browningtons/appkit/branches/main -q .protected` → **`false`**,
and `gh api repos/browningtons/appkit/rulesets` → **`[]`** (checked
2026-11-25). CI (`.github/workflows/ci.yml`) runs `lint` → `test:coverage`
(with the A17/A21 coverage floor) → `build` → `audit:deps` on every PR, but
nothing on GitHub's side requires that job to pass before a merge — a red
PR merges to `main` identically to a green one, silently. appkit is the
reference kit every adopter (`our-family-lizard`, `snowball-penguin`,
`golden-data-app`'s siblings) copies, so a bad merge here that nobody
noticed would ship to the next repo that pulls from it.

Same shape as `golden-data-app`'s A5, found 2026-09-18: the pack's GitHub
token 403s on `POST /repos/.../rulesets` (confirmed again here — tried
creating a minimal deletion/non-fast-forward ruleset, same 403
`"Resource not accessible by personal access token"`), so this needs Paul's
hand, not a PR. **Fix:** add a ruleset on `main` with `required_status_checks`
naming the `verify` job from `ci.yml`, plus `deletion` and
`non_fast_forward` rules (matching `golden-data-app`'s A5 proposal).
**Verify:** `gh api repos/browningtons/appkit/branches/main -q .protected`
→ `true`, and `gh api repos/browningtons/appkit/rulesets -q
'.[].rules[].type'` includes `required_status_checks`.

## Completed

### Dev-dependency advisories: 34 → 9, no criticals — 2026-12-25
*(Launch Shield)*

CI audits production deps only (`audit:deps`), so dev-tree advisories piled up unseen: 34
(3 critical: `vite`, `tar`, `cross-spawn`). Bumped in the lockfile (`vite` 8.4.6, `vitest` 4.1.12,
`cross-spawn`, `typescript-eslint` and others); no production dependency moved. The 9 left
(5 high, 4 moderate) all involve the `@vercel/node` tree (`glob`, `minimatch`, `tar`, `undici`,
`path-to-regexp`, `ajv`, …); npm's offered fix is a downgrade to `@vercel/node` 3.0.1, not taken.

Runner note: npm 10.8.2 crashes (`Cannot read properties of null (reading 'edgesOut')`) on
`audit fix` / `update` here; `npx npm@11` works, and npm 10 `npm ci` accepts the result.

### A28 — MCP sign-in helpers on Supabase's OAuth 2.1 server — 2026-12-20
*(Paul approved on the Finance thread's decision card: "Yes, move sign-in into appkit")*

`api/_mcp/oauth.ts`: protected-resource metadata naming Supabase Auth, the 401 pointer, bearer
parsing and a safe return path for the consent round-trip. Version 1.3.0. Done means: the metadata
and 401 match RFC 9728's shapes (tested), `safeNextPath` refuses off-site paths (tested), lint, tsc,
tsup and tests green. Unverified: a live claude.ai connection (needs the Supabase switch on).


### A27 — Shared MCP kit (`@browningtons/appkit/mcp`) — 2026-12-20
*(Paul's ask in the Finance project, 2026-12-19: every app gets an MCP with the same shape, built once in appkit, modeled on the Golden Data MCP)*

Added `api/_mcp/` (contract, money snapshot, conformance check, dependency-free
Streamable HTTP handler) as a fifth package entry, `./mcp`, and
[docs/mcp-kit.md](mcp-kit.md). Package version 1.2.0; apps install it once the
`v1.2.0` tag exists. Snowball Penguin adopts it first (its existing SDK server
gains `get_money_snapshot` and `get_upcoming_payments`).

Done means: (1) `checkToolSurface` names a missing hint, a write without
`confirm`, and a finance app without `get_money_snapshot`; (2) `mergeMoneySnapshots`
adds two apps' holdings into one net worth; (3) the handler answers 401/405,
initialize, tools, prompts, batches and notifications and never leaks a thrown
error; (4) `npm run lint`, `tsc -b`, `tsup` (emits `dist/mcp.*`), `test:coverage`
and `build` pass. Verified locally 2026-12-20: 238 tests, `api/_mcp` 91% lines.
Unverified: the `v1.2.0` tag (Paul tags after merge). Follow-ups: OAuth moves here
only with Paul's word (auth); a Mission Control client that merges every finance
app's snapshot.

### A26 — Guard `affiliate-kit` copy against auto-applied checkout claims — 2026-12-08
*(Paul-approved via Rookery handoff `#110` job C; closes Meseeks `c90f73a2`, filed from Trust Ledger PR `#44`)*

`affiliate-kit/template.html` (added in PR `#46`) told creators their promo code
"applies itself at checkout for anyone who arrives through this link," whereas
`snowball-penguin`'s `api/create-checkout-session.ts` sets `allow_promotion_codes: true`
with no session-level discounts — `?ref=` is attribution-only and the buyer types the
code at checkout. Added `src/kit/affiliateKitCopy.test.ts` (broad pattern covering
auto-applied discount claims across `template.html`, `segments/*.html`, and
`apps/*/app.json`, plus asserting `template.html` tells readers buyers type `{{code}}`
at checkout), fixed `affiliate-kit/template.html` line 97 with the exact wording from
open Trust Ledger PR `#44` so CI is green immediately without merge conflict, and added
one line to `affiliate-kit/README.md` under `## A new app` to re-verify each app's
checkout behavior before shipping copy.

**Verified:** confirmed `src/kit/affiliateKitCopy.test.ts` RED against the old wording
(2 failed, 1 passed), then GREEN (3/3 passed) after updating `template.html`; full
`npm run verify` green on the branch.

### A27 — Prove the webhook's idempotent-upsert claim with a test — 2026-12-04
*(Revenue Rail; periodic review)*

`docs/metrics.md`'s money-path invariant table had carried "idempotent
record (upsert on session id) | ⚠️ implicit (PK), no test" since the
2026-07-12 seed. The claim was true — `supabase/migrations/0001_entitlements.sql`
makes `stripe_session_id` the table's `primary key`, and `recordEntitlement`
(`api/_lib.ts`) upserts with `onConflict: 'stripe_session_id'`, matching it —
but Stripe's webhook delivery is at-least-once by design, so a redelivered
`checkout.session.completed` for the same Checkout Session is a real,
expected production event, not a hypothetical, and nothing proved the kit
handles it without creating a second row.

New `api/entitlement-idempotency.test.ts` backs a fake Supabase table with an
actual `Map` keyed by `stripe_session_id` (true upsert-by-primary-key
semantics, not just a call-count mock) and sends the identical
`checkout.session.completed` event through `stripeWebhook` twice. Confirmed
red first: swapping the fake table's key to a random id per call (simulating
a bare `.insert()` with no matching constraint) makes the test fail
`expected 2 to be 1`; reverted, green against the real handler. A second
test pins the companion case — two distinct sessions for the same buyer each
get their own row, so the fix doesn't collapse into "one row per email."

**Verified:** `npm run verify` (lint, 223/223 tests — 2 new, build, 0 production
vulnerabilities) and `npm run build:lib`, both green.

### A25 — Boot re-verify's unconditional revoke branch had no `unlocksHere` guard — 2026-11-25
*(Revenue Rail; closes R16, filed 2026-11-22 as Meseeks `cba7b907`)*

Found porting `our-family-lizard`'s A-R1 item 3 fix
([#174](https://github.com/browningtons/our-family-lizard/pull/174)) to this
kit: `revokeStillApplies` reads `held === checked` as true when a brand-new
in-tab unlock's own `save()` throws (full quota — R15's failure mode, since
storage never actually moved), so the unconditional revoke branch in
`useAuth.ts`'s `settle()` could still wipe Pro the server had just confirmed
in this very tab. Added an `unlocksHere` ref, incremented at every in-tab
unlock (`#pro=1`, `session_id` checkout verify, `handleRestore`); the boot
re-verify effect captures `unlocksAtStart` and the unconditional branch now
requires `unlocksHere.current === unlocksAtStart` before revoking — the same
protection the dropped-handles branch already had implicitly via storage.
Scoped to this one gap, not the rest of the A-R1 series (items 1/4/5/9/10
already live here under A19/A20 or don't apply to this kit's architecture).

**Verified:** new regression test in `useAuth.bootReverify.test.tsx`
(mocked `QuotaExceededError` on `Storage.prototype.setItem`), confirmed red
against the pre-fix code and green after; full `npm run verify` — lint, 210
passed + 2 expected-fail, build, `npm audit --omit=dev` 0 vulnerabilities.

### A23 — Purchase-confirmation banner never warned when storage refused the unlock write — 2026-11-20
*(Revenue Rail; closes R15, filed 2026-11-15 as Meseeks `aca7b14a`)*

Sibling of `our-family-lizard`'s [#170](https://github.com/browningtons/our-family-lizard/pull/170)
(pack/revenue-rail, A-R1 item 3). appkit had no storage-refusal signal at
all, so this is the reference-repo-first version of that fix rather than a
port: new `src/kit/local-save-status.ts` (sticky flag + listener set) and
`src/kit/use-local-save-refused.ts` (`useSyncExternalStore`); `persistence.ts`'s
`save()` marks the signal on its existing silent catch instead of just
swallowing the write; `PurchaseConfirmation.tsx` shows a conditional warning
line when the signal is set.

**Verified:** `npm run lint`, `npm run typecheck`, `npm test` (11 new,
all passing), `npm run test:coverage` (clears the 80/76/81/81 floor),
`npm run build` — all green. See **R15** in the risk register for the
full test list and numbers.

**Left open:** adopters who build their own post-purchase UI (rather than
using `PurchaseConfirmation` as shipped) don't get this warning for free —
`use-local-save-refused.ts` isn't in the public `index.ts` export surface
yet. Not done here to keep this change to the one component that needed
it; export it if/when an adopter asks. Numbered A23, skipping A22 — that
number is already claimed by User Journey's open PR #39 on this same
"## Completed" insertion point; expect a trivial merge conflict here
whichever of the two lands second, not a content collision.

### A24 — `PurchaseConfirmation`'s dismiss button was under the mobile tap-target minimum — 2026-11-25
*(User Journey; same class of gap A12 fixed for `UpgradeModal`, missed here)*

A12 (2026-10-21) bumped `UpgradeModal`'s close button from 32px to the 44px
tap-target minimum because it's a bottom-sheet modal on mobile by default.
`PurchaseConfirmation` — the banner that fires right after a real Stripe
purchase, the buyer's first confirmation the gate actually cleared — had the
same shape of button at `w-7 h-7` (28px), smaller than the one A12 already
fixed, and sits at the very top of the viewport on a fresh mobile load. Not
provably broken (still registers a tap), but a 28px dismiss on the one
screen every paying buyer sees is exactly the near-miss A12 was written to
close everywhere.

Bumped to `w-11 h-11` (44px), with `-mr-2` so the larger hit area doesn't
visually push the icon further from the banner's edge — the same offset
trick A12 used (`top-3`→`top-2`) to keep the icon's visual position stable
while growing its tap area.

**Verified:** `npm run verify` (lint, coverage, build, audit) all green;
203 passed + 2 expected-fail (unchanged), coverage unchanged at the
80/76/82/82 floor. No rendered-pixel assertion added — same precedent as
A12, a code-read + Tailwind-class proof, not a rendered one.

### A22 — The gate itself was unreachable by keyboard — 2026-11-20
*(User Journey; closes half of A21's "Left open" note)*

A21 (below) flagged it in passing while adding coverage, but it had shipped
unnoticed since the kit's first commit: `LockedOverlay` — the overlay every
adopter puts over every premium panel — was a bare `<div onClick>`. No
`role`, no `tabIndex`, no key handler. A keyboard or switch-access user
tabbing through the page skips over it entirely; there is no way to discover
*why* a panel is locked or to open the upgrade modal without a pointer. Once
open, `UpgradeModal` compounded the same failure: no `role="dialog"` /
`aria-modal`, nothing moved focus into it (a screen-reader user stayed on
whatever they were doing before it appeared), Escape did nothing, and
clicking the dimmed backdrop — the one dismissal every user expects a modal
to honor — did nothing either, so a confused tap outside the card just felt
broken.

`LockedOverlay` is now `role="button"` with `tabIndex={0}`, an `aria-label`
matching its visible text, and an `onKeyDown` that treats Enter/Space like a
click (focus ring via `focus-visible:ring-2`). `UpgradeModal`'s card is
`role="dialog" aria-modal="true" aria-labelledby` pointing at its own `<h2>`;
a mount effect focuses the close button and a `keydown` listener closes on
Escape; the backdrop closes on click only when the click target *is* the
backdrop (clicks inside the card no longer bubble into a false close).

**Verified:** `npm run lint`, `npm test` (202 passed, 2 expected-fail,
unchanged), `npm run build` all green. New tests: `LockedOverlay.test.tsx`
drives Enter/Space/Tab via real `KeyboardEvent`s and asserts `tabIndex`/
`aria-label`; `UpgradeModal.test.tsx` asserts the dialog role/labelling,
that `document.activeElement` is the close button on mount, that a real
`Escape` keydown closes it, and that a backdrop click closes while a click
on the card itself does not.

~~**Left open:** no focus trap — Tab still cycles out of the modal into the
page behind it (needs a focus-trap utility or a `<dialog>` element
rewrite, bigger than this visit's scope).~~ Fixed 2026-11-22, A23.
`AdminBar`'s 5-tap-logo admin toggle has the same keyboard-reachability
gap as `LockedOverlay` did; not touched here since it's an internal/admin
surface, not the first-run buyer path — worth a look on condition it's
ever exposed to a non-admin.

### A23 — `UpgradeModal` had no focus trap — 2026-11-22
*(User Journey; closes A22's "Left open" note)*

Tab and Shift+Tab inside the open modal walked focus out into the page
behind it — the buy/restore flow is a dead end for a keyboard-only user
once they tab past the last control. `UpgradeModal`'s existing `keydown`
listener (already there for Escape) now also intercepts `Tab`: at the
last focusable element it wraps to the first, and `Shift+Tab` at the
first wraps to the last, using a live `querySelectorAll` over the
dialog's own `button, a[href], [tabindex]` so it keeps working regardless
of which CTA (Stripe Buy Button vs. Payment Link) is rendered.

**Verified:** `npm run verify` (lint, coverage, build, audit) all green;
203 passed + 2 expected-fail (unchanged), coverage unchanged at the
80/76/81/81 floor (`UpgradeModal.tsx` itself now 93.5/87/100/100). New
test drives real `Tab`/`Shift+Tab` `KeyboardEvent`s and asserts focus
wraps both directions and `preventDefault` fires.

### A22 — Fix `useEntitlement` state lag, close component a11y gaps, migrate `brand-kit`, prep `v1.1.0` — 2026-11-25
*(Closes A21's "Known bug" and "Left open" accessibility items)*

- **Entitlement sync:** Moved `isProReal`/`setIsProReal` into `KitProvider` via
  `EntitlementContext` (`src/kit/context-internal.ts`, `src/kit/context.tsx`),
  with a `lastSavedPro` guard so mount never clobbers a redirect-time write.
  Both `useAuth` and `useEntitlement` now read the same live React state;
  flipped both `it.fails` tests in `src/kit/auth/useEntitlement.test.tsx` to
  passing `it(...)` tests and added a missing-provider check.
- **Accessibility:** Converted `LockedOverlay` from a clickable `div` to a
  native focusable `<button type="button">` with an inset `focus-visible` ring.
  Added `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape-to-close,
  initial focus + restore-on-unmount, and Tab/Shift+Tab trapping (including when
  focus drifts outside the dialog) to `UpgradeModal`.
- **Skill consolidation:** Removed the duplicate `skills/brand-kit/` copy (moved
  to `browningtons/claude-skills` for Claude Code + Codex linking) and pointed
  `README.md` there.
- **Version:** Bumped `package.json` / `package-lock.json` to `1.1.0` (first
  release since `v1.0.0`, 41+ additive/hardening commits ahead).

**Verified:** `npm run lint`, `npm run test:coverage` (205 passed, 0 expected
fail; totals 81.5 / 77.02 / 82.5 / 82.99, floor raised to 81/77/82/82),
`npm run build`, and `npm run build:lib` green. Independent adversarial review
caught two issues (backdrop-click Tab escape in `UpgradeModal`, leaked
`console.error` spy in `useEntitlement.test.tsx`); both fixed and re-verified.

### A21 — Kit components and `useEntitlement` get behavior tests; coverage floor raised — 2026-11-12
*(Meseeks card, worked by an agent session; closes the A17 follow-up's "Left open")*

The five exported kit components and `useEntitlement.ts` sat at 0%, and
adopters copy them as-is. Each now has a `*.test.tsx` beside it, in the
existing `react-dom/client` + `act` style: render, click, assert what the
user sees and which callbacks fire. `UpgradeModal` covers the Buy Button vs
Payment Link choice (empty, `REPLACE_ME` and `buy_btn_DEMO` ids fall back),
UTM attribution into `client_reference_id`, and one `upgrade_shown` per
source. `AdminBar` and `PurchaseConfirmation` are also driven through
`useAuth` the way `App.tsx` wires them. All six files are now 100% on every
metric.

**Verified:** `npm run test:coverage`, 198 passed + 2 expected fail. Totals
went from 70 / 67.6 / 66.37 / 70.28 to 80 / 76.33 / 81.41 / 81.37 (408/510,
271/355, 92/113, 367/451). The floor rose to those numbers rounded down:
80/76/81/81.

**Known bug, not fixed:** `useEntitlement` lags `useAuth` by one write. It
reads `pro` from localStorage during render, but `useAuth` writes it in a
post-commit effect, and on the checkout-redirect mount that effect first
writes back the stale `false`. So in the render where `useAuth` grants Pro, a
nested `useEntitlement()` still says free, and in the render where a refund
revokes it, still says Pro. Nothing re-renders it after. Pinned as two
`it.fails` cases in `useEntitlement.test.tsx`, which fail once it is fixed.
The fix needs entitlement shared through state or context, not one line.

**Left open:** ~~`LockedOverlay` is a clickable `div` (no role, focus or key
handler), so keyboard users cannot trigger it. `UpgradeModal` has no
`role="dialog"`, Escape-to-close or focus handling.~~ Fixed 2026-11-20, A22.
`App.tsx`/`main.tsx` (demo only) are still 0%.

### A20 — CI holds both shipped configs to the trustLine placeholder set — 2026-11-04
*(Meseeks card 2e36717e, filed by Trust Ledger on 2026-10-24 from PR #29;
worked by an interactive session, not a lane run)*

R7/A7 made `kit.config.example.ts`'s refund promise an obvious `REPLACE_ME`
and added the `setKitConfig` console.error guard against both placeholder
strings. The repo's own `kit.config.ts` (the demo `npm run dev` renders) kept
the identical pre-R7 finished-looking promise for seven more weeks, because
the runtime guard only ever logged on a dev run nobody reads; Trust Ledger
fixed the copy by hand in #29 and asked for a build-time check so the next
near-miss fails CI instead.

`PLACEHOLDER_TRUST_LINES` in `src/kit/config.ts` is now exported (as a
`ReadonlySet`, same contents). New `src/kit/trustLinePlaceholders.test.ts`
reads both tracked configs off disk and asserts: the guard set still names
both historical placeholders; `kit.config.ts` contains none of them and still
says "Demo copy only"; `kit.config.example.ts` contains the `REPLACE_ME`
placeholder and never the finished prose. A test rather than a grep step in
`ci.yml` so it runs under `npm run verify` locally and in CI alike, and so a
third placeholder added to the set is checked without touching the workflow.

**Verified:** `npm run verify` green — lint, 150/150 tests, coverage
63.1% statements / 69.8% functions (floor 60/65), build, 0 production
vulnerabilities. Sanity-checked by pasting the pre-R7 prose back into
`kit.config.ts`: the test fails naming the string; reverted.

### A19 — Boot re-verify revoked Pro on a device holding both a session id and a restore email — 2026-11-04
*(Meseeks card 0ce81e8b, filed by Revenue Rail on 2026-10-30 from our-family-lizard#144;
worked by an interactive session, not a lane run)*

`reVerifyPlan` preferred the `cs_...` session id whenever a device held one,
so a device that bought once and later restored a *different* purchase by
email was re-checked against the first purchase only. The moment that first
purchase was refunded, the boot re-verify revoked Pro — even though the
email's purchase was still paid. appkit is the reference kit for this flow
(the header still says "Ported from our-family-lizard#44"), so every adopter
that copied `proReverify.ts` inherited the false-revoke path. Two smaller
gaps from the same OFL fix came along: `.startsWith`/`.trim` on a hand-edited
non-string handle crashed the whole re-verify (OFL A-R1 item 10), and a revoke
answered after a newer unlock had saved its own handle overwrote that unlock
(OFL's `revokeStillApplies`).

`src/kit/auth/proReverify.ts`: `reVerifyPlan` returns `{ kind: 'both' }` when
both handles are on file and guards both handles' types before any string
method; new `applyBothReVerifyOutcome` keeps Pro while *either* side verifies,
revokes only when both affirmatively say no, and fails open on half an answer;
new `revokeStillApplies` + `ProHandles` compare the handles as stored. `useAuth`'s
boot effect fires the GET and the POST together for a `both` plan, combines
them, and drops a revoke whose handles changed while it was out. The
visibility re-check is unchanged (session-only, as before).

**Verified:** `npm run verify` green — lint, 164/164 tests, coverage 67.8%
statements / 78.1% functions (floor 60/65), build, 0 production
vulnerabilities. `proReverify.test.ts` rewrites the one assertion that pinned
the old preference and adds 11 (both-plan, non-string handles, every
`applyBothReVerifyOutcome` combination, `revokeStillApplies`). New
`useAuth.bootReverify.test.tsx` (6) renders the hook with both handles and
checks the two requests go out together, Pro survives a refunded session while
the restore verifies, revokes only when both fail, fails open on a 5xx or a
thrown fetch, and drops a revoke after a newer session id was saved.

**Left open:** the visibility re-check still asks the session id only; a
restored-only device is re-checked on boot but not on refocus. OFL folded both
into one `runReVerify`; worth the same here on a later Revenue Rail visit.

### A17 follow-up — coverage gate now scores every shipped file, not just imported ones — 2026-11-03
*(Launch Shield; closes A17's own "Left open" gap, two days later)*

A17 (below) measured the baseline with vitest's default per-file v8 report,
which only lists a file if some test imports it — it said so itself in "Left
open": `src/kit/components/*.tsx`, `App.tsx`/`main.tsx`, `useEntitlement.ts`
never showed up, so the true "every shipped file" number was unmeasured and
"likely lower than 63%." It was. `coverage.include` is `src/**/*.{ts,tsx}`
and `api/**/*.ts` (extensions in the glob; Vitest 4 removed `coverage.all`
and `coverage.extensions`), with `**/*.d.ts` excluded so `src/stripe.d.ts`
is not treated as a source file. Test files stay out via Vitest's built-in
rule that appends `test.include` to `coverage.exclude`. The v8 provider then
scores every matched shipped file whether a test touches it or not.

Five exported kit components report 0%: `AdminBar.tsx`, `LockedOverlay.tsx`,
`ProBadge.tsx`, `PurchaseConfirmation.tsx`, `UpgradeModal.tsx` (shipped kit,
not demo-only), plus `useEntitlement.ts`, the demo's `App.tsx`, and
`main.tsx`. The floor stays at main's `55/54/52/55` (this branch had proposed
`56/54/51/55` against a run that also excluded `src/main.tsx`; functions 51
is below main, and the merged report still clears 52, so the floor was not
lowered).

**Verified:** `npx vitest run --coverage` on the merged tree — 171/171 tests,
70% statements / 67.6% branches / 66.37% functions / 70.28% lines
(357/510, 240/355, 75/113, 317/451), above the floor.

**Left open:** the five zero-coverage kit components and `useEntitlement.ts`
still have no tests — the gate now sees them and holds the line at the real
number, but closing the gap itself (writing tests for those files) is
separate, larger work, not done in this visit.

### A17 — No coverage floor; `@vitest/coverage-v8` installed but never wired to a gate — 2026-11-01
*(Launch Shield; promotes `debt-snowball-dolphin`'s coverage-threshold pattern into the reference kit)*

`@vitest/coverage-v8` sat in `devDependencies` unused — no `vitest.config`
coverage block, no `test:coverage` script, no CI step, so a coverage
collapse on any file would land silently. As the reference kit, that gap
ships forward to every adopter the same way an unguarded dependency or
build flake would. Measured baseline before any new tests: 63.11%
statements, 62.67% branches, 69.76% functions, 63.61% lines (`npx vitest
run --coverage`, default per-file scope — see "Left open" below).

`vite.config.ts`'s `defineConfig` import moved from `vite` to `vitest/config`
(needed for the `test` key to type-check under `tsc -b`) and gained a
`test.coverage.thresholds` block set a few points under the measured
baseline — a floor, not a pin: `statements: 60, branches: 60, functions: 65,
lines: 60`. New `test:coverage` script (`vitest run --coverage`); `verify`
and `.github/workflows/ci.yml` both call it in place of the old bare `test`
step, so the local gate and CI can't drift apart. `coverage/` added to
`.gitignore`.

**Verified:** `npm run verify` green end to end (lint, 147/147 tests +
coverage report, build, 0 production vulnerabilities). Threshold mechanism
sanity-checked by temporarily setting `statements: 95` — failed with `ERROR:
Coverage for statements (63.11%) does not meet global threshold (95%)` — then
reverted to 60.

**Follow-up closed 2026-11-03:** `coverage.all` not surfacing untested UI
was a Vitest 4 behavior change, not a missing `all: true`. Vitest 4.1.8 removed `coverage.all` and
`coverage.extensions` ([vitest#7837](https://github.com/vitest-dev/vitest/pull/7837)).
`@vitest/coverage-v8` adds untested files only when `coverage.include` is
set, and only files that glob matches — with no `include`, the report stays
limited to files a test imports, so `src/kit/components/*.tsx`, `App.tsx`,
`main.tsx`, and `useEntitlement.ts` never entered the denominator. Setting
`all: true` does nothing; the option is gone from `CoverageOptions`.

`coverage.include` is now `src/**/*.{ts,tsx}` plus `api/**/*.ts` (extensions
in the glob, since `coverage.extensions` is gone too), with `**/*.d.ts`
excluded so `src/stripe.d.ts` is not treated as a source file. Test files
stay out via Vitest's built-in rule that appends `test.include` to
`coverage.exclude`. Reproduced before the change: 63.11/62.67/69.76/63.61,
no component files in the table. After: those files report 0%, and the
all-files baseline is 58.99% statements, 57% branches, 56.31% functions,
58.9% lines (282/478, 183/321, 58/103, 248/421). The floor moved with that
baseline, still a few points under: 55/54/52/55. Remeasured on this tree
with those same include globs: 70% / 67.6% / 66.37% / 70.28%
(357/510, 240/355, 75/113, 317/451). The floor stays 55/54/52/55.

### A18 — Stop acking the webhook 200 when the entitlement/refund write actually failed — 2026-10-30
*(Revenue Rail; closes R13 (High))*

`api/stripe-webhook.ts`'s three event cases awaited `recordEntitlement`/
`revokeByPaymentIntent` and ignored the boolean they return. Both functions
swallow their own Supabase error by design (correct for their other caller,
`verify-purchase.ts`'s best-effort confirmation write) — but the webhook has
no buyer-facing response to protect, so a `false` there should mean "ack
failure, let Stripe retry," not "ack success anyway." A write failure during
`checkout.session.completed` meant a real buyer silently never got Pro; during
`charge.refunded`/`charge.dispute.closed` (lost) it meant a refunded/charged-
back buyer silently kept Pro — both forever, with Stripe's dashboard showing a
clean delivery and no retry ever firing.

Each case now throws when its write call returns `false`; the existing outer
`catch` already 500s and logs for exactly this reason ("the handler is
idempotent... Stripe retries"), so no new error-handling path was needed —
just wiring the existing one up to the return value it was dropping.

**Verified:** new `api/webhook-write-failure.test.ts` (4 tests) — a mocked
Supabase write failure 500s for `checkout.session.completed`, `charge.refunded`,
and `charge.dispute.closed`; confirmed red against the pre-fix handler (3 of 4
failed `expected 200 to be 500` with the fix reverted); a successful write
still acks 200/handled (no regression). `npm run verify` green (lint, 151/151
tests, build, 0 production vulnerabilities); `npm run build:lib` green. Not
verified against live/test Stripe (pack safety line).

**Follow-up filed:** check `our-family-lizard` and `snowball-penguin`'s own
Stripe webhooks for the same ignored-return-value shape.

### A12 — `UpgradeModal`'s close button and restore link are under the mobile tap-target minimum — 2026-10-21
*(User Journey)*

`UpgradeModal.tsx`'s close button was `w-8 h-8` (32px) and the "Already
purchased? Restore" link was `text-[11px]` with no padding — both below the
~44px minimum tap target Apple/Google guidance recommends, on a modal
rendered `items-end` (bottom sheet) on mobile by default. Neither was
provably broken (both still registered a tap), but a 32px target on a
bottom-sheet close button is exactly the kind of near-miss a thumb fumbles
on a real device, and this kit is what every adopter copies verbatim.

Close button bumped to `w-11 h-11` (44px; nudged from `top-3 right-3` to
`top-2 right-2` so its visual position against the header stays put) and
the restore link wrapped in `min-h-[44px] inline-flex items-center
justify-center px-3` so its hit area meets the minimum without changing its
text size or underline styling.

**Verified:** `npm run lint` clean, `npm run build` clean, `npm test`
129/129 passing (no existing test asserts tap-target size, so this is a
code-read + Tailwind-class proof, not a rendered-pixel one).

### A13 — Retry the dependency-audit gate against npm's classic-audit-endpoint 400s — 2026-09-30
*(Launch Shield; ports [deseret-xeriscaping#42](https://github.com/browningtons/deseret-xeriscaping/pull/42))*

npm's classic audit endpoint (`POST /-/npm/v1/security/audits/quick`) is in
its retirement window and intermittently returns a bare `400` unrelated to
any real finding — it took out `deseret-xeriscaping`'s and
`debt-snowball-dolphin`'s scheduled `Dependency audit` runs two days running
(2026-09-19, 2026-09-20), both times against a lockfile that audited clean
moments later. appkit hasn't hit it yet (15 straight green scheduled runs
through 09-29), but it calls the same endpoint on the same schedule, so it's
one flaky day away from the same false red — and as the reference kit, a
false-red audit gate here is a false-red gate every adopter inherits.
`deseret-xeriscaping#42`'s own summary named appkit as one of the repos to
opportunistically port this to.

`scripts/audit-retry.mjs` wraps `npm audit --omit=dev --audit-level=low`
(appkit's existing threshold, unchanged) with up to 3 attempts (5s/15s
backoff); `audit:deps` now calls it instead of running the bare command. A
real vulnerability is deterministic and fails every attempt, so retrying
can't mask one — only transient registry errors resolve.

**Verified:** `npm run audit:deps` — 0 vulnerabilities, exits 0 (happy path
unaffected). Standalone always-fails harness — still exits 1 after 3
attempts (a real finding still fails the gate). Standalone
fails-once-then-succeeds harness — exits 0 on attempt 2 (recovers from a
transient failure). `npm run verify` green end to end (lint, 80/80 tests,
build, audit:deps).

### A1 — Unlock Pro on promo / $0 (`no_payment_required`) checkout — 2026-07-24
*(Revenue Rail; [PR #4](https://github.com/browningtons/appkit/pull/4))*

Closes **R1 (High)**. Stripe returns `payment_status: 'no_payment_required'`
(not `'paid'`) for a $0 total — a 100%-off coupon or a free/intro price — and
four gates rejected such a session, so a legitimate promo buyer completed
checkout and got no Pro access. New shared `sessionIsSettled(status)` helper
in `api/_lib.ts` (`'paid' || 'no_payment_required'`), substituted at all four
gates (`entitlementFromSession`, the GET confirmation, and both POST restore
branches). Refund revocation deliberately untouched — a settled $0 session is
entitled, a refunded one is still revoked. 2 new tests in `api/_lib.test.ts`;
suite green (48/48, `tsc -b` clean). Ported from
[our-family-lizard#25](https://github.com/browningtons/our-family-lizard/pull/25);
`debt-snowball-ant` audited same day and already clean. appkit was the last
carrier, and as the reference kit would have shipped the bug to every future
adopter. This entry was missing from this file entirely — [docs/launch-risk-register.md](launch-risk-register.md)
had the closure (R1) but nothing here pointed at it, the same gap the A6
reconciliation note below (2026-08-13) already flagged for a different item.

### A7 — Make the shipped `trustLine` an obvious placeholder — 2026-09-04
*(Trust Ledger; closes R7)*

`kit.config.example.ts` → `upgrade.trustLine` shipped *"Secure payment via
Stripe. 30-day refund, no questions asked. No account. No recurring
charges."* as finished-looking copy while every neighbouring field shouted
`REPLACE_ME` — a binding refund promise an adopter never chose, running
ahead of what the kit does (R2/R3 both still open). Now reads
`'REPLACE_ME: your refund and billing promise (e.g. ...)'`, matching the
`pk_live_REPLACE_ME` convention, plus a comment pointing at R2/R3 so an
adopter who does fill it in knows "no questions asked" isn't true yet.
`npm run lint` / `npm run build` verified green.

**Left the stronger fix for Launch Shield, `[→ launch-shield]`.** This
file's own "supporting bet" on A7 scoped a build-time or kit-init check
that fails/warns if `trustLine` still equals the shipped string —
brittle-but-loud beats silent-but-flexible for a legal string, and it's a
code-behavior guard rather than a copy fix. Filed rather than built here to
keep this change to the one thing it's for.

### A7 follow-up — kit-init warns if `trustLine` is still a shipped placeholder — 2026-09-04
*(Launch Shield; claims a `[→ launch-shield]` handoff filed by Trust Ledger against
this repo, same day, for a copy-only fix to A7/R7)*

Trust Ledger's same-day pass (PR #16, open as of this writing) makes
`kit.config.example.ts`'s `upgrade.trustLine` an obvious `REPLACE_ME:`
placeholder instead of finished-looking prose, and filed the stronger,
code-behavior half of the fix here: a build-time or kit-init check that
fails/warns if `trustLine` still equals the shipped string. Implemented as a
runtime check in `src/kit/config.ts#setKitConfig`, not a build-time check —
`KitProvider` calls `setKitConfig` on every mount in every consuming app
regardless of that app's own build tooling, so it's the one place guaranteed
to run for every adopter. If `upgrade.trustLine` still equals either shipped
placeholder — the pre-A7 prose currently on `main`, or the post-A7
`REPLACE_ME:` string on #16 — `console.error`s a loud, specific message.
Matching both keeps the check correct regardless of which PR merges first.
Both real adopters (`our-family-lizard`, `debt-snowball-ant`) and the demo
(`kit.config.ts`) already ship a real `trustLine`, so this fires for nobody
today — it only catches the next adopter who copies the example and skips
that field. 4 new tests in `src/kit/config.test.ts` (fires on each
placeholder variant, silent once replaced, config still gets set either
way). `npm run verify` green (lint, 63 tests, build, 0 audit findings).

### A3 — Make client-mode restore refund-aware — 2026-09-13
*(Revenue Rail)*

Closes **R2 (Medium)**. `verify-purchase.ts` POST's Stripe-scan restore
branches (client mode — no Supabase) matched any settled session with a
matching line item and never checked whether the underlying charge was later
refunded, so a refunded buyer could restore Pro indefinitely; server mode was
already safe (the `refunded` row status handles it). Both scan branches (the
Customer-search fast path and the guest-checkout fallback) now expand
`payment_intent.latest_charge` and reject a hit via a new
`sessionRefundedInFull(session)` helper in `api/_lib.ts`, reusing the same
`isFullRefund()` full-refund-only semantics R3/R9 already established (a
partial refund still restores). 6 new tests in `api/_lib.test.ts`. `npm run
verify` green (lint, 72/72 tests, build, 0 audit findings). Not verified
against live/test Stripe (pack safety line). Dispute/chargeback status is out
of scope here (same original-scope boundary R2 always had) — `our-family-lizard`
has the identical live-refund-check gap plus the still-open dispute gap
(Meseeks `d74f9104`, 2026-09-02) and should get both in the same visit.

### A10 — Revoke Pro on a lost chargeback — 2026-09-06
*(Revenue Rail)*

Closes **R9 (Medium)**. `stripe-webhook.ts` handled `charge.refunded` but had
no case for `charge.dispute.closed` — a lost chargeback pulls the same money
back as a refund, but the entitlements row never flipped, so a buyer who won
a dispute kept Pro forever. New case revokes only on `dispute.status ===
'lost'` (won / still-open disputes leave the charge intact); dispute events
carry `charge` as a bare id, so it's fetched via `stripe.charges.retrieve()`
first. Factored the existing inline payment-intent extraction out of
`charge.refunded` into a shared `paymentIntentIdFromCharge()` in `api/_lib.ts`
so both cases use it. Ported from `debt-snowball-ant`
([#147](https://github.com/browningtons/debt-snowball-ant/pull/147)), which
closed the identical gap first — appkit was the last carrier, so this
propagates the fix to every future adopter. 3 new tests in `api/_lib.test.ts`.
`npm run verify` green (lint, 66/66 tests, build, 0 audit findings). Not
verified against live/test Stripe (pack safety line); the webhook destination
still needs `charge.dispute.closed` subscribed before Stripe delivers it.
`our-family-lizard` still has the same-shaped gap (no webhook; its live
refund check also only reads `charge.refunded`) — filed to Meseeks as a
follow-up rather than fixed here.

### A2 — Don't revoke Pro on a partial refund — 2026-09-04
*(Revenue Rail)*

Closes **R3 (Medium)**. `stripe-webhook.ts`'s `charge.refunded` case called
`revokeByPaymentIntent` unconditionally — that event fires on partial refunds
too, so a $1 partial refund on a $50 Pro purchase flipped the entitlement row
to `refunded` and revoked all access, same as a full refund. New
`isFullRefund(charge)` in `api/_lib.ts` requires **both** `charge.refunded ===
true` and `amount_refunded >= amount` to agree the refund is complete before
the webhook revokes; the handler now `break`s out on a partial refund and
leaves the entitlement untouched. 4 new tests in `api/_lib.test.ts` (partial
refund → false, full refund → true, amount reaches total but the `refunded`
flag hasn't caught up → false, no refund → false). `npm run verify` green
(lint, 67/67 tests, build). `charge.dispute.created`/chargeback handling
(mentioned in R3's original text) is out of scope for this change — filed to
Meseeks as a follow-up, and `debt-snowball-ant` already closed the chargeback
half in [#147](https://github.com/browningtons/debt-snowball-ant/pull/147)
(`charge.dispute.closed` revokes Pro), so appkit is the one adopter still
missing it.

### A8 CI flips to `npm ci` — 2026-08-25
*(Applied by hand exactly as the A8 entry asked — no re-diagnosis.)*

Paul decided **keep the audit + fix properly** on the 4×-failed escalation card
(the audit was green three scheduled runs straight after the 8/22 lockfile
repair, #14). The one-line flip (`npm install` → `npm ci` in
`.github/workflows/ci.yml`) landed from a session running with Paul's own
credentials, which carry the `workflow` scope the lane token lacks — the
scope gap itself is still tracked in Meseeks as the PAT follow-up. With this,
lockfile bit-rot fails CI on the offending push instead of waiting for the
quiet repo's scheduled audit to notice.

### R8 lockfile re-repair (bit-rot recurrence) — 2026-08-16
*(Launch Shield; second Launch Shield visit to this repo)*

Landed the unmerged PR #8 (open 13 days) carrying A5/R8. Verifying it first
surfaced that `npm ci` had broken **again** in the interim — a *different*
optional-platform subtree this time (`@rolldown/binding-wasm32-wasi`'s
`@emnapi/*` deps, missing `1.11.3`) — the same bit-rot class recurring within
two weeks, and exactly the scenario A8 exists to catch on push instead of
waiting for a quiet repo's schedule. Regenerated with
`npm install --package-lock-only --ignore-scripts`; diff is additive
(`@emnapi/core`/`@emnapi/runtime` restored) plus benign `peer` flag
normalization from a newer local npm, nothing removed. Verified: `npm ci`
now succeeds; `npm run verify` green (36/36 tests, clean lint, clean build);
`npm run audit:deps` 0 production vulnerabilities.

### A5 — `npm run verify` alias + dependency-audit gate, on push *and* on a clock — 2026-08-02
*(Launch Shield; first Launch Shield visit to this repo)*

CI ran lint/test/build and **nothing audited dependencies** — appkit had no
`npm audit` anywhere, and no `verify` alias despite the canonical operating loop
assuming one. Shipped:

- `audit:deps` = `npm audit --omit=dev --audit-level=low`, and
  `verify` = `lint && test && build && audit:deps`, in `package.json`.
- CI calls `npm run audit:deps` (not an inline command) so it cannot drift.
- New `.github/workflows/dependency-audit.yml` runs the same script daily at
  14:00 UTC with `workflow_dispatch`, installing via `npm ci`.
- `ADOPTING.md` gained a **Carry the audit gate** section, because appkit's
  production dependencies become the adopter's production dependencies.

**Why the scheduled half is the point.** A push-triggered audit only catches
advisories published at the moment someone pushes, and appkit is the portfolio's
quietest repo *by design* — nine days passed between #5 and #7. A finished
reference kit is exactly the repo that stops getting pushes, and its four
production deps (`stripe`, `@supabase/supabase-js`, `@vercel/analytics`,
`lucide-react`) are inherited by every adopter, so one advisory here lands in all
of them at once. This is the third ring repo in a row found with no audit gate —
after `finance-app` (2026-08-01), where adding the gate immediately surfaced an
unauthenticated RCE, and `golden-data-app` (2026-08-02, 10 advisories → 3).

**Writing the scheduled workflow is what found the broken lockfile.** It installs
with `npm ci`, so the gate had to be tried — and `npm ci` **failed on `main`**,
on every platform, not just Linux: `lock file's @emnapi/wasi-threads@1.2.2 does
not satisfy @emnapi/wasi-threads@1.2.3`. The nested
`@tailwindcss/oxide-wasm32-wasi/node_modules/@emnapi/*` subtree had been pruned
out of the lockfile (the macOS-prunes-emnapi failure the portfolio has hit
before), leaving it inconsistent with itself. **Anyone cloning the reference kit
and running `npm ci` — the documented way to install it — got an error, and CI
never noticed because CI runs `npm install`, which silently re-resolves.** Fixed
here by regenerating: purely additive, 6 entries restored, **nothing removed**,
all five `@tailwindcss/oxide-linux-*` binaries still present. See R8.

**Verified, both directions:** `npm run verify` green end to end — lint clean,
36/36 tests, build OK, **0 production vulnerabilities**. `npm ci` exits 0 against
the committed lockfile after the repair (it exited **1** before). And the gate
can actually fail: the identical command without `--omit=dev` exits **1** against
the 15 dev-tree advisories. A gate that cannot go red proves nothing.

**Method note for the next wolf:** the first reading of that `npm ci` was a false
green, because it was run as `npm ci | tail` — the pipeline returns *tail's*
exit status, so a failing install reported success. This is the same shadowing
bug that lost a wolf's `git push` on 2026-07-31. **Never read an exit code
through a pipe.**

**Deliberately not fixed:** those 15 dev advisories (1 critical `tar`, 10 high)
all trace to `@vercel/node`, whose only offered "fix" is a **major downgrade**
to 4.0.0. They are build-time only and reach no adopter. Ported from
[debt-snowball-ant#139](https://github.com/browningtons/debt-snowball-ant/pull/139).

### A6 — Make `serverModeEnabled()` and the webhook agree — 2026-08-02
*(Revenue Rail; [PR #7](https://github.com/browningtons/appkit/pull/7))*

Closed **R6 (High)**. `serverModeEnabled()` now requires all three server-mode
vars (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_WEBHOOK_SECRET`);
two of three leaves server mode off so `verify-purchase` falls through to the
Stripe scan instead of trusting an always-empty `entitlements` table. New
`serverModePartiallyConfigured()` makes the webhook 500 (Stripe retries and
surfaces it) on a half-configured server-mode app, vs. a quiet 200 for a
plain client-mode one. 14 new tests across all eight var combinations.

This entry was reconciled into Completed on **2026-08-13** (Revenue Rail) —
the fix landed 11 days earlier and [docs/pack-ledger.md](https://github.com/browningtons/mission-control/blob/main/docs/pack-ledger.md)
already recorded the closure, but this repo's own backlog and risk register
still listed A6/R6 as open `[→ revenue-rail]`, which would have wasted the
next wolf's pick. See the same fix in
[docs/launch-risk-register.md](launch-risk-register.md) `## Closed`.

### A8 — Boot re-verify so a refund revokes on-device — 2026-08-12
*(closes R8 (High); ports our-family-lizard#44)*

`src/kit/auth/useAuth.ts` had no boot re-verify at all — cached Pro was
permanent on the device by every route, so a refund never revoked it there.
This was the root of the re-verifiers `our-family-lizard` (R15) and
`debt-snowball-ant` each hand-built independently, and as the reference kit it
shipped the gap to every future adopter.

Added `src/kit/auth/proReverify.ts` (pure policy: 24h throttle, session-id ▸
restore-email handle preference, affirmative-only response mapper) +
`proReverify.test.ts` (20 tests). `useAuth` now runs a mount-only, throttled
boot re-verify against `/api/verify-purchase` (GET by session id, POST by stored
email); it **revokes only on a 2xx `{verified:false}`** and **fails OPEN** on
429/5xx/network so a flaky backend never strips a paying buyer. Restore stores
the email handle; both unlock paths seed `pro_last_verified_at`. The handle-less
`#pro=1` path stays unlocked by design (documented).

**Verified:** `npm run lint && npm test && npm run build` green; 56/56 tests
across 3 files. Fixed a broken `npm ci` en route (hoisted `@emnapi/wasi-threads`
`1.2.2` → `1.2.3` to match `oxide-wasm32-wasi@4.2.4`'s bundle; surgical, no
whole-lock regen). **Blast-radius follow-up:** file Meseeks checks that
`our-family-lizard` and `debt-snowball-ant` match this kit shape (they should —
this was ported *from* their fixes).

### ~~A8~~ CLOSED 2026-09-23 — promoted to a shared kit component (see Completed)

### ~~A5~~ CLOSED 2026-08-02 — `npm run verify` alias + dependency-audit gate already shipped (see Completed below; this was a stale duplicate of the same item, never removed when it closed)

## Completed

### A16 — Production refuses a Stripe key from the wrong mode at load — 2026-10-21
*(agent queue, interactive session; closes R12 (Medium))*

golden-data-app's PR #288 closed the Payment-Link half of this class
(`assertLiveStripeUrl()` fails the build on a `buy.stripe.com/test_…` link).
The three repos that run server-side Stripe had no counterpart: here,
`api/verify-purchase.ts` and `api/stripe-webhook.ts` read
`STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` raw, `new Stripe(secret)`
accepts any string, and nothing read `VERCEL_ENV`. A pasted `sk_test_…` in
Production fails only in the buyer's hands ("no purchase found" for every
real purchase).

Added `api/_stripe-mode.ts` (`stripeKeyProblem`, `assertLiveStripeKeys`),
called at module load by both routes: under `VERCEL_ENV === 'production'` a
secret key that is not `sk_live_`/`rk_live_`, or a webhook secret that is
not `whsec_`, throws at cold start with an error that names the variable
and the shape, never the value. Unset keys and every non-production
environment pass. One line in `.env.example` says so. Adopters get it
through the kit's `verify-purchase` / `stripe-webhook` exports; the same
guard goes to `our-family-lizard` and `snowball-penguin` in their own PRs.

**Verified:** `api/_stripe-mode.test.ts` (11 tests, incl. each route's
import rejecting under production + `sk_test_x` and resolving under
`sk_live_x`); `npm run verify` green (lint, 147/147 tests, build, 0
production vulnerabilities); `npm run build:lib` green; the built
`dist/verify-purchase.js` throws under production + a test key and loads
under a live key or in preview. Not verified against a real Vercel deploy
(pack safety line).

### A15 — Close the console/process alias escapes in the `api/` logging guard — 2026-10-21
*(interactive session, agent queue; ports `our-family-lizard` #144, the rest of its A-LG1)*

A13's `no-console` / `no-restricted-properties` only match the literal
`console.*` / `process.*` member expression, so `const c = console`,
`const { error } = console`, `globalThis.console`, `globalThis.process` and
`import { stderr } from 'node:process'` wrote past them. `eslint.config.js`'s
`api/` block now carries the same `no-restricted-syntax` rule as lizard's.
The referral-fixture half of #144 (`metadata.source_session_id`, the
concurrent-click retry log assertion) has no counterpart here — appkit has no
promotion-code flow — and was not ported.

**Verified:** 7 new cases in `api/logging-guard.test.ts` pin each alias
shape to `no-restricted-syntax`; exactly those 7 go red with the rule
removed. `npm run verify` green (lint, 136/136 tests, build, 0 production
vulnerabilities). Known gaps, as in lizard: a second alias of `globalThis`
itself and `console[method]` still get past.

### A14 — Guest restore-by-email scan no longer short-circuits on a different product's session — 2026-10-07
*(Revenue Rail; closes R11 (High))*

The guest-checkout fallback scan in `api/verify-purchase.ts` POST picked the
first settled session matching the restore email via `.find()`, account-wide
— not scoped to this app's price/product. On a Stripe account shared across
products (the norm in this portfolio), a more recent settled session for a
*different* product under the same email made the scan return
`verified: false` immediately, without ever reaching the buyer's real,
older Pro purchase. Both real adopters had already hit and fixed this
independently (`debt-snowball-ant`'s scan explicitly guards against it;
`our-family-lizard` filters by email server-side and loops every match) —
appkit, the reference kit every new adopter copies, was the one carrier
still shipping it.

Changed `.find()` to filter every settled email-matching candidate per page,
check each one's line items before accepting, and only report "not found"
after exhausting all pages with no Pro match.

**Verified:** new `api/restore-cross-product.test.ts` (2 tests) — confirmed
red against the pre-fix code by reverting the change and re-running. `npm
run verify` green (lint, 129/129 tests, build, 0 production
vulnerabilities); `npm run build:lib` green. Not verified against
live/test-mode Stripe (pack safety line).

### A13 — Keep Checkout Session ids out of Vercel logs — 2026-10-05
*(interactive session, Meseeks `bc752ae3`)*

Closes **R10 (Medium)**. Ported `our-family-lizard`'s redacting logger and
lint guard (its R18 / A-LG1) into the reference kit. New `api/_log.ts`:
`log.error/warn/info` take flat fields only and cut any `cs_live_`/`cs_test_`
id out of the event, keys and text values; `errorLogFields(err)` flattens a
caught error to Stripe's diagnosis without `raw`, `headers`, a signature
error's `payload` or a database error's `details`. Routed all seven `api/`
log sites through it (`verify-purchase.ts` catch-all; `stripe-webhook.ts`
half-config, signature-failure and handler-error lines; the three `_lib.ts`
Supabase error lines). `eslint.config.js` now refuses `console.*` and
`process.stdout/stderr/emitWarning` in `api/` outside `_log.ts`, with
`noInlineConfig`.

**Verified:** 3 new test files (`api/_log.test.ts`,
`api/logging-guard.test.ts`, `api/session-id-logs.test.ts`); the four
route-level tests were red against the pre-fix routes. `npm run verify`
green (lint clean, 127/127 tests, build, 0 production vulnerabilities);
`npm run build:lib` green. Not verified against live/test-mode Stripe (pack
safety line). **Follow-up:** adopters' own `api/` code needs the same guard —
`our-family-lizard` has it; `debt-snowball-ant` gets it in its own PR.

### A11 — `handleRestore` silently did nothing on a mistyped email — 2026-09-25
*(User Journey)*

`useAuth.ts#handleRestore` (`api`-backed restore-by-email, shipped to every
adopter, not just the demo) collected the email via `window.prompt()` and
`return`ed with zero feedback whenever the text didn't contain `@` — the only
branch in the function that showed nothing, while success, no-match, and
network-error all call `alert()`. A first-time buyer restoring on a new
device who fat-fingered the address on their Stripe receipt saw "Restore" do
nothing and had no way to know it was their typo rather than a real
"no purchase found" — the double dead-end this pack's found before elsewhere
(a tap that produces no visible result is indistinguishable from broken).

Split the three prompt outcomes explicitly: cancel (`null`) and a blank
submission stay silent (expected — no result nagging on cancel), but a
non-empty value without `@` now `alert()`s "That doesn't look like an email
address..." before ever reaching the network, matching the tone of the other
three outcomes already in this function. No behavior change to the two
existing feedback paths.

**Verified:** 4 new tests in `src/kit/auth/useAuth.restore.test.tsx`
(no-`@`-alerts-and-skips-fetch, cancel-stays-silent, blank-stays-silent,
valid-trimmed-email-still-restores) — `handleRestore` had no prior test
coverage at all. `npm run verify` green (lint clean, 80/80 tests, build, 0
production vulnerabilities); `npm run build:lib` unaffected (no export
surface change).

### A8 — Promote the purchase-celebration banner from demo to a shared kit component — 2026-09-23
*(User Journey; closes the gap A9 (2026-08-13) left open)*

A9 wired `justPurchased`/`dismissJustPurchased` into the celebration banner,
but only inside `src/App.tsx` — the one file this repo's own top-of-file
comment tells every real adopter to "replace entirely," leaving `src/kit/`
alone. That meant A9's fix never reached a real adopter: anyone following the
documented convention deletes the banner along with the rest of the demo and
is back to A9's original bug, silently.

Extracted the banner as-is into `src/kit/components/PurchaseConfirmation.tsx`
(reads `app.name` via `useKitConfig()`, takes `onDismiss`, same pattern as
`LockedOverlay`), exported it from `src/kit/index.ts` alongside
`UpgradeModal`/`LockedOverlay`/`ProBadge`/`AdminBar`, and swapped the demo to
`<PurchaseConfirmation onDismiss={auth.dismissJustPurchased} />`. No behavior
change — same markup, same copy, same trigger — only which file owns it.

**Verified:** `npm run verify` green (lint clean, 76/76 tests, build, 0
production vulnerabilities) and `npm run build:lib` — `dist/index.js` /
`dist/index.d.ts` both now export `PurchaseConfirmation`, confirmed by grep
against the built output, not assumed from the source export line.

### A9 — Render the post-purchase celebration in the reference demo — 2026-08-13
*(User Journey; [PR #10](https://github.com/browningtons/appkit/pull/10))*

`useAuth()` has returned `justPurchased`/`dismissJustPurchased` since the kit's
first cut, documented in its own JSDoc as existing "to show a celebration
banner once after a successful Stripe redirect" — but `src/App.tsx`, the demo
that claims to "exercise every kit primitive end to end," never rendered it. A
first-time buyer on a fresh, unmodified appkit app completed checkout and got
no confirmation beyond a small `ProBadge` appearing in the header.

Traced the gate-friction journey (fresh load → premium gate → `UpgradeModal` →
simulated Stripe redirect) and found the state was computed and returned but
had zero consumers anywhere in the repo (`grep -rn justPurchased src/` outside
`useAuth.ts` was empty). Downstream, `our-family-lizard` and
`debt-snowball-dolphin` each independently hand-built the same banner —
confirming this is a real, recurring gap, not a hypothetical one.

Wired it into the demo with a small dismissible emerald confirmation bar,
matching the pattern both downstream apps converged on. Demo-only change; no
`src/kit/` primitives, entitlement logic, or Stripe/webhook code touched.
Verified: `npm run lint` clean, `npm test` 36/36, `npm run build` succeeds.
Seeds **A8** (promote this to a proper shared kit component, not just a demo
fix) for a future visit.

### A4 — Add `.env.example` + test/live key-hygiene note — 2026-07-31
*(Trust Ledger; closes R5, and turned up R6/A7 on the way)*

Revenue Rail seeded this and offered it to Trust Ledger explicitly — env docs
and key hygiene are its lane. Claimed and shipped.

`.env.example` now covers all six variables the API routes read, split into
required (client mode) and optional (server mode), with the R6 trap boxed at
the top of the server-mode block, the service-role-key warning, and a
test-vs-live "keep whole sets together" rule. `ADOPTING.md` §4 links to it and
gained a note that the kit reads **no** `VITE_` variable — client values live
in `kit.config.ts`, which is public by design.

**Verified both directions:** the six names in the manifest are exactly the six
`process.env` reads under `api/` — nothing documented that isn't read, nothing
read that isn't documented — and `.env.example` is not gitignored, so adopters
receive it. Re-run that comparison when adding a variable; a mismatch reopens
R5.

Writing the manifest is what exposed R6: documenting "these three turn on
server mode" forced a read of `serverModeEnabled()`, which checks two.

## Radical bets

_(Learning Loop wolf, weekly Pathfinder pass — proposals for Paul to select,_
_NOT auto-build. 2026-08-13, W33, lens = First-principles: rebuilt today,_
_what would you refuse to carry over?)_

**The bet: kill client-only mode, or demote it to an explicitly unsupported
fallback — every real adopter runs server mode, and the client/server split is
the single recurring source of this repo's entitlement bugs.** R1 (promo
checkout didn't unlock), R2 (client-mode restore isn't refund-aware — A3 is
still open and explicitly considers "just document the gap" an acceptable
fix), and R6 (server mode silently half-enabled, buyers told "no purchase
found") are three different symptoms of the same cause: two independent code
paths that have to agree on what "entitled" means, checked against Stripe
directly in one and against a mirrored Supabase table in the other. Both
repos that actually ship on this kit — `our-family-lizard` and
`debt-snowball-ant` — configure server mode. Client-only mode exists because
the kit was designed to work without a backend; that constraint stopped being
real the moment Supabase became a first-class kit dependency for auth. Why
now: A6 just closed (`#7`, requiring all three server-mode vars) by adding a
*third* rule to keep the two paths agreeing, which is treating the symptom
again — the bug class won't stop producing R-numbers until the two paths
become one. **Smallest slice: not a deletion.** Grep both adopters'
`kit.config` for 100% server-mode usage (data, not assumption), then change
nothing except the default: `serverModeEnabled() === false` starts emitting a
loud console/build-time warning ("client-only mode is unsupported — refund
and restore correctness are not guaranteed") instead of silently behaving as
a first-class mode. That alone converts three future silent-entitlement bugs
into one loud one, without breaking a hypothetical serverless adopter who
doesn't exist yet. **Risk:** ADOPTING.md currently sells client-only mode as
a legitimate zero-backend option; demoting it is a documented capability
regression for a kit whose whole pitch is "adopt in an afternoon," so this is
Paul's call on positioning, not just code.

**Supporting bet: the placeholder legal copy (A7) should fail the build, not
just look different.** `kit.config.example.ts` ships *"30-day refund, no
questions asked"* as production-ready `trustLine` copy while every
neighbouring field shouts `REPLACE_ME` — A7 proposes making it "an obvious
placeholder," which still trusts every future adopter to notice and edit
prose. First-principles: a refund promise is a legal commitment made on an
adopter's behalf by a starter kit; nothing should let it ship un-reviewed.
Smallest slice: if `trustLine` still equals the shipped example string at
build time, fail the build (or at minimum `console.warn` at kit
initialization, which A7 doesn't currently propose) rather than relying on a
code comment. Effort is near-zero; the only reason to hold it is that a
build-time string match is brittle against paraphrase, which is an
acceptable gap — brittle-but-loud beats silent-but-flexible for a legal
string. *(Landed 2026-09-04 — see "A7 follow-up" in Completed: `setKitConfig`
now `console.error`s if `trustLine` still equals a shipped placeholder. The
main bet above it — kill/demote client-only mode — has not landed; grep of
`api/_lib.ts`/`src/kit/config.ts` this run found no warning on
`serverModeEnabled() === false`, so it's still live, unactioned proposal.)*

## Radical bets — 2026-W41 (Analogical transfer)

_(Learning Loop wolf, weekly Pathfinder pass — proposals for Paul to select,_
_NOT auto-build. 2026-10-07, W41, lens = Analogical transfer: what pattern_
_from elsewhere in the portfolio would be radical if imported here?)_

**The bet: the cross-product-session bug R11 just closed has now been
independently invented and fixed three times — turn the fix into a shared
kit primitive instead of a fourth paragraph in a risk register.**
`debt-snowball-ant`'s `verify-purchase.ts` loops every email-matching session
"so that a cross-product session ... does not short-circuit the scan";
`our-family-lizard` filters server-side on `customer_details.email` plus the
same per-session loop; appkit itself — the reference every new adopter
copies — shipped the short-circuiting `.find()` version until today's R11
fix ported the same loop-not-find pattern a third time. Three independent
authors converging on the identical fix shape is a strong signal the
invariant is real, and appkit being the *last* of the three to land it is
the sharper finding: the reference kit was the one still shipping the bug
to the next adopter. The portfolio-level pattern this pass is importing
isn't the fix itself (already landed) — it's the pack's own rule that **"a
correction survives only as a guard, not a paragraph"** (`docs/RULES.md`
Memory), applied to kit code instead of pack process: extract the
settled-candidate scan `R11` just wrote in `api/verify-purchase.ts` into a
named, exported, unit-tested helper (e.g. `findSettledProSession`), and say
in `ADOPTING.md`, next to the existing env-manifest guidance, "any Stripe
session/customer lookup you add — webhooks, subscription renewal, refund
handling — should call this helper, not write a fresh `.find()` over a
shared-account session list." **Smallest first slice:** pure refactor, zero
behavior change — move the logic R11's test (`api/restore-cross-product.test.ts`)
already covers out of the inline guest-scan branch into its own exported
function with that same test attached, no adopter migration yet. **Risk:**
low/mechanical for the extraction; the harder, Paul's-call version of this
bet already exists one level up — `debt-snowball-ant`'s W37 (Inversion) bet
proposed giving each app its own Stripe scope so this bug class is
structurally impossible rather than defended-against in code. R11 is a third
data point for that bet, not a new one; this pass surfaces the cross-reference
rather than re-proposing it.

**Supporting bet: import `economic-dashboard`/`golden-data-app`'s
machine-readable `data_status.json` PASS/N-of-N pattern as a `kit:doctor`
check.** Revenue Rail currently finds the same 2-3 bug shapes — incomplete
server-mode env vars (R5/R6), an unedited `trustLine` (R7, partially caught
today only via a `console.error` at runtime init, not before deploy) — by
reading code on each periodic visit, weeks apart. The dashboard apps prove a
cheaper pattern: one fetchable, structured status object an adopter (or CI)
can check on every PR instead of waiting for the next wolf visit.
**Smallest first slice:** consolidate the two checks that already exist as
scattered inline logic into one `npm run kit:doctor` script printing a
PASS/FAIL object — no new invariants, no CI wiring yet; that's a `[→
launch-shield]` follow-up once the script exists. **Risk:** low; the main
hazard is scope creep into re-deriving the whole risk register as code when
only two real adopters exist today — hold the line at the checks already
proven to recur.

## Radical bets — 2026-W48 (Jobs-to-be-done)

_(Learning Loop wolf, weekly Pathfinder pass — proposals for Paul to select,_
_NOT auto-build. 2026-11-25, W48, lens = Jobs-to-be-done: what is the_
_adopting developer actually hiring appkit to do, and where does it quietly_
_fail at that job?)_

**The bet: appkit's upgrade contract only has an inbound half — adopters are
hired to "bump the pinned tag" (`README.md:88-91`) when a fix ships, but
nothing on either side ever tells them a fix shipped.** The forensic pattern
across R1, R9, R11, R14, R15, R16 is identical and one-directional: a
money-path bug gets found and fixed in `our-family-lizard` or
`debt-snowball-ant` first, then ported into appkit weeks later — "appkit was
the last carrier" is this backlog's own recurring phrase. What's never
happened once is the reverse: a fix landing in appkit and *reaching* either
adopter without a human filing a follow-up by hand. The job adopters hired
appkit for was "security fixes propagate by bumping the version — no copied
code to keep in sync," which is a push promise, but the only mechanism today
is a human remembering to check a pinned git-tag dependency, which nobody
does. Why now: this is the mirror image of the W41 bet above (which fixes
the kit *catching up* to adopters) and of the still-unbuilt `kit:doctor`
(which would check local config health, not version staleness) — neither
touches the outbound direction, so this is a genuinely open lane, not a
repropose. **Smallest first slice:** not tooling — a single `CHANGELOG.md`
with one line per merged fix PR (R-number, one sentence, semver-ish tag
bump), which doesn't exist anywhere in the repo today (confirmed absent).
That alone turns "did I miss a fix" from an archaeology exercise into a
five-second diff-the-tags check, and is a prerequisite for any later
`kit:doctor --check-upstream` idea. **Risk:** low effort, medium discipline —
a changelog only works if every future fix PR remembers to add a line to it,
i.e. it's a second place to forget, not a structural fix; the structural
version (an actual version-check subcommand) is a larger bet deliberately
left for later, once the changelog proves the discipline sticks.

**Supporting bet: the post-purchase moment — the single highest-stakes UI
render in the whole kit — is exactly where the kit's own known gaps
cluster, and nobody's connected them as one job failure.** `useEntitlement`
is documented as lagging `useAuth` by one render on the checkout-redirect
mount (two pinned `it.fails` tests), and `src/kit/local-save-status.ts` /
`src/kit/use-local-save-refused.ts` (the fix for "purchase banner never
warned on a refused storage write") exist but are not re-exported from the
public `src/kit/index.ts` — confirmed by reading the export list directly —
so an adopter building any custom post-purchase UI, which is the most likely
thing an adopter customizes, inherits neither protection. The job here isn't
"unlock Pro," it's "tell the user, truthfully, in the three seconds after
they pay, whether it worked" — and the kit's own test suite admits it
doesn't reliably do that yet. **Smallest first slice:** export
`local-save-status.ts`'s hook from `src/kit/index.ts` — one line, zero
behavior change — so the fix that exists stops being server-mode's
equivalent of unexported dead code. **Risk:** low; this is the cheap,
mechanical half of a bigger "fix the race too" bet that's deliberately not
proposed here since it already has two pinned failing tests acting as a
guard — exporting the hook is the only part with no test coverage
pretending to own it yet.

**Spiciest: the upgrade-contract bet above.** It indicts the kit's core
pitch rather than a corner of its code — "no copied code to keep in sync
across apps" is sold as the reason to adopt appkit at all (`README.md:88-91`),
and the evidence says the sync is still entirely manual and has failed
silently at least six times.
