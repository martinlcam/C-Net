# Jackbox shelf (jackbox.martin.cam)

The C-Net side of the Jackbox cabinet: the shelf page, the session lock and seats, the command
channel to the launch agent on the Nitro, and the authz endpoint the stream host's edge asks
before it passes a viewer through. The game VM, the edge VM, the launch agent and the Nitro
firewall are not in this repo.

Nothing here does anything until `AUTH_COOKIE_DOMAIN` and `JACKBOX_CMD_SECRET` are both set.
Until then the shelf and `/jackbox/go` are 404, the jackbox host is not routed, the
`/svc/jackbox/*` routes answer 404, the authz listener does not open, and the session cookie
keeps its old name and host-only scope.

## Who can do what

| | Any allowlisted account | The one who started it | Martin (superuser) |
|---|---|---|---|
| See the shelf and the state | yes | yes | yes |
| Start a pack, while idle | yes | | yes |
| Take a seat and watch | yes, while a seat is free | always has a seat | yes, while a seat is free |
| Controller (keyboard and mouse) | | yes | only for his own session |
| Stop, Restart | | yes | yes, any session |
| See who holds seats, kick, let back in, recheck | | | yes |

There is no Jackbox role or flag. Being on the allowlist is enough, as for the rest of C-Net.

## Environment (`/opt/cnet/.env`)

| Variable | Value | What it does |
|---|---|---|
| `AUTH_COOKIE_DOMAIN` | `.martin.cam` | The session cookie becomes `__Secure-cnet.session-token` on `.martin.cam`, so jackbox.martin.cam and the stream host see it. Unset: host-only, old name. |
| `JACKBOX_CMD_SECRET` | `openssl rand -hex 32` | Signs commands and replies on the Redis channel. The same value goes in the Nitro's `/etc/jbx/agent.env`. Do not reuse the bayd secret. |
| `JACKBOX_URL` | `https://jackbox.martin.cam/` (default) | Where `/jackbox/go` sends people after sign-in. |
| `JACKBOX_STREAM_URL` | `https://stream.martin.cam/` (default) | The iframe's `src`. http(s) only. |
| `JACKBOX_VIEWER_CAP` | `6` (default) | Seats, the owner's included. `SET jackbox:cap N` in Redis overrides it live. |
| `JACKBOX_PACKS` | e.g. `pp3,pp7,quiplash3` | The packs installed on the game VM. Unset: every pack in `packages/core/src/jackbox/packs.ts` is offered. |
| `JACKBOX_AUTHZ_HOST` / `JACKBOX_AUTHZ_PORT` | `127.0.0.1` / `4005` (defaults) | The authz listener. Keep it on loopback; Caddy's `:8443` site is its only caller. |
| `REDIS_JACKBOX_PASSWORD` | `openssl rand -base64 32` | Required by `deploy/compose.data.yml` for the agent's Redis user, and in the agent's own env. C-Net's apps do not read it. |
| `ALLOWED_PAGE_ORIGINS` | unset | The origin gate already allows `https://jackbox.martin.cam` by default. |

After deploying with `AUTH_COOKIE_DOMAIN` set, **everyone signs in once**: the old host-only
`__Secure-authjs.session-token` is no longer read, and it expires on its own.

## Sign-in flow

1. A signed-out visitor opens `https://jackbox.martin.cam/`. `apps/web/proxy.ts` sees no session
   cookie and answers `303` to `https://martin.cam/auth/signin?callbackUrl=/jackbox/go`.
2. The normal sign-in runs. `safeCallbackUrl` stays path-only, so `/jackbox/go` passes.
3. `/jackbox/go` on martin.cam answers `303 Location: JACKBOX_URL`. It takes no parameters.
4. On the jackbox host, every path except `/api/`, `/_next/`, robots, sitemap and static files is
   rewritten to `/jackbox`. The page re-checks the session and the allowlist on the server. A
   cookie that is present but no longer valid redirects to the sign-in page with
   `error=Unauthorized` (a 307, because it comes from `redirect()` in a server component).

## The session cookie and the anti-swap rule

A page on any `*.martin.cam` host can plant a second `__Secure-cnet.session-token` with a more
specific `Path`, which the browser sends first. So when `AUTH_COOKIE_DOMAIN` is set:

