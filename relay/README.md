# Loftboard relay

A small program that passes messages between the people on a shared board. It runs on Cloudflare Workers with
Durable Objects, on the free plan.

**It cannot read boards.** Everything is encrypted in the browser, and the key is only in the part of the link
after `#`. The relay stores no board and writes no logs. Cloudflare, who runs it, can see IP addresses, room
numbers, and the time and size of messages.

## Put it online (free plan, least access)

This repository deploys the relay using the **Deploy relay** GitHub Actions workflow instead of the "Deploy to
Cloudflare" button or Cloudflare Git integration:

- Cloudflare gets **zero access** to your GitHub account (no cloned template repo and no GitHub App install).
- Your Cloudflare API token needs **only one permission** (`Workers Scripts: Edit`), scoped to your single account.
- Everything runs in GitHub Actions — nothing to install on your computer.

### Steps

1. **Create a free Cloudflare account and claim your `workers.dev` subdomain.**
   Sign in at https://dash.cloudflare.com, open **Workers & Pages**, and follow the prompt to register your
   free `<your-subdomain>.workers.dev` subdomain (needed once before automated Wrangler deploys). On the right
   sidebar of **Workers & Pages**, copy your **Account ID**.
2. **Create a narrow Cloudflare API token.**
   In the Cloudflare dashboard, open **My Profile → API Tokens → Create Token → Create Custom Token** and set:
   - **Permissions:** `Account` → `Workers Scripts` → `Edit`
     *(Durable Objects and their migrations are covered by `Workers Scripts: Edit`.)*
   - **Account Resources:** `Include` → `Specific account` → your account
   - **TTL:** optional expiration date
   Click **Continue to summary → Create Token** and copy the token (shown once).
3. **Add two repository secrets on GitHub.**
   In this repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `CLOUDFLARE_API_TOKEN` — the token from step 2
   - `CLOUDFLARE_ACCOUNT_ID` — the Account ID from step 1
4. **Run the deploy workflow.**
   Open **Actions → Deploy relay → Run workflow**. It deploys `relay/` to Cloudflare, checks `/health`, and
   prints your `https://loftboard-relay.<your-subdomain>.workers.dev` address in the run summary.
   *(Future changes under `relay/` on `main` redeploy automatically while the secret is set.)*
5. **Put the address in one place.**
   Edit `js/relay-address.js` and put that address between the quotes (with or without `/health`):
   ```js
   window.LB.RELAY = window.LOFTBOARD_RELAY || 'https://loftboard-relay.<your-subdomain>.workers.dev';
   ```
   Commit it to `main`. A minute or two later the **Share** button appears on the live site.

To switch it off later, empty the quotes in `js/relay-address.js`. You can also delete the GitHub secrets or
revoke the token in Cloudflare at any time.

If you host Loftboard at another address, change `ALLOWED_ORIGINS` in `relay/wrangler.jsonc`.

## Limits

### Room limits (enforced by the relay)

| What | Limit | Setting |
|---|---|---|
| People in a room | 12 | `MAX_PEOPLE` |
| One message | 128 KB (4 KB for people who only look) | `MAX_MESSAGE`, `MAX_PRESENCE` |
| Messages from one person | 40 a second, 300 at once | `MESSAGES_PER_SECOND`, `MESSAGES_BURST` |
| Data from one person | 1.5 MB a second, 8 MB at once | `BYTES_PER_SECOND`, `BYTES_BURST` |
| Joins from one address | about 40 a minute | `JOINS_PER_MINUTE` |

### Cloudflare Free plan limits

Checked against Cloudflare's documentation on 2026-12-31 ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)):

- **Workers Free plan:** **100,000 requests/day** across your account (resets at 00:00 UTC) and **10 ms CPU time**
  per invocation.
- **SQLite-backed Durable Objects (Free plan):**
  - **100,000 requests/day** (incoming WebSocket messages count at a **20:1 ratio** — 20 incoming messages count as
    1 request; outgoing messages and `ping`/`pong` auto-responses do not count).
  - **13,000 GB-s/day** compute duration (quiet rooms use WebSocket Hibernation, so idle rooms accrue no duration).
  - **SQLite storage quotas:** 50 million rows read/day, 100,000 rows written/day, 5 GB stored (this relay writes
    0 rows and 0 bytes).

If any daily free-plan limit is reached, requests fail until **00:00 UTC** and **nothing is charged**. Loftboard keeps
working alone and with direct invites, and rooms reconnect automatically after the reset.
