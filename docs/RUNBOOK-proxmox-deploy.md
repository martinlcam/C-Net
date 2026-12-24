# C-Net Proxmox Deployment Runbook

Operator guide for moving C-Net from Vercel to a self-hosted Proxmox LXC.
Work top-to-bottom. Commands run on the **PVE host shell** or **inside the LXC** as labelled.
Replace `martin.cam` only if your domain differs.

## Handoff to the Proxmox agent

This runbook is meant to be executed by an agent **on the Proxmox box**, top to bottom, in order.
A few steps require a human and cannot be done headless — the agent must **pause and ask the
operator** at each of these:

| Step | Needs the human because |
|------|-------------------------|
| **6. Cloudflare Tunnel** | `cloudflared tunnel login` opens a browser URL to authorize the Cloudflare account. |
| **7. Google OAuth redirect** | Adding the callback URIs happens in the Google Cloud Console (no CLI). |
| **8. GitHub runner** | The `./config.sh --token …` value comes from the repo's Settings → Actions → Runners page. |
| **3. `.env` secrets** | The agent can `openssl rand` the passwords, but `GOOGLE_ID` / `GOOGLE_SECRET` come from the operator. The `.env` is intentionally **not** in git. |

Other notes for the agent:
- **Clone `main`** (post-merge) into the LXC at `/opt/cnet` — do **not** reuse the older repo copy
  that already exists on the PVE host.
- The neural-bridge stays on the **PVE host**; only its `REDIS_URL` changes (step 9).
- The **storage-tank bind mount** (spec §7.2) is a *future* feature and is intentionally left out
  of this migration — skip anything storage-related for now.

## 0. Prerequisites
- Proxmox node with internet access and a Debian LXC template available.
- A Cloudflare account managing `martin.cam` DNS (you already have this).
- A GitHub account with admin on the `C-Net` repo (for the self-hosted runner).
- Google Cloud OAuth client (you already have `GOOGLE_ID` / `GOOGLE_SECRET`).

## 1. Create the LXC  [PVE host]
1. Create an **unprivileged Debian 12 LXC** (e.g. CTID 110), 2 vCPU / 4 GB RAM / 20 GB disk,
   on `vmbr0`. Note its IP — call it `LXC_IP` below.
2. Enable nesting (needed to run Docker inside the LXC):
   ```bash
   pct set 110 -features nesting=1
   pct start 110
   pct enter 110
   ```

## 2. Install runtimes  [inside LXC]
```bash
apt update && apt -y upgrade
apt -y install curl git ca-certificates gnupg sudo

# Node (for app start scripts that call node) + build tooling
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt -y install nodejs

# Docker (for Postgres + Redis only)
curl -fsSL https://get.docker.com | sh

# Caddy
apt -y install debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list
apt update && apt -y install caddy

# cloudflared
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared
chmod +x /usr/local/bin/cloudflared

# yt-dlp + ffmpeg (Utilities > YouTube Converter). The release binary, not apt's: Debian's
# package lags far enough behind YouTube to stop working. Refresh it with `yt-dlp -U`.
# The API runs /usr/local/bin/yt-dlp by full path; set YT_DLP_PATH in .env if it lives elsewhere.
apt -y install ffmpeg
curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
chmod +x /usr/local/bin/yt-dlp

# App service user
useradd --system --create-home --home-dir /home/cnet --shell /bin/bash cnet

# Bun (installed for the cnet user, symlinked to a system path for systemd)
sudo -u cnet bash -c 'curl -fsSL https://bun.sh/install | bash'
ln -sf /home/cnet/.bun/bin/bun /usr/local/bin/bun
bun --version   # sanity check
```

