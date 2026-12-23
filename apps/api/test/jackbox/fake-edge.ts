/*
 * A stand-in for the edge VM's Caddy (plan 6.2), for tests and `bun run jackbox:dev`: every
 * request asks authz with the browser's Cookie header, as forward_auth does; a 204 with a role
 * gets the "stream", anything else gets authz's own answer, body and status unchanged. The
 * stream is a plain page that says which role it was let in as.
 */

export type FakeEdge = { port: number; stop: () => void }

export function startFakeEdge(authzUrl: string, port = 0): FakeEdge {
  const server = Bun.serve({
    port,
    hostname: "127.0.0.1",
    async fetch(req) {
      const auth = await fetch(authzUrl, {
        headers: { cookie: req.headers.get("cookie") ?? "" },
      }).catch(() => null)
      if (!auth) return new Response("Bad gateway", { status: 502 })
      const role = auth.headers.get("x-jbx-role")
      if (auth.status !== 204 || (role !== "controller" && role !== "viewer")) {
        return new Response(await auth.text(), {
          status: auth.status === 204 ? 403 : auth.status,
          headers: { "Content-Type": auth.headers.get("content-type") ?? "text/plain" },
        })
      }
      return new Response(fakeStream(role), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Security-Policy": "frame-ancestors *",
          "Cache-Control": "private, no-store",
        },
      })
    },
  })
  return { port: server.port ?? port, stop: () => server.stop(true) }
}

function fakeStream(role: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fake stream</title>
<style>
html,body{margin:0;height:100%;background:#0b0b0f;color:#f4f1ea;font:600 18px system-ui,sans-serif}
.s{height:100%;display:grid;place-items:center;text-align:center;
background:repeating-linear-gradient(90deg,#c0c0c0 0 12.5%,#c0c000 0 25%,#00c0c0 0 37.5%,
#00c000 0 50%,#c000c0 0 62.5%,#c00000 0 75%,#0000c0 0 87.5%,#111 0 100%)}
.s p{background:#0b0b0fcc;padding:12px 20px;border-radius:8px}
</style></head><body><div class="s"><p data-role="${role}">Fake stream · you are the ${role}</p></div>
</body></html>`
}
