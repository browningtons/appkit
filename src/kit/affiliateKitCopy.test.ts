// Guard (2026-12-08, Meseeks c90f73a2 / Trust Ledger PR #44): affiliate-kit/template.html
// originally told creators their promo code "applies itself at checkout for anyone who
// arrives through this link." In snowball-penguin (api/create-checkout-session.ts),
// `?ref=` is attribution-only and the buyer types the promotion code at checkout.
// This test keeps affiliate-kit copy honest against checkout behavior so future edits
// or new apps don't reintroduce an auto-applied discount claim.

import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..', '..');
const KIT_DIR = resolve(ROOT, 'affiliate-kit');
const read = (path: string) => readFileSync(path, 'utf8');

// Wider than the single historical sentence: catch any claim that a link or code
// applies a discount automatically at checkout.
const AUTO_APPLY_CLAIM =
  /\b(applies?\s+itself|auto-?appl(?:y|ies|ied)|automatically\s+appl(?:y|ies|ied)|pre-?appl(?:y|ies|ied)|applied\s+automatically)\b/i;

function affiliateCopyFiles(): { label: string; content: string }[] {
  const files: { label: string; content: string }[] = [
    { label: 'affiliate-kit/template.html', content: read(resolve(KIT_DIR, 'template.html')) },
  ];
  for (const name of readdirSync(resolve(KIT_DIR, 'segments')).filter((n) => n.endsWith('.html'))) {
    files.push({
      label: `affiliate-kit/segments/${name}`,
      content: read(resolve(KIT_DIR, 'segments', name)),
    });
  }
  for (const app of readdirSync(resolve(KIT_DIR, 'apps'))) {
    const appJson = resolve(KIT_DIR, 'apps', app, 'app.json');
    files.push({ label: `affiliate-kit/apps/${app}/app.json`, content: read(appJson) });
  }
  return files;
}

describe('affiliate-kit checkout copy guard', () => {
  it('never claims a promo code applies itself automatically at checkout', () => {
    for (const { label, content } of affiliateCopyFiles()) {
      expect(content, `${label} claims an auto-applied promo code`).not.toMatch(AUTO_APPLY_CLAIM);
    }
  });

  it('catches the historical false wording if reintroduced', () => {
    const oldWording =
      'Your code applies itself at checkout for anyone who arrives through this link.';
    expect(oldWording).toMatch(AUTO_APPLY_CLAIM);
  });

  it('template.html states that buyers type {{code}} at checkout for the discount', () => {
    const html = read(resolve(KIT_DIR, 'template.html'));
    expect(html).toMatch(/type\s+(?:<b>)?\{\{code\}\}(?:<\/b>)?\s+at checkout/i);
  });
});
