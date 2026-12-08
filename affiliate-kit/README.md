# Affiliate kit

A welcome PDF for a creator affiliate: "welcome to the party", their code, link,
what they earn and how payouts work. Page 1 goes to every creator. A second
page is a playbook for their platform (today: YouTube).

One template, any app. An app's brand and product live in `apps/<app>/app.json`;
a creator's terms live in a creator file.

```bash
npm i -D playwright   # once; or point NODE_PATH at a global install
node affiliate-kit/build.mjs snowball-penguin affiliate-kit/creators/example.json
# → affiliate-kit/out/snowball-penguin-welcome-creator-example.pdf  (add --png for a preview)
```

## Files

| Path | What it is |
|---|---|
| `template.html` | Page 1, every creator |
| `segments/<name>.html` | Page 2 for a creator type. `youtube.html` exists |
| `apps/<app>/app.json` + `assets/` | Brand colors, logos, art, prices, product facts, parent company, YouTube ideas |
| `creators/example.json` | A made-up creator to copy |
| `fonts/` | Geist and Geist Mono (OFL) |

## A new creator

Copy `creators/example.json`, fill in their `ref` (matches the app's
affiliate list), promo `code`, `buyerDiscountPct`, `commissionPct`,
`commissionMonths`, `greetingName`, `personalNote`, and `segment`
(`"youtube"`, or leave it out for page 1 only).

Real creators' files are gitignored, since this repo is public. Keep them with
the app or in the project's files.

## A new app

Copy `apps/snowball-penguin/`, swap the assets, and edit `app.json`. Money
figures on the page ($24.50 first year, $4.90 earned) are computed from
`yearlyPrice` and the creator's percentages. `productFacts` are HTML list items.
`owner` is the parent company in the footer. Re-verify each app's checkout
behavior (for example, whether `?ref=` is attribution-only and the buyer must
type the promo code at checkout) before shipping copy that describes it.

## A new creator type

Add `segments/<name>.html` (copy `youtube.html`) and its badge label in
`SEGMENTS` in `build.mjs`. Platform facts go in the segment; anything about the
app goes in `app.json` under a key for that segment, like `youtube`.

The YouTube page's link and disclosure facts were checked against YouTube Help
on 2026-12-06: links in Shorts descriptions and comments aren't clickable
(answer 13748639), and Studio's setting is Paid promotion → "Yes, my video
includes branded content" (answer 154235).
