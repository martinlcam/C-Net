# Jackbox shelf (jackbox.martin.cam)

The C-Net side of the Jackbox cabinet: the shelf page and its own sign-in, the session lock and
seats, the command channel to the launch agent on the Nitro, and the authz and seat-exchange
endpoints the stream host's edge uses. The game VM, the edge VM, the launch agent and the Nitro
firewall are not in this repo.

Nothing here does anything until `JACKBOX_CMD_SECRET` and `JACKBOX_SEAT_SECRET` are both set.
Until then the shelf and `/jackbox/go` are 404, the jackbox host is not routed, the
`/svc/jackbox/*` routes answer 404, and the authz listener does not open.

The login cookie never leaves martin.cam. It is host-only there, so neither jackbox.martin.cam
nor the stream host (stream.martin.cam, on the less trusted edge VM) is ever sent it. The shelf
host has its own session, handed over from martin.cam with a one-time code, and the stream host
has its own seat cookie, which lives 3 minutes and is good only for one seat in one game.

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
| `JACKBOX_CMD_SECRET` | `openssl rand -hex 32` | Signs commands and replies on the Redis channel. The same value goes in the Nitro's `/etc/jbx/agent.env`. Do not reuse the bayd secret. |
| `JACKBOX_SEAT_SECRET` | `openssl rand -hex 32` | Signs the hand-off codes, shelf sessions, seat tickets and seat cookies (below). Read by the API and the web app; nothing else has it. Must differ from `JACKBOX_CMD_SECRET` and `AUTH_SECRET`/`NEXTAUTH_SECRET`, or the feature stays off and the API logs why. Changing it signs everyone out of the shelf (they are handed over again at once) and ends every seat cookie. |
| `JACKBOX_URL` | `https://jackbox.martin.cam/` (default) | The shelf. Its origin is the only one the hand-off lands on and the only one the seat exchange answers. |
| `JACKBOX_STREAM_URL` | `https://stream.martin.cam/` (default) | The iframe's `src`. http(s) only. The seat exchange is `/_jbx/seat` on its origin. |
| `JACKBOX_VIEWER_CAP` | `6` (default) | Seats, the owner's included. `SET jackbox:cap N` in Redis overrides it live. |
| `JACKBOX_PACKS` | e.g. `pp3,pp7,quiplash3` | The packs installed on the game VM. Unset: every pack in `packages/core/src/jackbox/packs.ts` is offered. |
| `JACKBOX_AUTHZ_HOST` / `JACKBOX_AUTHZ_PORT` | `127.0.0.1` / `4005` (defaults) | The authz listener. Keep it on loopback; Caddy's `:8443` site is its only caller. |
| `REDIS_JACKBOX_PASSWORD` | `openssl rand -base64 32` | Required by `deploy/compose.data.yml` for the agent's Redis user, and in the agent's own env. C-Net's apps do not read it. |
| `ALLOWED_PAGE_ORIGINS` | unset | The origin gate already allows `https://jackbox.martin.cam` by default. |
| `NEXT_PUBLIC_SITE_URL` | `https://martin.cam` | The only origin a hand-off code is accepted from, and where the shelf sends anyone without a shelf session. |

`AUTH_COOKIE_DOMAIN` is gone: remove it from `.env`. Nothing reads it.

## Cookies

| Cookie | Host | Holds | Life | SameSite |
|---|---|---|---|---|
| `__Host-cnet.session-token` | martin.cam | the login (docs/sessions.md) | 30 days | Lax |
| `__Host-jbx-shelf` | jackbox.martin.cam | the shelf session | 12 h | Lax |
| `__Host-jbx-seat` | stream.martin.cam | one seat in one game | 3 min | Strict |

All three are `Secure`, `HttpOnly`, `Path=/` and have no `Domain`: the `__Host-` prefix makes the
browser refuse them otherwise, and refuse any cookie of that name set by another host. So no
`*.martin.cam` page can plant one for another host, and no host is sent another's.

Upgrading signs nobody out, until 2027-01-31. Before this, the login was
`__Secure-cnet.session-token` on `Domain=.martin.cam`, so every subdomain got it, and before
that next-auth's host-only `__Secure-authjs.session-token`. On martin.cam, a page load that
carries one of those and no `__Host-cnet.session-token` at all goes through
`/api/session-move` (`apps/web/lib/session-move.ts`), which copies the token into the new
cookie only if it verifies with `AUTH_SECRET`, has not expired, is for an allowlisted email and
is not revoked (and copies nothing while the revocation list cannot be read). Either way it
expires the old cookies (`Domain=martin.cam` for the shared one) and sends the browser back. A
request that already has a `__Host-` session cookie has the old ones expired and nothing
copied. A hand-off claim on jackbox.martin.cam also expires the shared cookie.

The move ends in code: from 2027-01-31 00:00 UTC (`SESSION_MOVE_ENDS_MS`) nothing is copied and
the old names are only expired. A token lives 30 days from its last refresh, so none from before
the cutover is valid by then.

