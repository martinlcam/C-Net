# Sessions and revoking them

A session is a 30-day JWT in the session cookie, signed with `AUTH_SECRET` and re-signed by
next-auth whenever the browser refreshes it. The API verifies it on every request.

## The cookie

The cookie is `__Host-cnet.session-token`: host-only on martin.cam, so no other `*.martin.cam`
host is ever sent it, and none can set one (`NODE_ENV=development` keeps next-auth's own names).
next-auth's other sign-in cookies are `__Host-` too: the PKCE verifier, state, nonce and callback
URL (`apps/web/lib/auth-cookies.ts`; `@auth/core` makes them `__Secure-`, which a sibling host
could plant), and the CSRF token, which `@auth/core` already names `__Host-authjs.csrf-token`.

Browsers that still hold an older session cookie (`__Secure-cnet.session-token` on
`Domain=.martin.cam`, or next-auth's `__Secure-authjs.session-token`) are moved to the new name
on their next page load on martin.cam, without signing in again, but only until 2027-01-31
00:00 UTC, only when they have no `__Host-` session cookie at all, and only if the token
verifies, has not expired, is allowlisted and is not revoked. The old cookies are expired either
way (`apps/web/lib/session-move.ts`, `/api/session-move`). From that date the old names are only
expired. Until then a page on a sibling host that holds a friend's valid token could plant it as
the old cookie and have it moved; this is accepted (docs/jackbox.md, "Cookies").

The Jackbox hosts never see this cookie. jackbox.martin.cam gets its own shelf session by a
one-time hand-off, and the stream host gets a 3-minute seat cookie (docs/jackbox.md). Both carry
the `sid` of the sign-in they came from, so revoking it ends them too. Besides expiry,
there are three ways a session ends:

| How | Ends | Where |
|---|---|---|
| Sign out | that browser's session, recorded as revoking its `sid` | the Sign out button (next-auth `signOut`) |
| Revoke one session | that browser's session only | `POST /svc/auth/sessions/revoke {sid}` |
| Sign out everywhere | every session of an email, old ones included | Vault Admin button, or `POST /svc/auth/sessions/revoke-all {email}` |
| Take the email off `VAULT_ALLOWLIST` | every session of the email, until it is put back | `/opt/cnet/.env`, then restart |
| Rotate `AUTH_SECRET` | everyone's session | `/opt/cnet/.env`, then restart |

## How it works

- Every sign-in gets a session id: the web's jwt callback (apps/web/lib/session-revocation.ts)
  stamps a random `sid` claim into the token and records it in `auth_sessions`.
- Revoking a session sets `revoked_at` on its row. "Sign out everywhere" writes a cutoff for the
  email in `auth_session_cutoffs` and marks its rows revoked. Any token for that email issued at
  or before the cutoff is refused, with or without a `sid`.
- The rule is `isRevoked` in packages/core/src/auth/revocation.ts. The API
  (apps/api/src/lib/revocations.ts) and the web each keep the revoked sids and cutoffs from the
  last 31 days in memory, reloaded every 5 s. A revocation applies at once on the API that made
  it, and within 5 s on the web and on the stream authz.
- On the API, a revoked token gets `401`. If the list has never loaded since the API started
  (Postgres down), every session gets `503`, because the API cannot tell a revoked one from a
  good one. On the web, a revoked token makes `auth()` see no session, and `/api/auth/session`
  clears the cookie. If the web has never loaded the list it lets the session through and logs:
  it only renders pages, and the API guards every action. The Jackbox paths fail closed: the
  shelf's and martin.cam/jackbox/go's data and actions are API calls (`503`), and the hand-off
  claim, the seat exchange and the stream authz answer `503` too. The session move does not
  move a token while the list cannot be read.
- Signing out revokes the session's `sid` (next-auth's `signOut` event,
  `revokeOnSignOut` in apps/web/lib/session-revocation.ts), so whatever was handed on from that
  sign-in ends with it: the Jackbox shelf session and seat cookie, and any copy of the cookie.
- Tokens issued before session ids existed carry no `sid`. They keep working until they expire,
  and they can only be ended with "Sign out everywhere". The next sign-in gets a `sid`.
- Revoking ends the sign-in's Jackbox shelf session at its next call, and its seat cookie at
  the next authz or seat renewal (within 3 minutes at most). A stream that is already open is
  not cut off by revoking. The authz listener is only asked when a page connects. To end a watcher's stream at once, also kick them from the shelf
  (docs/jackbox.md), which makes the agent recheck the open pages.

## From the command line

The routes are for the superuser only. Use your own session token, the value of the
`__Host-cnet.session-token` cookie on martin.cam (devtools → Application → Cookies), as a
Bearer token:

```sh
TOKEN='<your session cookie value>'
# Every recorded session of an email, newest first; "current": true is the one you are using.
curl -s -H "Authorization: Bearer $TOKEN" \
  'https://martin.cam/svc/auth/sessions?email=friend@example.com'
# End one session.
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"sid":"<sid from the list>"}' https://martin.cam/svc/auth/sessions/revoke
# End every session of an email.
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"email":"friend@example.com"}' https://martin.cam/svc/auth/sessions/revoke-all
```

A request with no `Origin` or `Sec-Fetch-*` headers, like curl's, passes the origin gate. So a
copied session cookie works from any client until it is revoked or expires.
