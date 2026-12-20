# MCP kit — one shape for every app's MCP server

Paul's rule (2026-12-19): a feature more than one app needs lives in appkit, and
every app gets an MCP server with the same shape, so an assistant that knows one
knows them all and Mission Control can reach each app's data the same way.

Import it from the package:

```ts
import { READ_ONLY, stampFor, holding, buildMoneySnapshot, checkToolSurface } from '@browningtons/appkit/mcp';
```

Zero dependencies, server-only, no I/O. Source: [`api/_mcp/`](../api/_mcp/).

## The shape (modeled on goldendata.app/api/mcp)

| Rule | Why | Where |
| --- | --- | --- |
| Tool names are snake_case verb_noun; every tool has a title and a description written as an instruction. | Clients and directories (Claude, ChatGPT, Gemini) read these. | `checkToolSurface` |
| Every tool states all four hints: `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`. Use `READ_ONLY` or `CONFIRMED_WRITE`. | Clients auto-approve reads and ask before writes. | `contract.ts` |
| A write sets `destructiveHint: true` **and** takes a required boolean `confirm`; `confirm: false` previews and saves nothing. | Not every client honours the hint. Snowball Penguin's `log_payment` is the reference. | `checkToolSurface` |
| Every answer carries a `stamp`: app, `asOf`, `ageHours`, `stale`, and a one-line note. Unknown time reads as stale. | Personal data is only as good as its last sync; the assistant should say "as of". Golden Data stamps a trust verdict the same way. | `stampFor`, `stamped` |
| Finance apps expose `get_money_snapshot`, returning a `MoneySnapshot`. | Mission Control adds every app's snapshot into one picture with `mergeMoneySnapshots`. | `money.ts` |
| Payment schedules use `UpcomingPayment` (`dueOn`, `month`, `amount`, `minimum`, `paysOff`). | "What do I pay in the next 6 weeks" reads the same from any app. | `money.ts` |
| Ship starter prompts (`prompts/list`). | Golden Data's prompts made the server discoverable. | `handler.ts` |

## The money snapshot

`holding({ id, name, kind, balance, asOf, ... })` fills `side` from `kind`
(`credit_card`, `loan`, `personal_debt` are liabilities; `cash`, `retirement`,
`brokerage`, `crypto`, `property`, `other` are assets) and rounds to cents.
`buildMoneySnapshot(app, holdings, stamp?)` adds totals (`assets`, `liabilities`,
`net`) and `byKind`. `mergeMoneySnapshots([...])` is what Mission Control runs over
every finance app's answer: Snowball Penguin's debts plus finance-app's bank
accounts, Roth IRA and crypto, one net worth.

## Two ways to adopt

1. **The app already has a server** (Snowball Penguin on `@modelcontextprotocol/sdk`,
   Golden Data and Mission Control hand-rolled): keep it. Use the annotation constants,
   return the shared shapes, stamp answers, and add one unit test:

   ```ts
   expect(checkToolSurface(myToolSpecs, { finance: true })).toEqual([]);
   ```

2. **New server** (finance-app next): `createMcpHandler({ app, version, instructions, tools, prompts, authorize })`
   gives a stateless Streamable HTTP route (JSON responses, batches, notifications,
   `initialize` / `ping` / `tools/*` / `prompts/*`). `authorize` is the app's own:
   return the context (a Supabase client on the person's JWT) or the 401 `Response`.
   OAuth discovery stays in the app; Snowball Penguin's `api/_mcp-oauth.ts` is the
   reference until it moves here.

## Not here yet

- OAuth (discovery, registration, PKCE, sealed tokens). It is auth, so it moves only
  with Paul's word; today it lives in snowball-penguin and mission-control.
- A cross-app client for Mission Control (call each app's `get_money_snapshot` and merge).
