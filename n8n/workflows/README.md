# LendLoop n8n Workflows

These sanitized workflow JSON files contain **no secrets, tokens, personal emails, or tunnel URLs**. They read runtime configuration from environment variables configured in the gitignored `.env.n8n` file (see `.env.n8n.example`).

## Workflows

1. **`lendloop-loan-events.json`** — Real-time webhook (`POST /webhook/lendloop-loan-events`) called by Convex when a borrow request is created, approved, declined, cancelled, or returned. Verifies `Content-Type: application/json`, 5-minute timestamp replay window, and constant-time HMAC-SHA256 before responding `200` and logging a mock notification (`401`/`415` on failure).
2. **`lendloop-overdue-reminders.json`** — Daily `09:00 UTC` schedule (also manually runnable). Signs a `POST` to `{{ $env.CONVEX_SITE_URL }}/n8n/overdue-loans`, filters out loans already reminded today, logs a mock reminder per overdue loan, and writes back idempotently to `{{ $env.CONVEX_SITE_URL }}/n8n/reminder-log` (`idempotencyKey = "<loanId>:<YYYY-MM-DD>"`). Both HTTP nodes retry up to 3 times.
3. **`lendloop-error-handler.json`** — Global `Error Trigger` workflow that logs a minimal failure summary (workflow name, execution ID, failing node, error message — never secrets or payloads).

## Importing & Publishing in Local n8n (`http://localhost:5679`)

1. Ensure `.env.n8n` has `N8N_WEBHOOK_SECRET`, `CONVEX_CALLBACK_SECRET`, `CONVEX_SITE_URL`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, and `NODE_FUNCTION_ALLOW_BUILTIN=crypto`, and restart only the LendLoop stack (`docker compose up -d`).
2. Open `http://localhost:5679` and import all three JSON files (**Workflows → Import from File**).
3. **Publish/Activate** `LendLoop - Error Handler` first.
4. Open **Settings → Error Workflow** on both `LendLoop - Loan Event Notifications` and `LendLoop - Daily Overdue Reminders`, select `LendLoop - Error Handler`, and save.
5. **Publish/Activate** both workflows.

> Note: n8n's `Error Trigger` fires on **automatic** (published/active) executions only — not manual editor test runs.
