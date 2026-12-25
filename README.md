# LendLoop

A neighborhood tool-lending board. Neighbors list tools they are willing to lend, request to borrow tools for a date range, and owners approve, decline, and mark loans returned. Loan events and daily overdue reminders are orchestrated by a self-hosted n8n instance over HMAC-signed HTTP.

Stack: Next.js 16 (App Router, TypeScript, Tailwind 4), Clerk (authentication), Convex (database, server functions, RBAC), n8n 2.27.3 (self-hosted in Docker).

## Features

**Public (signed out)** — `/`
- Read-only catalog of currently available tools. The query (`tools:listPublicCatalog`) returns only `_id` (used as the React list key), `name`, and `category`. No owner names, emails, or user IDs.
- "Sign in to lend or borrow" button.

**Members (signed in)** — `/` and `/dashboard`
- Browse all tools with availability, filterable by category; owner display name and a "Trusted Lender" badge are shown to members only.
- List tools (name, category, condition, short description); edit and delete your own listings.
- Request to borrow a tool for a date range (max 60 days, start date not in the past).
- Approve or decline incoming requests for your tools; mark approved loans returned; cancel your own pending requests.
- Views: My listings, My requests (with overdue reminder count), Incoming requests.

**Admin** — `/admin`
- Remove any listing, view all loans, mark or unmark a lender as "Trusted Lender".

## Architecture and trust boundaries

```mermaid
flowchart LR
  Browser --> NextApp["Next.js app, proxy.ts route gate (UX only)"]
  Browser --> Clerk["Clerk sign-in, JWT aud=convex"]
  Browser -->|"Clerk JWT"| Convex["Convex queries/mutations: auth + RBAC"]
  Convex -->|"scheduler.runAfter(0) then signed POST"| N8nWebhook["n8n /webhook/lendloop-loan-events"]
  N8nCron["n8n schedule 09:00 UTC"] -->|"signed POST"| ConvexHttp["Convex /n8n/overdue-loans and /n8n/reminder-log"]
  ConvexHttp --> Convex
```