Until that date one hole is left open, and it is accepted: a page on any `*.martin.cam` host
can still set the old wide cookie on `Domain=martin.cam`, and can push a browser's
`__Host-` cookie out by filling its cookie jar. If that page holds a valid token of someone on
the allowlist (a friend's), martin.cam will move it, and the browser is signed in to martin.cam
as that person. Only a token that is still good and not revoked can be planted this way, and
only until the end date.

Until a browser has been to martin.cam or claimed a shelf session, it still sends its old shared
cookie to the stream host, but nothing reads it there: authz takes only the seat cookie. Tokens
that were sent to the stream host before the cutover stay valid as `Bearer` tokens on the API
until they expire; see "Cutover" for ending them.

The seat cookie is `SameSite=Strict`, yet the iframe sends it: jackbox.martin.cam and
stream.martin.cam are the same site (the same registrable domain, martin.cam), so the frame's
requests are same-site, and the fetch that sets it is a same-site request too. Safari's
tracking prevention (ITP) and its third-party cookie blocking only touch cookies of a different
site from the top page. Here it is the same site, so the cookie counts as first-party on iOS
too. This is reasoning, not tested on an iPhone.

## Sign-in on the Jackbox hosts

1. A visitor opens `https://jackbox.martin.cam/` with no shelf session. `apps/web/proxy.ts`
   answers `303` to `https://martin.cam/jackbox/go`.
2. `/jackbox/go` on martin.cam needs the login. Without one it sends the visitor to sign in,
   with `callbackUrl=/jackbox/go`, and they come back here.
3. Signed in and allowlisted, the page calls `POST /svc/jackbox/handoff` (login cookie, origin
   gate as any API write) for a hand-off code. The code carries the account's display name, cut
   to 64 characters with control characters removed (`shelfDisplayName`), so a long Google name
   still makes a code that verifies. It submits that code in a form `POST` to
   `https://jackbox.martin.cam/svc/jackbox/claim`. The code is in the body, never in a URL, so it
   is not in history, logs or a `Referer`.
4. The claim (`apps/api/src/jackbox/claim.ts`, a plain Express route, before the tsoa ones) needs
   `Origin: https://martin.cam` and a code that verifies, is a hand-off code, and is under 30 s
   old. The code's id is burnt in Redis (`SET NX`) before anything else, so it works once. The
   sign-in it came from must still be allowlisted and not revoked. It answers `303` to the shelf
   with `Set-Cookie: __Host-jbx-shelf`, `Referrer-Policy: no-referrer` and
   `Cache-Control: no-store`. A refusal is a small `403` page with a link back to
   `/jackbox/go`; a body over 4 kB is `413`.
5. On the jackbox host (`/svc` goes to the API in Caddy, as on martin.cam), every path except
   `/api/`, `/_next/`, robots, sitemap and static files is rewritten to `/jackbox`. The page checks the shelf session on the server. With an
   invalid or expired one it starts the hand-off again; with one off the allowlist it shows the
   sign-in error.

### Link previews

A link to jackbox.martin.cam unfurls as the shelf's own card (`apps/web/lib/jackbox-card.ts`), not
the site's. Two pages carry it, both static metadata only, with no shelf, session or API data:

- For a `GET` or `HEAD` with no shelf session from a link-preview bot (`LINK_PREVIEW_BOT_RE` in
  `proxy.ts`: Facebook and iMessage, X, Slack, Discord, LinkedIn, WhatsApp, Telegram and more),
  the proxy serves `/jackbox/card` in place of the `303`. Some of those bots heed robots.txt,
  which disallows `/auth/`, so they would never reach step 2's sign-in page.
- Any other client follows the redirects to `martin.cam/auth/signin?callbackUrl=/jackbox/go`,
  and the sign-in page wears the same card for that `callbackUrl`.

The image is `apps/web/app/jackbox/opengraph-image.tsx`, always linked on martin.cam
(`/jackbox/opengraph-image`), where it needs no cookie; on the jackbox host that path is the
shelf's like any other. Chat apps cache a preview, so a link shared before a change can keep its
old card for a while.

Every `/svc/jackbox/*` route except `handoff` is authenticated by the shelf session alone
(tsoa's `jackbox` scheme, `jackboxAuthentication` in `auth.middleware.ts`). The login cookie and
`Authorization: Bearer` do not count there. The session carries the `sid` and issue time of the
martin.cam sign-in it came from. Every call checks the allowlist and the revocations, so
revoking that sign-in, "Sign out everywhere", or taking the email off the allowlist ends the
shelf session within the 5 s the revocation list takes to reload. So does a normal sign-out on
martin.cam: next-auth's `signOut` event revokes the `sid` of the sign-in it ends
(`revokeOnSignOut`, `apps/web/lib/session-revocation.ts`), and the shelf session and seat
cookie carry that `sid`. If Postgres cannot be written at that moment, the sign-out still clears
the login cookie, logs, and the shelf session lasts its 12 h. A sign-in from before session ids
has no `sid` to revoke; "Sign out everywhere" ends it.

All four tokens (hand-off code, shelf session, seat ticket, seat cookie) are
`base64url(JSON).base64url(HMAC-SHA256)` with `JACKBOX_SEAT_SECRET`
(`packages/core/src/jackbox/seat.ts`). The kind is in the signed bytes, so one kind is never
taken for another, and a token claiming a longer life than its kind allows is refused.

| Token | Life | Made by | Spent by |
|---|---|---|---|
| hand-off code | 30 s, once | `POST /svc/jackbox/handoff` on martin.cam | the claim |
| shelf session | 12 h | the claim | every shelf call |
| seat ticket | 30 s, once | `POST /svc/jackbox/join` | the seat exchange |
| seat cookie | 3 min | the seat exchange | authz |

## The seat cookie

Each join (on load, then every 20 s while the page is visible) answers with a seat ticket bound
to the game's `sid`, the email, the role (controller for the game's owner) and the shelf
session's sign-in. The shelf posts the ticket to `https://stream.martin.cam/_jbx/seat`, as
`text/plain` with credentials and `referrerPolicy: "no-referrer"`. That is a simple CORS request,
so there is no preflight. The edge passes it, and nothing else, to CT 110's `:8443` site, which
hands it to the authz listener's `POST /jackbox/seat`. That listener checks:

- `Origin` is the shelf's;
- the ticket verifies, is a ticket, and is under 30 s old;
- its id is unspent (burnt in Redis, `jackbox:ticket-used:<id>`);
- the sign-in still holds;
- the game is the one running and not stopping;
- the email holds a live seat and is not kicked.

It then answers `204` with CORS for the shelf's origin and
`Set-Cookie: __Host-jbx-seat` (3 min). Anything else is `403`, with CORS headers only for the
shelf's own origin, so another page cannot even see the answer.

Before the body is read, the exchange is rate limited: 30 a minute per address
(`CF-Connecting-IP`, which the edge passes on) and 300 a minute in all, so varying that header
does not get round it (`EXCHANGE_LIMITS` in `authz-server.ts`). Past that it is `429` with
`Retry-After`. A body over 2 kB is `413`: a `Content-Length` over it is refused without reading
the body, and a body sent without one is cut off once it passes 2 kB. A seated tab spends one
ticket on load and one every 20 s. The shelf shows "Could not
reach the stream." when the exchange fails.

So a kicked or revoked watcher, or one whose seat lapsed or whose game ended, gets no new seat
cookie, and authz refuses the one they have at once. The cookie itself runs out within 3
minutes. A stream that is already open is cut by the recheck, as before.

## The cookie and the anti-swap rule

A page on a sibling host could once plant a second `__Secure-cnet.session-token` with a more
specific `Path`, which the browser sends first. `__Host-` cookies cannot be set by another host,
and no longer have a `Domain` to plant on, but the old rule stays:

- the API's `extractToken` takes only `__Host-cnet.session-token` outside development, and a
  request that carries it twice gets `401`;
- the shelf session and the seat cookie are refused when sent twice (`401`), on the API and on
  authz, and the shelf page renders "Two sign-ins at once" with no account;
- the old cookie names are never read as a session. On martin.cam, until 2027-01-31, one whose
  token fully verifies may be moved into the `__Host-` cookie when there is none (above); after
  that they are only expired.

`Authorization: Bearer` still comes first in the API, as before, except on the shelf routes.

## API (`/svc/jackbox/*`, shelf session required)

| Route | |
|---|---|
| `GET status` | `{state, pack, owner, youAreOwner, seated, seatsUsed, cap, canStart, canStop, canModerate, error, packs, seatHolders?, kicked?}`. `owner` is a display name; `seatHolders` and `kicked` (emails) only for the superuser. |
| `POST start {pack}` | `422` for a pack not installed; `409` when offline, busy, or someone else just started one. |
| `POST stop`, `POST restart` | The owner or the superuser. The superuser may also clear an `error` with no session. |
| `POST join` | Takes or renews a seat for 60 s and answers with a seat ticket. `409 full` when the cap is reached; `403` for someone kicked from this session. The shelf renews every 20 s while the page is visible. |
| `POST leave` | Frees the seat; sent on `pagehide` with `fetch(..., {keepalive: true})`. |
| `POST handoff` | On martin.cam, with the login (the one route here that takes it). A hand-off code for the claim. |
| `POST claim` (form, `code`) | On jackbox.martin.cam, from martin.cam's page. See the sign-in steps. |
| `POST kick {email}`, `POST unkick {email}`, `POST recheck` | Superuser. `kick` drops the seat and keeps that email out of this session (join and authz refuse it) until the session ends or `unkick`; `recheck` sends `recheck` so the agent drops pages whose seat is gone. |

Each user may call `start`, `stop` and `restart` 4 times a minute each, `join` 20 times, `handoff`
10 times, and the superuser's `kick`, `unkick` and `recheck` 20 times together; the claim
takes 30 attempts per address in 10 minutes; past that the answer is `429`, which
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
| `jackbox:ticket-used:<id>` | a hand-off code or seat ticket already spent | `PX` twice its life |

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

## Authz and the seat exchange (for the stream host's edge)

The API opens a second listener on `JACKBOX_AUTHZ_HOST:JACKBOX_AUTHZ_PORT` (`127.0.0.1:4005`)
that serves only `GET /jackbox/authz` and `POST /jackbox/seat`. It is not reachable through
`/svc` on the `:80` site. CT 110's Caddy exposes both to the edge on
`https://192.168.1.84:8443/svc/jackbox/authz` and `/svc/jackbox/seat` (`deploy/Caddyfile`). The
edge's `forward_auth` sends the browser's `Cookie` to authz. It proxies `POST /_jbx/seat` to the
exchange, with no `Cookie`, and lets the exchange's `Set-Cookie` through on that path only.

Authz reads `__Host-jbx-seat` and nothing else:

| Answer | When |
|---|---|
| `204`, `X-Jbx-Role: controller` | a seat cookie for the controller, whose email is the lock's owner, with a live seat |
| `204`, `X-Jbx-Role: viewer` | any other good seat cookie with a live seat |
| `401` | the seat cookie twice |
| `403` | no seat cookie, an invalid or expired one, a revoked or no longer allowlisted sign-in, another game's, no game running, a Stop under way, a kicked email, or no live seat |
| `503` | Redis unreachable, or revocations never loaded |

Refusals carry the static HTML "Not seated. Use the shelf." and `Cache-Control: no-store`.
Authz never answers with a `Location` or a `Set-Cookie`, so the frame never navigates to the
shelf or to Google. It holds no secret and returns only a role.

The edge VM's Caddyfile (plan 6.2, not in this repo) needs this in its `http://:8080` site: the
exchange in its own `handle`, the existing `route` wrapped in another, and `-Set-Cookie` kept
everywhere but the exchange.

```caddy
	handle /_jbx/seat {
		@notpost not method POST
		respond @notpost 405
		request_header -Cookie
		request_header -Authorization
		request_header -X-Jbx-Role
		rewrite * /svc/jackbox/seat
		reverse_proxy https://192.168.1.84:8443 {
			header_up Host {upstream_hostport}
			transport http {
				tls_trust_pool file /etc/caddy/ct110-root.crt
			}
		}
	}
	handle {
		route {
			# ... the existing route, unchanged ...
		}
	}
	@notseat not path /_jbx/seat
	header @notseat -Set-Cookie
	header {
		-Service-Worker-Allowed
		-Clear-Site-Data
		>Content-Security-Policy "frame-ancestors https://jackbox.martin.cam; sandbox allow-scripts allow-same-origin allow-pointer-lock"
		>Cache-Control "private, no-store"
	}
```

## Frame policy

The `:80` site sends `Content-Security-Policy: frame-ancestors 'self'` and
`X-Frame-Options: SAMEORIGIN` on every response, so no other origin (the stream host included)
can frame any page of the app. It is `'self'` rather than `'none'` because the vault's file
preview frames `/svc/vault` downloads from the same origin. The shelf frames the stream with
`sandbox="allow-scripts allow-same-origin allow-pointer-lock"`, `allow="autoplay"`
and `referrerpolicy="no-referrer"`. The frame is not granted `fullscreen`: the shelf's own button
fullscreens the element around the frame from the parent page, and the stream cannot take the
screen by itself (its `requestFullscreen` is refused by the permissions policy). The stream host sends,
on every answer (edge Caddy, plan 6.2):

```
Content-Security-Policy: frame-ancestors https://jackbox.martin.cam; sandbox allow-scripts allow-same-origin allow-pointer-lock
```

`frame-ancestors` keeps any other page from framing the stream. `sandbox` applies the same
sandbox as the iframe's attribute to the stream's own documents, so they stay sandboxed even when
opened outside the frame (no popups, forms, top navigation or downloads). Keep both: pasting
only `frame-ancestors` drops the sandbox.

### Full screen on the shelf

Full screen is always the shelf's own, on the screen element around the frame
(`apps/web/app/jackbox/fullscreen.ts`):

- **F** toggles it, as the button does, while the shelf's document has focus. It is left alone
  with Ctrl, Cmd or Alt held, on a held-down repeat, and in a text field, select or editable
  region. Once the stream frame has been clicked, key presses go to the stream's document on
  its own origin and the shelf never sees them: F then reaches the game, not the shelf. Esc
  still leaves full screen (the browser does that itself), and a click anywhere on the shelf
  outside the picture gives F back. Nothing takes focus back from the game by itself, as the
  controller types there.
- **Picking a box** shows the screen, starting, in the click itself, and takes it full screen
  there once. It is not done again when the game comes up, after leaving full screen, on a
  reload into a running game, or for anyone joining a game someone else started. It is
  skipped with `prefers-reduced-motion: reduce`, and fails silently where element full screen
  is missing or refused (iPhone Safari): the start goes ahead either way.
- **The console** (`console.tsx`, `use-console.ts`) is driven by the same pick. Its box waits
  for the browser's answer to that request (`fullscreenchange` or `fullscreenerror`, 1.5 s at
  most) before it moves: in full screen it comes in over the side edge nearest the box that
  was picked, as the shelf is no longer in view; otherwise it flies up from its place on the
  shelf. An eject plays where the screen is. When the machine is idle again the shelf leaves
  full screen itself, and the box flies home once the page is back.