## 3. Clone repo + create .env  [inside LXC]
```bash
mkdir -p /opt/cnet && chown cnet:cnet /opt/cnet
sudo -u cnet git clone https://github.com/martinlcam/C-Net.git /opt/cnet
cd /opt/cnet
sudo -u cnet touch .env
chmod 600 .env && chown cnet:cnet .env
# No env template is committed to this repo, by design. Author .env by hand with these keys:
#   NODE_ENV, NEXT_PUBLIC_API_URL, NEXT_PUBLIC_REALTIME_WS_URL, NEXTAUTH_URL, CORS_ORIGIN
#   NEXTAUTH_SECRET, GOOGLE_ID, GOOGLE_SECRET
#   POSTGRES_PASSWORD, REDIS_PASSWORD, DATABASE_URL, REDIS_URL
#   REDIS_BIND_IP   <- the LXC's internal-network address; compose.data.yml refuses to start without it
#   API_PORT, REALTIME_PORT
#   WEB_HOST, API_HOST, REALTIME_HOST   <- optional; unset, the three listen on 127.0.0.1 (Caddy's upstreams)
#   REDIS_JACKBOX_PASSWORD   <- the Jackbox agent's Redis user; compose.data.yml refuses to start without it
#   BD_INGEST_KEY, BAY_VIEW_KEY, BD_REDIS_CHANNEL_SAMPLES, BD_REDIS_CHANNEL_STATUS
#   RESEND_API_KEY, PROXMOX_USER, PROXMOX_TOKEN
#   PROWLARR_HOST, PROWLARR_API_KEY   <- optional; the Utilities torrent search answers 503 without them
#   ALLOWED_PAGE_ORIGINS   <- optional, comma-separated; the pages a browser may call the API and /ws from.
#                             Unset means martin.cam, www, invite and jackbox (CORS_ORIGIN is always added)
#   JACKBOX_CMD_SECRET, JACKBOX_SEAT_SECRET   <- optional; both set turns on the Jackbox shelf (docs/jackbox.md).
#                             Two different `openssl rand -hex 32` values, neither equal to NEXTAUTH_SECRET.
#                             (AUTH_COOKIE_DOMAIN is retired: remove it.)
#   JACKBOX_URL, JACKBOX_STREAM_URL, JACKBOX_VIEWER_CAP, JACKBOX_PACKS, JACKBOX_AUTHZ_HOST, JACKBOX_AUTHZ_PORT
#                          <- optional, defaults in docs/jackbox.md
# Generate each secret with `openssl rand -base64 32` (BD_INGEST_KEY and BAY_VIEW_KEY: `openssl rand -hex 16`), and set
# DATABASE_URL/REDIS_URL to use the passwords you just generated.
nano .env
```

## 4. Start data services + migrate  [inside LXC]
```bash
cd /opt/cnet
set -a; source .env; set +a
docker compose -f deploy/compose.data.yml up -d
docker compose -f deploy/compose.data.yml ps      # both healthy?
sudo -u cnet bash -c 'set -a; source /opt/cnet/.env; set +a; bun install --frozen-lockfile && bun run db:migrate'
```

## 5. First build + install systemd units + Caddy  [inside LXC]
```bash
# First build (NEXT_PUBLIC_* must be in env for Next to inline them)
sudo -u cnet bash -c 'set -a; source /opt/cnet/.env; set +a; cd /opt/cnet && bunx turbo build'

# systemd units
cp /opt/cnet/deploy/systemd/cnet-*.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now cnet-web cnet-api cnet-realtime cnet-workers
systemctl status cnet-web cnet-api cnet-realtime cnet-workers --no-pager

# Caddy
cp /opt/cnet/deploy/Caddyfile /etc/caddy/Caddyfile
systemctl restart caddy

# Local smoke test (before exposing publicly)
curl -fsS localhost:3001 >/dev/null && echo "web OK"
curl -fsS localhost:4000/health && echo "api OK"
curl -fsS localhost/svc/health && echo "caddy->api OK"
```

## 6. Cloudflare Tunnel  [inside LXC + Cloudflare dashboard]
```bash
cloudflared tunnel login                       # opens a URL; authorize martin.cam in the browser
cloudflared tunnel create cnet                 # note the Tunnel UUID + creds file path
cloudflared tunnel route dns cnet staging.martin.cam   # staging first (see step 9)
```
Create `/etc/cloudflared/config.yml`:
```yaml
tunnel: <TUNNEL_UUID>
credentials-file: /root/.cloudflared/<TUNNEL_UUID>.json
ingress:
  - hostname: staging.martin.cam
    service: http://localhost:80
  - service: http_status:404
```
Install + start as a service:
```bash
cloudflared service install
systemctl enable --now cloudflared
systemctl status cloudflared --no-pager
```
> **Cloudflare dashboard:** confirm the `staging` (and later apex/`www`) DNS records are **Proxied**
> (orange cloud). Free WAF stays on. *(Optional, recommended later: Zero Trust → Access → add an
> application protecting `martin.cam/cnet*` as a second auth gate.)*

