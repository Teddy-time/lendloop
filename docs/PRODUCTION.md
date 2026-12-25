# LendLoop production notes

What would change to run LendLoop for real neighborhoods. The local setup in the [README](../README.md) is intentionally minimal; each section below names the current behavior and the production change.

## 1. Real notification delivery (keeping data minimization)

Today n8n only logs mock notifications, and payloads carry display names but no emails. Two options for real delivery:

| Option | How it works | Trade-off |
|---|---|---|
| A. Scoped recipient lookup | n8n receives the event, then calls a new HMAC-signed Convex endpoint (for example `POST /n8n/notification-recipient`) that returns the single email address for `{ loanId, notify }` just before sending. | Email only crosses the boundary at send time, but n8n now handles personal data and needs that extra endpoint. |
| B. Send from Convex | A Convex action sends transactional email through a provider such as Resend or Postmark (with bounce and suppression handling). n8n keeps orchestration, Slack/digests, and reminders. | Personal data never reaches n8n. More logic lives in Convex. |

Option B is the simpler privacy story. Either way:

- **Deduplicate by `eventId`** before sending. `sendLoanEvent` retries when it gets no 2xx response, so a lost `200` can redeliver an event. Store processed `eventId`s with a TTL (n8n data table, Redis, or a Convex table) and skip repeats.
- **Dead-letter visibility.** After the 4th failed attempt, `sendLoanEvent` only logs and throws. Record permanent failures in a `failedDeliveries` table (or alert on the log line) so they can be replayed.
- Respect user notification preferences and add an unsubscribe path once email is real.

## 2. Hosting, hardening, and network isolation

- **Hosting layout:** Next.js on Vercel (or equivalent), a separate Convex production deployment, and n8n on n8n Cloud or a hardened self-hosted instance.
- **Self-hosted n8n:** pin the image to a specific version or digest instead of `latest`, move from SQLite to PostgreSQL, and only add queue mode with Redis if volume needs it.
- **Remove ngrok.** Terminate TLS at a reverse proxy or load balancer in front of n8n, with request body-size limits, rate limiting on `/webhook/lendloop-loan-events`, and IP allow-listing where feasible.
- **Bind n8n privately.** `docker-compose.yml` currently publishes `"5679:5678"`, which listens on all host interfaces. Use `"127.0.0.1:5679:5678"` behind the proxy, or a host firewall rule, so the editor is not reachable from the network.
- **Lock down Code nodes.** Set `N8N_BLOCK_ENV_ACCESS_IN_NODE=true` so Code nodes cannot read the container environment. Move the HMAC secrets into n8n's encrypted Credentials (for example the Crypto node or a credential-backed HTTP auth), use task-runner isolation, and drop `NODE_FUNCTION_ALLOW_BUILTIN=crypto` if it's no longer needed.
- Restrict the n8n editor behind SSO or a VPN, and disable or protect the instance-level MCP server.

## 3. Environment parity and secret management

- **Clerk:** a separate production instance with a custom domain, real OAuth credentials for any social login, and strict allowed origins. Carry over the `email` session claim, or switch admin promotion to `clerkUserId` only and drop the claim.
- **Convex:** a separate production deployment with its own `CLERK_FRONTEND_API_URL`, `N8N_WEBHOOK_URL`, `N8N_WEBHOOK_SECRET`, and `CONVEX_CALLBACK_SECRET`. Never reuse development secrets.
- **Secrets** come from a secret manager or the platform's env store. No `.env` files baked into images or left on hosts.
- **Zero-downtime HMAC rotation:** accept both the current and previous secret for a short overlap window. Verifiers try both; signers switch to the new secret once both sides have it. Without dual-secret support, rotate outside the 09:00 UTC reminder run and expect a few rejected events in between (Convex retries cover them).

## 4. Backups and disaster recovery

- Scheduled Convex production exports or snapshots, plus periodic restore drills.
- n8n PostgreSQL backups, **paired with a securely vaulted `N8N_ENCRYPTION_KEY`**. Without that key, credentials in a restored database are unreadable.
- Keep the sanitized workflow JSON in `n8n/workflows/` as the source of truth, and re-export after every editor change.
- Retention policy: archive or delete old `reminderLogs` and long-resolved `loans` (returned, declined, cancelled) after a defined period.

## 5. Scaling, timezones, and data integrity

- **Overdue starvation.** `listOverdueLoansForN8n` reads approved loans by ascending `endDate` with `.take(200)`. Loans stay in that range until returned, so with more than 200 chronically overdue loans, newer ones are never fetched. Fixes: cursor pagination (`paginate`) with n8n looping until done, or an index or flag for loans not yet reminded today.
- **Reminder validation.** `recordReminderLog` checks the key format, the date format, and that the loan exists. Also require `loan.status === "approved"` and `loan.endDate < reminderDate`, so a return that races a reminder cannot leave a stale log row.
- **Timezones.** `asOfDate` and the 09:00 schedule are UTC. Store an IANA timezone per neighborhood (or per user), compute "overdue" in local time, and add a configurable grace period.
- **List limits.** Member and admin list queries use fixed `take` limits; switch to paginated queries as data grows.

## 6. Observability, alerting, and heartbeats

- Wire `lendloop-error-handler` to a real channel (Slack, email, or PagerDuty) instead of a log line. Before launch, run a **fault-injection test** on an automatic execution (for example a published run with a deliberately wrong `CONVEX_SITE_URL`). Manual editor runs do not fire the Error Trigger.
- **Dead-man's switch** for the daily 09:00 UTC run: have the workflow ping a heartbeat monitor (for example Healthchecks.io or Better Stack) on success, and alert when a ping is missed. The Error Trigger cannot report a scheduler or container that silently stopped.
- Convex log streaming, with alerts on `sendLoanEvent` permanent failures and on spikes of `401`, `415`, or `5xx` from `/n8n/*` (misconfiguration or abuse).
- Uptime checks on the Next.js app, the public webhook URL, and the n8n health endpoint (`/healthz`).