- **The insert** is slow on purpose, at the owner's request: the start call goes out in the
  click itself, before the stage is even drawn (`pick.ts`), so the machine (3 to 20 s to come
  up) is loading the whole time the box is going in, and the wait once it is home is short or
  none. Every time is in one table, `INSERT_MS` in `console-phase.ts`, with its easing
  (`INSERT_EASE`, in and out); it is the one motion on the site allowed past the 300 ms rule.

  | Step | Phase | ms |
  | --- | --- | --- |
  | From the shelf (or the screen's edge) to a little above the slot | `flying` | 1400 |
  | Hanging there, settling down into line with the slot | `aligning` | 450 |
  | The slow push most of the way in, behind the slot's front wall | `seating` | 1100 |
  | The last bit home, and the click (the machine takes the push) | `latching` | 250 |
  | LOADING at least this long once home, however fast the machine | `booting` | 400 |

  That is 3.2 s from the click to the click home (a pick that goes full screen also waits for
  the screen first, as before). READY, and the play key, come only when the box is home and
  LOADING has had its beat **and** the machine reports running: until then the stage is drawn
  as starting whatever the machine says (`stageState`), so a machine that is quick shows
  INSERT, LOADING for 0.4 s, then READY, and one that is slow holds LOADING until it runs. A
  start refused while the box is in the air (a 409, the seats full) lets it arrive, then turns
  it away from above the slot (`rejecting`) without pushing it in; one refused during the
  line-up or the push brings it back up from where it is. A machine error is shown once the
  box is home, as the fault. Reduced motion keeps the short path: every step at once. The way
  out (eject, the flight home) keeps its 150 and 300 ms beats.
- **The bookcase** (`bookcase.tsx`, `bookcase.module.css`) is an old walnut bookcase drawn in
  CSS: a cornice that stands out past the sides, a base with two bracket feet, shelf boards with
  a worn front edge, and dark back boards in each cubby so the boxes stand out. Its wood is four
  small SVG tiles in `app/jackbox/wood/` (4.3 KB gzipped together), flat-colour grain to match
  the traced console, drawn by `scripts/jackbox-shelf-wood/wood.py` (its README says how) and
  bundled by Next from the CSS. Nothing in it is anyone else's art. The cornice and base sit in
  margins outside the carcass, so the cubbies, and every box's size and place in them, are as
  `bookcase-layout.ts` sets them.
- **The console's drawing** is a trace of one picture,
  `scripts/jackbox-console-trace/console-source.png`: an isometric machine in flat colours with dark outlines. It is not drawn in code and must
  not be redrawn, restyled or recoloured: to change it, change the picture and trace it again
  (`scripts/jackbox-console-trace/README.md` has the steps and the measured match). The trace
  is one static sheet, `public/jackbox/console.svg` (136 KB, 41.5 KB gzipped, a day's
  `Cache-Control`), whose layers the page puts up with `<use href="/jackbox/console.svg#id">`
  (`console-art.tsx`, measured in `console-draw.ts`): `base` (the machine with its slot
  empty), `cart`, the two keys each as a seat and a top, the slot light's two bars and the
  deck's window. From back to front: `base`, the cartridge, then `base` again clipped to
  everything below the slot's near wall (`FRONT_CLIP`), which is what hides the cartridge's
  foot as it goes in. The inside of the slot (two bands of wall and black) and the cartridge's
  foot (its sides carried straight down) are the only parts not in the picture.
  - **The stage** is one flat light colour, `#f6efe2`, with no gradient and no glow. The
    picture was drawn on white with black outlines and a black shadow side: on a dark stage
    its outline and its whole lower right edge are lost.
  - **Size.** The picture's window (`VIEW`, 570 x 606 of its 740 x 740) is as large as fits
    the stage. On a phone the stage is square while the console shows, and 16:9 once the
    stream is up.
  - **Status.** The deck's window is a light, not a word: dim grey when off, amber and
    blinking while loading, green when ready, red on a fault. The slot light's two bars go
    with it. The word (INSERT, LOADING, READY, ERROR, EJECT) is on a chip in the stage's
    corner (bottom left; top left on a phone).
- **The cartridge** is the picked pack, in the picture's own traced shape. Party Packs 1 to
  11 wear their real cover on the label (Martin's decision, for his own sign-in-only shelf of
  packs he owns); Party Pack 12 and the seven other titles keep the picture's own label, its
  three bars, with the pack's short mark on a small plate. `CART_LABEL` in `cart-cover.ts` is
  the one switch: `"cover"` (as shipped) uses the picture `public/jackbox/covers/<id>.webp` of
  each pack named in `PICTURED`; `"drawn"` fetches no picture.
  - **Set into the drawing.** The label is seen at an angle, so the cover is too: the whole
    480 x 460 picture is laid on the label's parallelogram by one affine `transform`
    (`labelMatrix`), clipped to the label's traced shape, with the label's traced outline
    drawn over its edge. It is part of the cartridge's own drawing (`CartArt`), so it goes
    wherever the cartridge goes: the flight, the seat, the latch, the eject, the way home and
    the change from box to cartridge.
  - **Colours.** The cartridge's four plastics (face, top, side, and the ring round the label)
    are the picture's own unless the pack gives others: a cartridge with a cover takes them
    from the cover (`PICTURED`, picked by eye), the others from the shelf box's palette
    (`cartTint`: flat tones, the face lightest and the side darkest, as in the picture). The
    machine itself is never tinted. The box on the shelf keeps its own colours.
  - **Fallback.** A picture that is missing or fails to load leaves the picture's own label
    (`labelShown`). While a picture is still on its way the label is blank and the picture
    fades in (150 ms) when it comes.
  - **Loading** (`cover-load.ts`). No cover is fetched with the page. The cover of the box
    under the pointer, the finger or the keyboard focus is fetched then, so it is decoded and
    kept before the click's flight has turned the box into a cartridge; the cover of a pack
    already in the machine is fetched when the stage is first drawn. A phone fetches the one
    it picks, not all eleven. They are served with a day's `Cache-Control` (`next.config.js`).
  - **The pictures.** Each is cut from the pack's Steam library capsule (`library_600x900_2x.jpg`,
    600 x 900, from Steam's CDN under the app id below), copyright Jackbox Games, Inc., used
    here on the owner's private shelf and not covered by this repository's licence. Each is cut
    by hand to the label's 48:46 and saved at 480 x 460 as WebP (quality 74), 288 KB together:

    | File | Size | Steam app | Cut from the capsule (x, y, width x height) | What is in it |
    | --- | --- | --- | --- | --- |
    | `pp1.webp` | 53.2 KB | 331670 | 8, 35, 590 x 565 | the stencilled title, the top two boxes |
    | `pp2.webp` | 28.9 KB | 397460 | 0, 30, 600 x 575 | the title and its 2, the top of the pile |
    | `pp3.webp` | 14.0 KB | 434170 | 80, 45, 460 x 441 | the title and its 3, the edge of one box |
    | `pp4.webp` | 18.6 KB | 610180 | 85, 55, 440 x 422 | the title and its striped 4 |
    | `pp5.webp` | 33.6 KB | 774461 | 40, 28, 545 x 522 | the red banner and the 5, the helmet |
    | `pp6.webp` | 19.8 KB | 1005300 | 70, 50, 475 x 455 | the title and the mint 6 on pink tiles |
    | `pp7.webp` | 18.1 KB | 1211630 | 10, 25, 450 x 431 | the balloon 7 and its two ribbons |
    | `pp8.webp` | 34.5 KB | 1552350 | 30, 345, 560 x 537 | the candle 8 and the title under it |
    | `pp9.webp` | 20.5 KB | 1850960 | 0, 8, 600 x 575 | the title, the cloud 9, the top billboards |
    | `pp10.webp` | 23.0 KB | 2216830 | 85, 8, 440 x 422 | the title and the starred 10 |
    | `pp11.webp` | 23.5 KB | 3364070 | 40, 110, 520 x 498 | the black disc with the title and the 11 |

    They are credited on `/attributions`. To add one for another pack: cut it the same way, put
    it in `public/jackbox/covers`, and name the pack in `PICTURED` with its two colours
    (`cart-cover.test.ts` checks every named file is there).
  The box turns into the cartridge in the air on the way from the shelf, and back on the way
  home.
- **The boxes on the shelf.** Every box stands on the shelf in its game's real art, traced as
  the console is (Martin's decision, as for the cartridges): flat colours, cleaned, then
  vtracer, so each face is a static SVG and not a photo. That is Party Packs 1 to 12, Party
  Starter, Naughty Pack, Survey Scramble, Quiplash, Quiplash 2 InterLASHional, Quiplash 3 and
  Drawful 2. Quiplash 3 has no Steam product of its own (it comes inside Party Pack 7 and the
  Party Starter), so its art is Jackbox's own, from its page on jackboxgames.com. A box whose
  trace fails to load is drawn. `BOX_FACE` in `box-face.ts` is the one switch: `"traced"` (as shipped) or `"drawn"`,
  which fetches nothing.
  - **What shows.** A box stands spine out, so its face is a tall strip four to five times as
    long as it is wide (60 px wide on a phone). A whole logo turned down it fills only a third
    of it, so each title is cut into its own pieces (its lines, its wordmark, its number) and
    they are laid along the face, each piece only moved, straightened and scaled, never
    redrawn: two lines side by side across the spine and the number standing upright at the
    foot, as large as the face's width allows, the whole running 55 to 90% of its length
    (`boxes.json` in the script says how, per box, and its README how far
    each runs). Behind is a strip of the cover's own
    artwork, turned with it and made calm (blurred hard, muted, four large shapes), or for
    Party Pack 12 the cover's commonest colour as a soft run, so the title stays in front. A
    traced box has no cap, foot or number badge (Martin, 2026-12-26: they matched nothing on
    the box); the logo says which game it is, and the button round the box is still named
    "Start Party Pack 9" and so on for a screen reader. A lying box (Drawful 2, Quiplash 3) is
    the same face turned, so its title reads left to right and its number is not stood upright;
    lying, it shows only the middle two thirds to three quarters of the face's length, so its
    title is kept there. `TRACED` holds only the colour at the
    trace's top end: the box's top sliver, and the face while the trace loads. The sheen, the
    box's size and its hover, pick and flight into the cartridge are as for a drawn box.
  - **Loading.** `public/jackbox/boxes/<id>.svg`, drawn with `<img loading="lazy">`, served
    with a day's `Cache-Control` (`next.config.js`): 833 KB together, 289 KB gzipped, 16 to 89
    KB each (6 to 29 KB gzipped). The page itself carries no more than the table.
  - **Fallback.** A trace that errors, before the page hydrates or after, turns its box into
    the drawn one, cap and foot and badge and all, for the rest of the visit (`failedFaces` in
    `bookcase.tsx`).
  - **The traces** come from the games' Steam art, copyright Jackbox Games, Inc., and not
    covered by this repository's licence: the title logo Steam lays over the library hero
    (`logo_2x.png`, or `logo.png` where there is no 2x), and the library hero, the cover's
    artwork without its title, behind it. Six titles come from elsewhere: pp3's logo sets
    PARTY PACK in black, lost on its black cover, so its title is cut from the library capsule,
    where it is white; Steam has no logo for pp11 or pp12, so pp11's title is cut from its
    store header, where it sits on flat black, and pp12's from its library capsule, keeping
    only its black and coral. Party Pack 7 and Quiplash 2 take the wordmarks on their pages at
    jackboxgames.com, the same art as their Steam logos at three to five times the size: pp7's
    has its ribbons clean, to cut out, and Quiplash 2's 2 is large enough there to stand alone.
    Quiplash 3, with no Steam art, takes its wordmark and its splash (the purple swirl, behind)
    from https://www.jackboxgames.com/games/quiplash-3. `scripts/jackbox-box-trace` makes them
    from one table (`boxes.json`, with each game's Steam app id or Jackbox page, and the address
    of each file from the Jackbox site), and its README has the steps, the pictures' addresses
    and what each box is cut from.

    | Box | Steam app | Title from | Laid out | On a phone |
    | --- | --- | --- | --- | --- |
    | `pp1` | 331670 | logo | the stamp's two lines end to end, straightened; its frame left out | reads |
    | `pp2` | 397460 | logo | two lines, straightened, then the 2 in its diamond | reads |
    | `pp3` | 434170 | capsule | two lines, then the 3 on its tag, upright | reads |
    | `pp4` | 610180 | logo | JACKBOX over PARTY PACK, then the striped 4, upright | reads |
    | `pp5` | 774461 | logo | the red banner, straightened, then the 5, upright | reads |
    | `pp6` | 1005300 | logo | JACKBOX over PARTY PACK, then the 6, upright | reads |
    | `pp7` | 1211630 | jackboxgames.com wordmark | the two ribbons (THE JACKBOX, PARTY PACK) straightened and stacked, then the whole logo, the 7 with its ribbons, upright | reads |
    | `pp8` | 1552350 | logo | the three lines, then the candle 8, upright | reads |
    | `pp9` | 1850960 | logo | THE JACKBOX over PARTY PACK, then the cloud 9, upright | reads |
    | `pp10` | 2216830 | logo | two lines, then the 10, upright | reads |
    | `pp11` | 3364070 | store header | THE JACKBOX over PARTY PACK, then the 11, upright | reads |
    | `pp12` | 4199960 | capsule | two lines, then the 12, upright | reads |
    | `party-starter` | 1755580 | logo | THE JACKBOX over PARTY STARTER; the neon frame left out | reads |
    | `naughty` | 2652000 | logo | JACKBOX over Naughty Pack, then the box, upright; the sign's black plate and frame left out | reads |
    | `survey-scramble` | 2948640 | logo | THE JACKBOX SURVEY over SCRAMBLE | reads |
    | `quiplash` | 351510 | logo | the green and blue lettering only, cracks and all; the bubble left out | reads, broken as the logo is |
    | `quiplash2` | 1111940 | jackboxgames.com wordmark | the QUIPLASH banner beside the InterLASHional ribbon, then the 2 with its own outline, upright | reads |
    | `quiplash3` | none (page) | jackboxgames.com wordmark | the QUIPLASH slab, then the clay 3; lying | reads |
    | `drawful2` | 442070 | logo | whole, kept to the part a lying box shows | reads |

    `box-face.test.ts` checks every trace is there, is paths only, is under 110 KB and has
    its box's whole face's shape, and pins the box sizes the traces were cut to: change
    `boxLook`'s sizes and trace again.
- **The two keys** are the picture's two round buttons on the deck, and real buttons: an
  unseen button lies over each, at least 44 px across however small the picture (on a phone
  the two grow away from each other, so they never overlap). The red one (the left of the
  two) ejects, for whoever may stop the game; the Eject button under the stage stays. The
  green one (the right, nearer the front) is how one joins a running game (or tries again
  when the seats were full): a ring leaves it now and then so it is found. Under the pointer
  a key's traced top goes down a little, and pressed it goes down to its seat.
- **Sound** (`console-sound.ts`, `use-console-sound.ts`): the console plays short recorded
  clips at its own moments: the slide as the box is pushed in (`seating`, 350 ms into the push,
  `INSERT_MS.slideSound`, and not at all if the push is cut short), the click home
  (`latching`), a bell when a boot this page watched ends (`ready`), the box coming out
  (`ejecting`), a double click for a refused start or a machine error, and a key for the two
  keys. Nothing is fetched or played before the visitor's first click or key press on the
  page; nothing plays while the stream is up, and a clip still sounding is stopped when it
  comes up. The speaker button in the picture's corner turns them off and on, remembered in
  `localStorage` (`jbx-console-muted`). Volume is 0.4. Reduced motion does not mute; it only
  drops the slide, as nothing travels then. No sound is synthesised. The clips are in
  `apps/web/public/jackbox/sounds`, mono 44.1 kHz MP3 at 96 kbit/s, 32.6 KB together, each
  cut from a CC0 1.0 recording on Freesound (the high-quality MP3 preview of it), faded at
  both ends and levelled to a peak near -3 dB:

  | File | Size | Cut | From | By |
  | --- | --- | --- | --- | --- |
  | `insert.mp3` | 5.3 KB | 1.48 s to 1.88 s | [Cartridge](https://freesound.org/people/CrimsonGalaxies/sounds/723363/) | CrimsonGalaxies |
  | `latch.mp3` | 2.5 KB | 1.24 s to 1.42 s | [Inserting and Removing GBA Cartridge](https://freesound.org/people/DexD73/sounds/677386/) | DexD73 |
  | `eject.mp3` | 7.2 KB | 3.18 s to 3.74 s | the same recording | DexD73 |
  | `key.mp3` | 2.2 KB | 0.06 s to 0.21 s | [Keyboard - Press down](https://freesound.org/people/Foxfire-/sounds/570754/) | Foxfire- |
  | `ready.mp3` | 11.9 KB | 0.04 s to 1.00 s | [toaster oven ding.wav](https://freesound.org/people/sethlind/sounds/265012/) | sethlind |
  | `refused.mp3` | 3.4 KB | 0.00 s to 0.25 s | [Relay 2](https://freesound.org/people/JoontheFloof/sounds/740252/) | JoontheFloof |

  CC0 asks for no credit; they are credited on `/attributions` all the same.
- **The host** (`host.ts`) is named under the stage, as `Host: NAME`, while a game is starting
  or running, to everyone looking at the shelf. It is the status's `owner`, which is already
  the display name of whoever started the game (their email's local part when the account has
  no name) and never the address; while one's own pick is still on its way, it is one's own
  name from the shelf token. It is outside the stage, so it is not shown in full screen.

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
   The edge VM: the Caddyfile change above, then reload its Caddy.
2. `deploy/Caddyfile`: replace `<NITRO_IP>`, copy it to `/etc/caddy/Caddyfile` in CT 110, reload.
3. Cloudflare tunnel: add `jackbox.martin.cam → http://localhost:80` above the 404 rule, and the
   DNS CNAME to the tunnel; restart cloudflared. The stream host has its own tunnel on the edge VM.
4. Redis: with `REDIS_JACKBOX_PASSWORD` in `.env`, `docker compose -f deploy/compose.data.yml up -d`.

## Cutover

In this order:

1. Deploy this code. Nothing changes yet for the Jackbox hosts while the `JACKBOX_*` secrets are
   unset.
2. At once: the server env (`/opt/cnet/.env`: set `JACKBOX_SEAT_SECRET`, remove
   `AUTH_COOKIE_DOMAIN`; restart the API and the web app), CT 110's `deploy/Caddyfile`, and the
   edge VM's Caddyfile (above). The edge must not keep forwarding the old cookie to authz, and
   authz no longer reads it.
3. `AUTH_SECRET` is not rotated. Instead, sessions that were sent to the stream host before the
   cutover (every account that opened the shelf while the login was on `Domain=.martin.cam`)
   are ended one email at a time with "Sign out everywhere" (docs/sessions.md). Those people
   sign in again; nobody else is signed out.
4. If the edge VM is ever suspected of having kept tokens, rotate `AUTH_SECRET`: it ends every
   session at once and signs everyone out.

Rolling the code back signs everyone out who has the new cookie: the old code reads only the old
names, and those have been expired. The old code also needs `AUTH_COOKIE_DOMAIN` back.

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
`jackbox.cnet.localhost` the shelf, `stream.cnet.localhost` the stream host, whose
`/_jbx/seat` it passes to the exchange as the edge does. Cookies are host-only, as in
production. The dev login cookie is next-auth's plain `authjs.session-token`; the shelf and
seat cookies keep their `__Host-` names, because Chrome and Firefox accept Secure cookies over
http on `*.localhost`. `/__dev/signin` replaces Google and signs a session for an
allowlisted email (`VAULT_ALLOWLIST`, or three dev accounts by default, Martin's superuser one
included), then goes through the hand-off to the shelf. It refuses to run with `NODE_ENV=production`.

The tests in `apps/api/test/jackbox/` use the same fakes against a real Redis.