## 7. Google OAuth redirect  [Google Cloud Console]
Add these to the OAuth client's **Authorized redirect URIs** (so login works post-move):
- `https://staging.martin.cam/api/auth/callback/google`  (for validation)
- `https://martin.cam/api/auth/callback/google`           (for production)

## 8. Self-hosted GitHub Actions runner  [inside LXC + GitHub]
1. GitHub → repo **Settings → Actions → Runners → New self-hosted runner** (Linux x64). Copy the
   shown `./config.sh ... --token ...` command.
2. In the LXC:
   ```bash
   sudo -u cnet mkdir -p /home/cnet/actions-runner && cd /home/cnet/actions-runner
   # Download + extract per the GitHub page, then (as the cnet user) run the shown config:
   sudo -u cnet ./config.sh --url https://github.com/martinlcam/C-Net --token <TOKEN> --labels self-hosted
   ./svc.sh install cnet
   ./svc.sh start
   ```
3. Allow the runner to restart services without a password — create `/etc/sudoers.d/cnet-deploy`:
   ```
   cnet ALL=(root) NOPASSWD: /bin/systemctl restart cnet-web cnet-api cnet-realtime cnet-workers
   ```
   ```bash
   visudo -c -f /etc/sudoers.d/cnet-deploy   # validate
   ```

## 9. Repoint the neural-bridge  [PVE host — where the bridge runs]
Edit the bridge's environment so it publishes to the LXC Redis instead of localhost:
```
REDIS_URL=redis://:<REDIS_PASSWORD>@<LXC_IP>:6379
```
Restart the bridge. Confirm from the LXC that frames arrive:
```bash
docker exec -it $(docker ps -qf name=redis) redis-cli -a <REDIS_PASSWORD> SUBSCRIBE bd:samples
```
(Put on the headset / run the bridge; you should see frames.)

## 10. Staging validation  [browser]
Visit `https://staging.martin.cam` and verify:
- Portfolio renders at `/`.
- `/cnet` prompts Google login; sign-in succeeds and the dashboard loads.
- `/bd` connects (WS via `/ws`) and shows live frames when the bridge is running.
- Dashboard api calls succeed (Network tab shows `/svc/...` 200s).

## 11. Cutover  [Cloudflare dashboard + LXC]
1. Add the production hostname to `/etc/cloudflared/config.yml` ingress (above the 404):
   ```yaml
     - hostname: martin.cam
       service: http://localhost:80
     - hostname: www.martin.cam
       service: http://localhost:80
   ```
   `systemctl restart cloudflared`.
2. In Cloudflare DNS, **replace the existing `martin.cam` record that points to Vercel** with the
   tunnel route: `cloudflared tunnel route dns cnet martin.cam` (and `www` if used). Keep it Proxied.
3. Verify `https://martin.cam` serves from the box (check `journalctl -u caddy -f`).

## 12. Rollback & decommission
- **Fast rollback:** in Cloudflare DNS, point `martin.cam` back at Vercel (keep the Vercel project
  live for ~1 week post-cutover). App-level rollback: `sudo -u cnet /opt/cnet/scripts/deploy.sh <old-sha>`.
- **Heavy rollback:** restore the LXC snapshot taken before cutover.
- **Decommission:** once stable for a week, delete the Vercel project. Remove its env vars.

## Day-2 operations
- **Deploy:** push to `main` → watch the `Deploy to Proxmox` job in GitHub Actions.
- **Logs:** `journalctl -u cnet-web -f` (or `-api` / `-realtime` / `-workers`), `journalctl -u caddy -f`.
- **Manual deploy:** `sudo -u cnet /opt/cnet/scripts/deploy.sh main`.
- **Data backup:** `docker exec cnet-postgres pg_dump -U cnet cnet > backup-$(date +%F).sql` (run on the box).

### invite.martin.cam (party invite)

The invite page is the same Next.js app; `apps/web/proxy.ts` rewrites any `invite.*` host
to `/invite/*`. Caddy already accepts every hostname, so the subdomain only needs the tunnel.

One-time, inside CT 110:

1. Add to `/etc/cloudflared/config.yml` ingress, above the `http_status:404` fallback:
   ```yaml
     - hostname: invite.martin.cam
       service: http://localhost:80
   ```
   then `systemctl restart cloudflared`.
