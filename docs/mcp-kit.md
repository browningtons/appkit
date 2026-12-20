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

## Sign-in (claude.ai, ChatGPT, Claude Code)

Approved by Paul 2026-12-20. Supabase Auth's OAuth 2.1 server is the authorization server; the app
is only the protected resource, so there is no app-side token code, no service-role key and no new
secret, and RLS scopes every row as before. Helpers in [`api/_mcp/oauth.ts`](../api/_mcp/oauth.ts):

- `protectedResourceMetadata({ resource, supabaseUrl })`: serve it at
  `/.well-known/oauth-protected-resource/api/mcp` (and without the path suffix). It names
  `https://<ref>.supabase.co/auth/v1` as the one authorization server.
- `unauthorizedResponse(resource)`: the 401 whose `WWW-Authenticate: Bearer resource_metadata=…`
  starts the client's sign-in.
- `bearerToken(header)`, then confirm the token with `supabase.auth.getUser(token)` and read with
  the anon key plus that token.
- A consent page at `/oauth/consent` calls `supabase.auth.oauth.getAuthorizationDetails`,
  then `approveAuthorization` or `denyAuthorization`. `safeNextPath` guards the return trip
  through the app's sign-in page.

Per Supabase project (Paul, in the dashboard): Authentication > OAuth Server on, Authorization
Path `/oauth/consent`, dynamic client registration on, Site URL set to the app's origin.
Supabase docs: [OAuth 2.1 server](https://supabase.com/docs/guides/auth/oauth-server/getting-started),
[MCP authentication](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication).
Reference app: finance-app.

Snowball Penguin keeps its own OAuth (`api/_mcp-oauth.ts`): it is live, listed in directory
checklists, and changing a live connector's sign-in disconnects people. Move it only on purpose.

## Not here yet

- A cross-app client for Mission Control (call each app's `get_money_snapshot` and merge).
