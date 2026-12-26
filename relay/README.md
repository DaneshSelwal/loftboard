# Loftboard relay

A small program that passes messages between the people on a shared board. It runs on Cloudflare Workers with
Durable Objects, on the free plan.

**It cannot read boards.** Everything is encrypted in the browser, and the key is only in the part of the link
after `#`. The relay stores no board and writes no logs. Cloudflare, who runs it, can see IP addresses, room
numbers, and the time and size of messages.

## Put it online (nothing to install)

1. Make a free account at https://dash.cloudflare.com and open **Workers & Pages**.
2. Choose **Create application**, then **GitHub**. Give access to only the `loftboard` repository and select it.
3. Set these, then press **Save and Deploy**:
   - Name: `loftboard-relay` (it must be exactly this)
   - Build command: leave it empty
   - Deploy command: `npx wrangler deploy`
   - Root directory: `relay`. If you do not see it, look under the advanced settings. If the first build fails
     without it, open the new Worker, then **Settings**, **Build**, set it there and run the build again.
4. Open the address Cloudflare shows, with `/health` at the end, for example
   `https://loftboard-relay.your-name.workers.dev/health`. It should say `{"app":"loftboard-relay","v":1}`.
5. On GitHub, edit `js/relay-address.js` and put the address between the quotes, without `/health`:
   `window.LB.RELAY = window.LOFTBOARD_RELAY || 'https://loftboard-relay.your-name.workers.dev';`
   Commit it. A minute or two later the **Share** button appears on the live site.

To switch it off, empty the quotes again.

If you host Loftboard at another address, change `ALLOWED_ORIGINS` in `wrangler.jsonc`.

## Limits

| What | Limit | Setting |
|---|---|---|
| People in a room | 12 | `MAX_PEOPLE` |
| One message | 128 KB (4 KB for people who only look) | `MAX_MESSAGE`, `MAX_PRESENCE` |
| Messages from one person | 40 a second, 300 at once | `MESSAGES_PER_SECOND`, `MESSAGES_BURST` |
| Data from one person | 1.5 MB a second, 8 MB at once | `BYTES_PER_SECOND`, `BYTES_BURST` |
| Joins from one address | about 40 a minute | `JOINS_PER_MINUTE` |

Cloudflare's free plan allows 100,000 requests and 13,000 GB-s a day (checked on 2026-12-26 in the
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)). Incoming live
messages count 20 to 1. Beyond that the relay stops until midnight UTC. The app keeps working alone and with
direct invites, and people reconnect by themselves when it is back.