2. `cloudflared tunnel route dns cnet invite.martin.cam` (creates the proxied CNAME).
3. Seed the party: copy `scripts/party-seed.example.sql`, edit names, details and the group
   chat link, then run it with `psql "$DATABASE_URL" -f party-seed.sql` as the `cnet` user
   (`DATABASE_URL` is in `/opt/cnet/.env`). The event `id` in the file is the invite link:
   `https://invite.martin.cam/<id>`. Pick a fresh `gen_random_uuid()` for a real party.
4. Responses: `https://martin.cam/cnet/dashboard/admin/invites` (superuser only).

### bci.martin.cam (static BCI 101 deck)

A plain static site, no service: `/opt/bci` in CT 110 holds `index.html`, `assets/` and
`bci-101.pdf`. It lives outside `/opt/cnet` on purpose, so `deploy.sh` never touches it.

One-time, inside CT 110 (done 2026-10-21):

1. Copy the built deck in: tar it on the workstation, `scp` to the PVE host, `pct push 110`,
   untar into `/opt/bci`, `chown -R root:root`, dirs 755 / files 644 (Caddy runs as `caddy`).
2. Caddy: the `bci.martin.cam:80 { root * /opt/bci; file_server }` block from `deploy/Caddyfile`
   goes in `/etc/caddy/Caddyfile` above the `:80` catch-all. `caddy validate --config
   /etc/caddy/Caddyfile && systemctl reload caddy`.
3. Add to `/etc/cloudflared/config.yml` ingress, above the `http_status:404` fallback:
   ```yaml
     - hostname: bci.martin.cam
       service: http://localhost:80
   ```
   `cloudflared tunnel ingress validate && systemctl restart cloudflared`.
4. `cloudflared tunnel route dns cnet bci.martin.cam` (creates the proxied CNAME).
5. Verify: `curl -I https://bci.martin.cam/` and `/bci-101.pdf` return 200.

To publish a new build, repeat step 1 only (overwrite `/opt/bci`).

### UPS (NUT on the PVE host) and the dashboard overview

The CyberPower UPS is on USB to the **PVE host**. NUT runs there in standalone mode
(`/etc/nut/`, upsd bound to 127.0.0.1): three minutes on battery, or a low-battery report,
shuts the host down cleanly, which stops the containers and exports the pools.

The dashboard overview reads `GET /proxmox/overview` (REST snapshot every 15 s) and the
`/host/live` WebSocket on apps/realtime (2 s frames). Both come from `cnet-host-publish`, a
host-side agent that runs `upsc` and `pvesh` and writes to the C-Net Redis: `host:status`
(pub/sub), `host:history` (last 90 frames, replayed on page load) and `ups:status` (snapshot).
Nothing new listens on the network.

```bash
install -d /opt/cnet-host
install -m 644 deploy/host/host-publish.ts deploy/host/cpu-rates.ts deploy/host/sensors.ts /opt/cnet-host/
install -m 644 deploy/systemd/cnet-host-publish.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now cnet-host-publish
upsc cyberpower            # what the agent publishes
```

Re-run the `install` lines after changing either file in the repo.

### Retired drives and pools (powered down on purpose)

When a pool is exported and its drives taken out of service, Proxmox stops listing both, so
the Storage page would show the bays as empty and the pool would vanish. Instead, declare
them in `/opt/cnet/.env` on CT 110 and the page shows the bays as "powered down" and the
pool as OFFLINE:

```
CNET_STORAGE_RETIRED="11:ZA13EK55:cold_tank:mirror,12:ZA13KGFQ:cold_tank:mirror"
```

(`bay:serial:pool:raid`, comma separated.) `systemctl restart cnet-api` after editing.

To really keep a drive asleep, detaching it from the kernel is the only reliable way, since
any SMART or identity query (Proxmox's disk list included) spins it back up. On the PVE host:

```bash
hdparm -Y /dev/sdX && echo 1 > /sys/block/sdX/device/delete   # sleep, then detach
echo "- - -" > /sys/class/scsi_host/hostN/scan                # bring it back (N from
                                                               #   readlink -f /sys/block/sdX/device)
```

Bays 11 and 12 (cold_tank) were detached on 2026-10-26; their SCSI hosts are host3 (sdi) and
host5 (sdj).
