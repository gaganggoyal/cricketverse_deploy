# Deploying QuickCric to the Contabo VPS (quickcric.online)

One-time setup is ~15 minutes. Redeploys after that are one command.

## 0. DNS (do this first — certificates need it)

At your domain registrar, add two records pointing at the VPS IP:

| Type | Name | Value |
|------|------|-------|
| A    | @    | `<VPS-IP>` |
| A    | www  | `<VPS-IP>` |

Wait until `ping quickcric.online` answers with the VPS IP before starting
the stack (usually minutes, can take up to an hour).

## 1. Prepare the server (once)

SSH in as root (Contabo emails you the credentials):

```bash
ssh root@<VPS-IP>

# Firewall — SSH + web only
apt update && apt install -y ufw
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp
ufw --force enable

# Docker + compose plugin
curl -fsSL https://get.docker.com | sh

# MySQL 8 — runs on the host, not in the compose stack
apt install -y mysql-server
```

Leave MySQL's `bind-address` at `127.0.0.1` and do **not** open 3306. The
containers reach it over the host's unix socket, which
`docker-compose.prod.yml` bind-mounts into them.

## 2. Create the database

```bash
mysql -e "CREATE DATABASE quickcric CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
          CREATE USER 'quickcric'@'localhost' IDENTIFIED BY 'a-strong-password';
          GRANT ALL PRIVILEGES ON quickcric.* TO 'quickcric'@'localhost';
          FLUSH PRIVILEGES;"
```

## 3. Get the code and configure

```bash
git clone https://github.com/gaganggoyal/cricketverse_deploy.git
cd cricketverse_deploy
cp -n .env.example .env
nano .env
```

Set `DB_PASSWORD` to the password you just chose, fill in the
Stripe/Anthropic keys, and set the **production URLs** — these three lines
are what make the app talk to itself through the domain instead of
localhost:

```env
NEXT_PUBLIC_APP_URL=https://quickcric.online
NEXT_PUBLIC_SIM_URL=https://quickcric.online/sim
NEXT_PUBLIC_MP_URL=wss://quickcric.online/mp
CORS_ORIGINS=https://quickcric.online,https://www.quickcric.online
```

On a **new, empty database only**, apply the schema and seed data.

```bash
mysql -u quickcric -p quickcric < database/mysql/001_schema.sql
mysql -u quickcric -p quickcric < database/mysql/002_seed.sql
```

## 4. Launch

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

First build takes a few minutes (Next.js production build). Caddy obtains
the HTTPS certificate automatically on first request.

Check:

```bash
docker compose -f docker-compose.prod.yml ps          # all Up
curl -s https://quickcric.online/sim/health            # {"status":...}
```

Then open https://quickcric.online on your phone and play a match.

## 5. Redeploy after approval

Confirm the target branch, commit and maintenance window. Check the VPS
working tree and record the deployed commit and running image IDs before
updating. Stop if the working tree has unreviewed changes. The December
23 match update has no database migrations or seed changes.

```bash
cd cricketverse_deploy
git status --short --branch
git rev-parse HEAD
docker compose -f docker-compose.prod.yml images
```

Tag the three running application images to preserve them across a rebuild.
Keep the printed rollback tag with the release record.

```bash
rollback_tag="quickcric-rollback-$(date -u +%Y%m%dT%H%M%SZ)"
echo "$rollback_tag"
for service in frontend sim-engine multiplayer; do
  container=$(docker compose -f docker-compose.prod.yml ps -q "$service")
  docker image tag "$(docker inspect --format '{{.Image}}' "$container")" "$rollback_tag-$service" || exit 1
done
git pull --ff-only
git rev-parse HEAD  # compare with the approved release before continuing
```

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml ps
curl -fsS https://quickcric.online/sim/health
curl -fsS -o /dev/null https://quickcric.online/match/showcase
curl -fsS -o /dev/null https://quickcric.online/setup
```

Repeat the guest, account, match, audio and multiplayer checks from the
[launch log](docs/quickcric-audit/launch-progress.md). Check a real phone
and a desktop. Verify that a signed-in user can reopen a finished scorecard.

## 6. Application rollback

Use the recorded tag and the same Compose project directory. Verify each
tag exists before restarting anything. Restore only the application
services. Preserve MySQL, the host socket, Caddy, Redis and all volumes.

```bash
for service in frontend sim-engine multiplayer; do
  docker image inspect "$rollback_tag-$service" --format '{{.Id}}' || exit 1
done
docker compose -f docker-compose.prod.yml -f - up -d --no-build --no-deps frontend sim-engine multiplayer <<EOF
services:
  frontend:
    image: $rollback_tag-frontend
  sim-engine:
    image: $rollback_tag-sim-engine
  multiplayer:
    image: $rollback_tag-multiplayer
EOF
docker compose -f docker-compose.prod.yml ps
```

Repeat the health and playback checks, then record the running images.
The checkout remains at the newer commit. Resolve the failed release
before rebuilding from that checkout.

## Notes

- **Only Caddy is exposed** (80/443). Frontend, sim engine and Redis are
  internal-only by design — do not add `ports:` to them.
- `.env` lives only on the VPS (it is gitignored). Back it up somewhere
  safe; it is the one file `git clone` can't restore.
- Retain rollback images until the release has been accepted.
- GitHub Actions runs CI. The VPS deployment is manual.