- **Next.js** renders the UI. `src/proxy.ts` (Next.js 16's replacement for `middleware.ts`) redirects signed-out users away from `/dashboard` and `/admin`. This is a UX convenience only; it is not a security boundary.
- **Clerk** authenticates users and issues a JWT for Convex via Clerk's native Convex integration (`aud: "convex"`). `convex/auth.config.ts` validates the issuer from `CLERK_FRONTEND_API_URL`.
- **Convex** is the security boundary. Every protected query/mutation calls `ctx.auth.getUserIdentity()`, resolves the caller's `users` row and role server-side (`convex/lib/auth.ts`), and enforces ownership or admin role. Client-supplied user IDs or roles are never trusted. Roles are granted out of band through the `users:setRole` internal mutation.
- **Convex → n8n.** Loan mutations (`convex/loans.ts`, `convex/tools.ts`) schedule `notifications:sendLoanEvent` with `ctx.scheduler.runAfter(0, ...)`, so a rolled-back write never notifies. The action signs the payload and POSTs it to n8n, retrying after 30s, 120s, and 600s (4 attempts total), re-signing with a fresh timestamp on each attempt.
- **n8n → Convex.** A daily schedule (09:00 UTC) calls two least-privilege Convex HTTP actions (`convex/http.ts`): fetch minimal overdue-loan fields, then record an idempotent reminder log per loan. Both are backed by `internalQuery` / `internalMutation` functions that browsers cannot call.

## Prerequisites

- Windows with PowerShell (commands below are PowerShell; use `curl.exe`, not the `curl` alias, and run commands separately rather than chaining with `&&`).
- Node.js 22.x and npm 10.x.
- Docker Desktop.
- A Clerk account (free tier) and a Convex account (free tier).
- ngrok (or any HTTPS tunnel) so the Convex cloud deployment can reach your local n8n webhook.

## Local setup

### 1. Install dependencies

```powershell
npm install
```

### 2. Configure Clerk

1. Create a Clerk application.
2. In the Clerk dashboard, activate the **Convex integration**. Copy the **Frontend API URL** it shows; it becomes the Convex deployment variable `CLERK_FRONTEND_API_URL`.
3. Under **Sessions → Customize session token**, add the claim:

   ```json
   { "email": "{{user.primary_email_address}}" }
   ```

   This lets `users:setRole` find users by email and gives a display-name fallback (email prefix). Without it, use the `clerkUserId` form of `setRole`.

### 3. Configure Convex and `.env.local`

```powershell
Copy-Item .env.example .env.local
npx convex dev
```

`npx convex dev` links or creates a deployment and writes `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, and `NEXT_PUBLIC_CONVEX_SITE_URL` into `.env.local`. Add the Clerk keys yourself.

Then set the deployment variables (Convex functions do **not** read `.env.local`). Generate each HMAC secret as 64 random hex characters and set it without echoing it:

```powershell
npx convex env set CLERK_FRONTEND_API_URL "https://<your-app>.clerk.accounts.dev"
npx convex env set N8N_WEBHOOK_URL "https://<your-tunnel-host>/webhook/lendloop-loan-events"
$s = node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"; npx convex env set N8N_WEBHOOK_SECRET $s
$c = node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"; npx convex env set CONVEX_CALLBACK_SECRET $c
```

Copy the same two secret values into `.env.n8n` (next step) before closing the shell, then `Remove-Variable s, c`.

### 4. Environment variables (names only)

| Target | Variable | Purpose |
|---|---|---|
| `.env.local` (Next.js) | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
| `.env.local` (Next.js) | `CLERK_SECRET_KEY` | Clerk secret key (server only) |
| `.env.local` (Next.js) | `NEXT_PUBLIC_CONVEX_URL` | Convex client URL (written by `npx convex dev`) |
| `.env.local` (Next.js) | `CONVEX_DEPLOYMENT` | Convex CLI deployment name (written by `npx convex dev`) |
| `.env.local` (Next.js) | `NEXT_PUBLIC_CONVEX_SITE_URL` | Convex HTTP actions URL (`*.convex.site`) |
| Convex deployment | `CLERK_FRONTEND_API_URL` | Clerk issuer for JWT validation |
| Convex deployment | `N8N_WEBHOOK_URL` | Public n8n webhook URL (tunnel host + `/webhook/lendloop-loan-events`) |
| Convex deployment | `N8N_WEBHOOK_SECRET` | Signs Convex → n8n requests |
| Convex deployment | `CONVEX_CALLBACK_SECRET` | Verifies n8n → Convex requests |
| `.env.n8n` (Docker) | `N8N_ENCRYPTION_KEY` | Encrypts n8n stored credentials (keep it; changing it breaks existing credentials) |
| `.env.n8n` (Docker) | `N8N_HOST`, `N8N_PROTOCOL` | Host/protocol n8n uses to build URLs |
| `.env.n8n` (Docker) | `WEBHOOK_URL` | Public base URL for webhooks (your tunnel URL) |
| `.env.n8n` (Docker) | `N8N_EDITOR_BASE_URL` | Editor base URL |
| `.env.n8n` (Docker) | `TZ`, `GENERIC_TIMEZONE` | Schedule timezone (UTC) |
| `.env.n8n` (Docker) | `N8N_DIAGNOSTICS_ENABLED` | Telemetry opt-out |
| `.env.n8n` (Docker) | `N8N_WEBHOOK_SECRET` | Same value as the Convex deployment variable |
| `.env.n8n` (Docker) | `CONVEX_CALLBACK_SECRET` | Same value as the Convex deployment variable |
| `.env.n8n` (Docker) | `CONVEX_SITE_URL` | Convex `*.convex.site` URL, no trailing slash (**not** the tunnel URL) |
| `.env.n8n` (Docker) | `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` | Lets Code nodes read the secrets above via `$env` |
| `.env.n8n` (Docker) | `NODE_FUNCTION_ALLOW_BUILTIN=crypto` | Lets Code nodes use `crypto.createHmac` / `timingSafeEqual` |

The last two flags are local-development conveniences so the HMAC checks can live in Code nodes; see [docs/PRODUCTION.md](docs/PRODUCTION.md) for the hardened alternative. Templates: [.env.example](.env.example) and [.env.n8n.example](.env.n8n.example). Never commit `.env.local` or `.env.n8n`.

### 5. Start n8n (isolated Compose project)

```powershell
Copy-Item .env.n8n.example .env.n8n
# fill in .env.n8n, then:
docker compose up -d
docker compose ps
```

The Compose project is named `lendloop`: container `lendloop-n8n`, volume `lendloop_n8n_data`, host port `5679` → container `5678` (`"5679:5678"` in `docker-compose.yml`, which binds all host interfaces). The editor is at `http://localhost:5679`. Start your tunnel against that port, for example `ngrok http 5679`, and use its HTTPS URL for `WEBHOOK_URL` and the Convex `N8N_WEBHOOK_URL`.

### 6. Import and publish the n8n workflows

The workflow JSON files in [n8n/workflows/](n8n/workflows/) are sanitized: no secrets, tunnel URLs, or emails. Secrets and URLs are read from `$env` at runtime. The Webhook node already carries a fixed `webhookId`, so n8n registers the plain path `/webhook/lendloop-loan-events` (without it, n8n registers a path that includes the workflow ID and node name).

**Option A — editor UI.** Follow [n8n/workflows/README.md](n8n/workflows/README.md): import the three files, publish **LendLoop - Error Handler** first, set it as the Error Workflow on the other two, then publish them.

**Option B — CLI.** `n8n import:workflow` requires a top-level `id`. This injects `id`, `settings.errorWorkflow`, and (for MCP clients) `settings.availableInMCP`, leaving the repo files untouched:

```powershell
foreach ($wf in @('lendloop-error-handler','lendloop-loan-events','lendloop-overdue-reminders')) {
  $json = node -e "const fs=require('fs');const id=process.argv[1];const w=JSON.parse(fs.readFileSync('n8n/workflows/'+id+'.json','utf8'));w.id=id;w.settings=Object.assign({},w.settings,{availableInMCP:true});if(id!=='lendloop-error-handler'){w.settings.errorWorkflow='lendloop-error-handler'}process.stdout.write(JSON.stringify(w))" $wf
  $json | docker exec -i lendloop-n8n sh -c "cat > /tmp/import-$wf.json && n8n import:workflow --input=/tmp/import-$wf.json; rm -f /tmp/import-$wf.json"
}
```

Then publish **LendLoop - Error Handler** first and the other two after it (editor UI or n8n MCP). If you connect an n8n MCP client, point it at `http://localhost:5679`, not the tunnel URL.

Behavior notes:
- The loan-events verifier reads the raw body with `this.helpers.getBinaryDataBuffer(0, 'data')` (n8n 2.x may keep binary data on disk) and falls back to inline base64.
- Overdue reminders are **schedule-pull**: the workflow runs daily at 09:00 UTC. Changing a loan's `endDate` in Convex does not trigger anything by itself; **Execute workflow** in the editor is only a test shortcut.
- n8n's Error Trigger fires only for automatic (published) executions, not manual editor runs.

### 7. Run the app

```powershell
npx convex dev
npm run dev
```

Open `http://localhost:3000` and sign in once so your `users` row is created.

### 8. Promote an admin

Admin is never granted through a public mutation. Run the internal mutation from the CLI (escaped quotes keep the JSON intact under Windows PowerShell 5.1):

```powershell
npx convex run users:setRole '{\"email\":\"you@example.com\",\"role\":\"admin\"}'
npx convex run users:setRole '{\"clerkUserId\":\"user_xxx\",\"role\":\"admin\"}'
```

On PowerShell 7.3+, drop the backslashes: `'{"email":"you@example.com","role":"admin"}'`. Pass exactly one of `email` or `clerkUserId`. The user must have signed in at least once.

## Verification checklist

1. **Public payload.** Signed out, the WebSocket frame for `tools:listPublicCatalog` (DevTools → Network → WS) contains only `_id`, `name`, `category`.
2. **RBAC.** Calling a member query while signed out fails with `Unauthorized`; a non-admin calling admin functions or editing someone else's listing fails with `Forbidden`; `/admin` redirects or denies non-admins.
3. **Loan lifecycle.** User B requests user A's tool → A approves → A cannot delete a tool on an active loan → A marks returned → admin marks A as Trusted Lender and the badge appears.
4. **Loan events.** Each request/approve/decline/cancel/return produces a successful execution of *LendLoop - Loan Event Notifications* in n8n.
5. **Webhook HMAC.** Direct signed requests to the local webhook (secret read from `.env.n8n`, never printed):

   ```powershell
   $secret = (Select-String -Path .env.n8n -Pattern '^N8N_WEBHOOK_SECRET=(.+)$').Matches[0].Groups[1].Value.Trim()
   $body = '{"eventId":"readme-test","eventType":"loan.requested","toolName":"Test","notify":"owner"}'
   $bodyFile = Join-Path $env:TEMP 'lendloop-body.json'; [IO.File]::WriteAllText($bodyFile, $body)
   $ts = [string][DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
   $hmac = New-Object System.Security.Cryptography.HMACSHA256 (,[Text.Encoding]::UTF8.GetBytes($secret))
   $sig = -join ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$ts.$body")) | ForEach-Object { $_.ToString('x2') })
   curl.exe -s -o NUL -w "valid: %{http_code}`n" -X POST http://localhost:5679/webhook/lendloop-loan-events -H "Content-Type: application/json" -H "X-LendLoop-Timestamp: $ts" -H "X-LendLoop-Signature: $sig" --data-binary "@$bodyFile"
   curl.exe -s -o NUL -w "tampered: %{http_code}`n" -X POST http://localhost:5679/webhook/lendloop-loan-events -H "Content-Type: application/json" -H "X-LendLoop-Timestamp: $ts" -H "X-LendLoop-Signature: $('0' * 64)" --data-binary "@$bodyFile"
   curl.exe -s -o NUL -w "wrong type: %{http_code}`n" -X POST http://localhost:5679/webhook/lendloop-loan-events -H "Content-Type: text/plain" -H "X-LendLoop-Timestamp: $ts" -H "X-LendLoop-Signature: $sig" --data-binary "@$bodyFile"
   Remove-Item $bodyFile; Remove-Variable secret
   ```

   Expected: `200`, `401`, `415`.
6. **Overdue idempotency.** Approve a loan, set its `endDate` to a past date in the Convex dashboard (Data → `loans`), then run *LendLoop - Daily Overdue Reminders* twice. First run: *Record Reminder Log* returns `duplicate: false`. Second run: the loan shows `alreadyRemindedToday: true` and no write-back happens. `reminderLogs` holds exactly one row, and the borrower's My requests shows one reminder. Mark the loan returned afterwards.

## Security and data minimization

- **Authorization lives in Convex.** Identity, role, and ownership are checked inside every protected function; the Next.js proxy and UI visibility are UX only.
- **Two distinct HMAC-SHA256 secrets**: `N8N_WEBHOOK_SECRET` (Convex → n8n) and `CONVEX_CALLBACK_SECRET` (n8n → Convex). The signature covers `${timestamp}.${rawBody}` (exact raw bytes, never re-serialized JSON). Headers: `X-LendLoop-Timestamp`, `X-LendLoop-Signature`, `X-LendLoop-Event`, `X-LendLoop-Event-Id`. Requests outside a 300-second window are rejected.
- **Constant-time verification.** Convex HTTP actions verify with Web Crypto `crypto.subtle.verify` before parsing JSON or touching the database (`convex/lib/hmac.ts`, `convex/http.ts`); the n8n Code node compares with `crypto.timingSafeEqual` after a length check and fails closed if its secret is missing.
- **Strict inbound handling** in `convex/http.ts`: `415` for non-JSON, `401` for bad or expired signatures, `400` for invalid JSON or payloads failing Zod validation, `500` if the callback secret is not configured.
- **Least-privilege HTTP surface.** Only `POST /n8n/overdue-loans` and `POST /n8n/reminder-log` exist; there are no admin operations over HTTP.
- **Minimal payloads.** Loan events carry event/loan IDs, tool name, dates, status, actor role, notification target, recipient display name, and timestamp. Overdue data carries loan ID, tool name, display names, dates, and the idempotency key. No emails, Clerk IDs, or full user documents leave Convex.
- **Idempotent write-backs.** Reminder logs are keyed `<loanId>:<YYYY-MM-DD>`; lookup and insert run in one transactional mutation, so retries return `duplicate: true` instead of creating rows.
- **Secrets** live only in `.env.local`, `.env.n8n` (both gitignored), and the Convex deployment environment. Exported workflow JSON contains no secrets or tunnel URLs.

## Known limitations

- Notifications and reminders are **mock** (logged by n8n Code nodes); there is no real email/Slack delivery yet.
- n8n does not persist `eventId`s, so a Convex retry after a lost `200` response could log a loan event twice. Harmless for mock logging; deduplicate before real delivery.
- `listOverdueLoansForN8n` returns at most 200 loans, oldest `endDate` first. With more than 200 chronically overdue loans, newer ones would never be fetched.
- `recordReminderLog` checks the key format, date format, and that the loan exists, but not that the loan is still `approved` and overdue; a return racing a reminder can leave a stale log row.
- The Error Handler workflow is published and linked but has not been exercised by a real failing automatic execution.
- Reminder dates and the schedule are UTC-only.
- `@clerk/nextjs` logs a deprecation warning for `createRouteMatcher` in `src/proxy.ts`; it is non-blocking.
- `docker-compose.yml` publishes n8n on all host interfaces (`5679:5678`), not only `127.0.0.1`.

Production hardening and operations notes: [docs/PRODUCTION.md](docs/PRODUCTION.md).