- the API's `extractToken` and the authz listener parse the raw `Cookie` header, and a request
  that carries `__Secure-cnet.session-token` twice gets `401` and is not authenticated;
- the shelf page does the same on the server: with the cookie twice it renders "Two sign-ins at
  once" and no account, rather than one account while the API answers `401`;
- the old cookie names are not read at all, so an old cookie can never collide with the new one.

`Authorization: Bearer` still comes first in the API, as before.

What this cannot catch: a page on a sibling host that overflows the browser's cookie jar for
`martin.cam` can evict the real cookie, so that only its planted one is sent. That request has
one cookie, and nothing on the server can tell it from a normal sign-in. A planted cookie still
has to be a session token signed with `AUTH_SECRET`, so it is the planter's own session: the
victim acts as the planter's account, not the other way round. The defences are outside this
code: no `*.martin.cam` host serves pages anyone else controls (the stream host is sandboxed by
the edge's CSP), and a planter's session can be ended from Vault Admin ("Sign out everywhere",
docs/sessions.md).

## API (`/svc/jackbox/*`, session required)

| Route | |
|---|---|
| `GET status` | `{state, pack, owner, youAreOwner, seated, seatsUsed, cap, canStart, canStop, canModerate, error, packs, seatHolders?, kicked?}`. `owner` is a display name; `seatHolders` and `kicked` (emails) only for the superuser. |
| `POST start {pack}` | `422` for a pack not installed; `409` when offline, busy, or someone else just started one. |
| `POST stop`, `POST restart` | The owner or the superuser. The superuser may also clear an `error` with no session. |
| `POST join` | Takes or renews a seat for 60 s. `409 full` when the cap is reached; `403` for someone kicked from this session. The shelf renews every 20 s while the page is visible. |
| `POST leave` | Frees the seat; sent on `pagehide` with `fetch(..., {keepalive: true})`. |
| `POST kick {email}`, `POST unkick {email}`, `POST recheck` | Superuser. `kick` drops the seat and keeps that email out of this session (join and authz refuse it) until the session ends or `unkick`; `recheck` sends `recheck` so the agent drops pages whose seat is gone. |

Each user may call `start`, `stop` and `restart` 4 times a minute each, `join` 20 times, and the
superuser's `kick`, `unkick` and `recheck` 20 times together; past that the answer is `429`, which
the shelf does not show (its next poll or renewal tries again). Every attempt counts.

The shelf polls `status` every 3 s. A `401`/`403` shows "Sign in again"; anything else shows
"Reconnecting" and keeps polling.

## Redis keys (written only by the API)

| Key | Content | Lifetime |
|---|---|---|
| `jackbox:lock` | `{owner, ownerName, pack, sid, startedAt, stopping?, stopAt?, stopSeen?}` | `SET NX EX 120`; `EXPIRE 90` on each valid heartbeat for its `sid` |
| `jackbox:state` | the agent's last valid status | `EX 45` |
| `jackbox:seats` | sorted set, email → seat expiry (ms) | lapsed seats pruned on each heartbeat |
| `jackbox:cap` | N, optional | set by Martin |
| `jackbox:zero-since` | ms when the page count first read 0 | freed with the lock |
| `jackbox:trimmed` | marker after a trim | `EX 30` |
| `jackbox:kicked` | set of emails kicked from this session | freed with the lock, cleared on Start and Stop |
| `jackbox:session` | `{owner, ownerName, pack, sid, startedAt}` of the session started | written on Start, deleted on Stop and with the lock; `PX` 5 h |
| `jackbox:recheck-due` | ms when a seat was first given up, kicked or lapsed since the last recheck | `EX 120` |
| `jackbox:rechecked` | marker after an automatic recheck | `EX 60` |
| `jackbox:reply-seen:<sig>` | a reply already handled | `EX 120` |
| `jackbox:rate:<action>:<email>` | attempts this minute | `PX 60000` from the first |

Joining is one Lua script: someone kicked gets nothing; a live member or the owner always gets a
seat, and anyone else only while the live seats are under the cap, counting the owner's seat as
taken even before the owner joins. Lapsed seats are left for the heartbeat to prune (below).
Lock updates are compare-and-set in Lua, so a heartbeat never overwrites a Stop.

## Command channel

```
API   --PUBLISH jackbox:cmd-->   agent   {"v":1,"id","ts","cmd","pack"?,"n"?,"sid"?,"sig"}
agent --PUBLISH jackbox:reply--> API     {"v":1,"id","ts","type":"status","sid","state","pack","pages","err","sig"}
```

- `cmd` is one of `start` (`pack`, `sid`), `stop` (`sid`), `restart` (`pack`, `sid`), `trim`
  (`n`, `sid`), `recheck` (`sid`).
- `sig` is hex HMAC-SHA256 with `JACKBOX_CMD_SECRET` over every other field as canonical JSON:
  object keys sorted, no whitespace, absent fields left out. `packages/core/src/jackbox/protocol.ts`
  has `buildCommand`, `parseCommand`, `buildReply`, `parseReply` and `SeenIds`.
- Each side drops a message over 2048 bytes, with an unknown field, a bad shape, a bad signature,
  or a `ts` more than 60 s from its own clock. The agent also refuses an `id` it has seen in the
  last 10 minutes; its cache must survive restarts (plan section 9). The API refuses a reply whose
  `sig` it has seen in the last 2 minutes (in Redis, so it survives API restarts). It keys on the
  signature rather than the `id`, so a byte-for-byte replay is dropped whatever ids the agent uses.
- `state` is one of `idle`, `starting`, `running`, `stopping`, `resetting`, `error`. `pages` is
  the number of open stream pages, `err` at most 200 characters.
- **`sid`:** the agent takes the `sid` from `start`, reports it while `starting`, `running`,
  `stopping` and `resetting`, and reports `sid: null` once it is back to `idle`. The API ignores
  a heartbeat whose `sid` is not the lock's.
- The agent heartbeats every 10 s and on each change.

What the API does with heartbeats:

- no valid heartbeat for 45 s → the shelf shows `offline`; the lock frees itself 90 s after the
  last one;
- `pages == 0` for 20 min → stop; 4 h since start → stop;
- `pages > cap` → `trim` with `n = cap` (at most once every 30 s);
- the agent reports a live `sid` but there is no lock: if `jackbox:session` is that `sid` and pack
  and it started under 4 h ago, the lock lapsed while the API was away (it lives 90 s past the last
  heartbeat the API handled), so the API takes the lock back and the session carries on, seats
  and all; otherwise → stop that `sid`;
- a seat was given up, kicked, or lapsed (pruned on each heartbeat) at least 15 s ago, and the
  agent still reports more pages than live seats → `recheck` (at most once a minute), because
  authz runs only when a page connects and the page that held the seat may still be open;
- after a Stop, the lock is kept (marked `stopping`) until the agent has reported `stopping` or
  `resetting` for that `sid` and then `idle`, or 15 s have passed with it `idle`, so a heartbeat
  sent just before the Stop cannot free the shelf early. Seats are cleared at once, so the stream
  host stops letting people in at once.

## Authz (for the stream host's edge)

The API opens a second listener on `JACKBOX_AUTHZ_HOST:JACKBOX_AUTHZ_PORT` (`127.0.0.1:4005`)
that serves only `GET /jackbox/authz`. It is not reachable through `/svc` on the `:80` site.
CT 110's Caddy exposes it to the edge on `https://192.168.1.84:8443/svc/jackbox/authz`
(`deploy/Caddyfile`), and the edge's `forward_auth` sends the browser's `Cookie` to it.

| Answer | When |
|---|---|
| `204`, `X-Jbx-Role: controller` | a live seat, and the lock owner |
| `204`, `X-Jbx-Role: viewer` | a live seat |
| `401` | the session cookie twice |
| `403` | no cookie, an invalid session, not allowlisted, no session running, a Stop under way, or no live seat |
| `503` | Redis unreachable |

Refusals carry the static HTML "Not seated. Use the shelf." and `Cache-Control: no-store`. There
is never a `Location` or a `Set-Cookie`, so the frame never navigates to the shelf or to Google.
It holds no secret and returns only a role.

## Frame policy

The `:80` site sends `Content-Security-Policy: frame-ancestors 'self'` and
`X-Frame-Options: SAMEORIGIN` on every response, so no other origin (the stream host included)
can frame any page of the app. It is `'self'` rather than `'none'` because the vault's file
preview frames `/svc/vault` downloads from the same origin. The shelf frames the stream with
`sandbox="allow-scripts allow-same-origin allow-pointer-lock"`, `allow="autoplay"`
and `referrerpolicy="no-referrer"`. The frame is not granted `fullscreen`: the shelf's own button
fullscreens the element around the frame from the parent page, and the stream cannot take the
screen by itself (its `requestFullscreen` is refused by the permissions policy). The stream host sends
`frame-ancestors https://jackbox.martin.cam` (edge Caddy, plan 6.2).

## Redis ACL for the agent

`deploy/compose.data.yml` gives Redis its `command` as separate argv elements, so the agent gets
a user that may only subscribe to commands and publish replies (plan 5.5, tested on Redis 7.4.2,
and the compose interpolation with `docker compose config`):

```yaml
command:
  - redis-server
  - --requirepass
  - ${REDIS_PASSWORD:?set REDIS_PASSWORD}
  - --user
  - jackbox
  - "on"
  - ">${REDIS_JACKBOX_PASSWORD:?set REDIS_JACKBOX_PASSWORD}"
  - resetchannels
  - resetkeys
  - -@all
  - +ping
  - +auth
  - +hello
  - +quit
  - +unsubscribe
  - "(+subscribe &jackbox:cmd)"
  - "(+publish &jackbox:reply)"
```

So `REDIS_JACKBOX_PASSWORD` must be in `/opt/cnet/.env` for compose to start Redis at all.

Each token must be its own element. Do not use an aclfile (plan 5.5 explains why). The agent
connects with `enableReadyCheck: false`, because the ready check calls `INFO`, which the user is
refused.

## Turning it on

1. `/opt/cnet/.env`: set the variables above; restart the API and the web app.
2. `deploy/Caddyfile`: replace `<NITRO_IP>`, copy it to `/etc/caddy/Caddyfile` in CT 110, reload.
3. Cloudflare tunnel: add `jackbox.martin.cam → http://localhost:80` above the 404 rule, and the
   DNS CNAME to the tunnel; restart cloudflared. The stream host has its own tunnel on the edge VM.
4. Redis: with `REDIS_JACKBOX_PASSWORD` in `.env`, `docker compose -f deploy/compose.data.yml up -d`.

## Listeners

Outside development the web app (`3001`), the API (`4000`) and realtime (`4002`) listen on
`127.0.0.1` only (plan 5.6): Caddy is their one caller, so the LAN cannot reach them around
Caddy's headers and routing. `WEB_HOST`, `API_HOST` and `REALTIME_HOST` name another address if
one is ever needed; `NODE_ENV=development` keeps every interface. The host-resident agents
(neural-bridge, cnet-bayd, host-publish) only talk to Redis on the LXC's LAN address, which stays
as it was. The authz listener has always been loopback (`JACKBOX_AUTHZ_HOST`).

## Local development

```bash
bun run db:start      # or any Postgres and Redis, via DATABASE_URL and REDIS_URL
bun run jackbox:dev
open http://cnet.localhost:8080/__dev/signin
```

`apps/api/scripts/jackbox-dev.ts` runs the API and the web app with the Jackbox variables set, a
fake launch agent on the Redis channel (`apps/api/test/jackbox/fake-agent.ts`), a fake edge that
asks the real authz listener and serves a test-card "stream" (`fake-edge.ts`), and a front door
on `:8080` that does what Caddy and the tunnels do: `cnet.localhost` is martin.cam,
`jackbox.cnet.localhost` the shelf, `stream.cnet.localhost` the stream host. The cookie's
Domain is `cnet.localhost`. `/__dev/signin` replaces Google and signs a session for an
allowlisted email (`VAULT_ALLOWLIST`, or three dev accounts by default, Martin's superuser one
included). It refuses to run with `NODE_ENV=production`.

The tests in `apps/api/test/jackbox/` use the same fakes against a real Redis.
