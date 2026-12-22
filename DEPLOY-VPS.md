# Deploying QuickCric to the Contabo VPS (quickcric.online)

Sections 0–4 cover a new server. **For the existing shared VPS, go directly
to section 5.** Deployments need explicit approval.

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
ssh 'root@<VPS-IP>'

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

### Review before rollout

The 23 December 2026 VPS check found HEAD `51ef51b7`, a merge of
`2c054e29` and `57f8694`. It includes co-hosted sites, extra Compose
configuration and further local Caddyfile edits and backups. A fast-forward
pull from the release branch cannot preserve that history. Leave the
live checkout, Caddy, Redis, certificates, other sites and volumes in place.
Review reconciliation of the shared infrastructure separately.

Get approval for the push, check hosted CI for the exact commit, then
confirm rollout approval and a maintenance window. Recreating the two
Python services ends in-memory sessions. Wait for active games to finish.
This update requires no migration or reseed.

Before rollout, verify the identity of each owner who needs admin access
against their established account ID. Check each ID with this read-only
query in the live QuickCric database. Email suffixes no longer grant
access. Stop the rollout if the query returns no row or `a.user_id` is
null. Resolve any missing grant with the owner through a separately
approved access change. Never bulk-grant by domain.

```sql
SELECT u.id, a.user_id, a.role
FROM users AS u LEFT JOIN admin_users AS a ON a.user_id = u.id
WHERE u.id = '<verified-owner-id>';
```

On the VPS, check the working tree, active project and images again.
Record image IDs and any existing revision labels. Review changes to the
live configuration before continuing. Stop for unexpected differences.

```bash
cd cricketverse_deploy
git status --short --branch
git rev-parse HEAD
git diff --stat 2c054e29 -- deployment/vps/Caddyfile docker-compose.prod.yml
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml images
```

### Stage the approved application code

Run these commands in one Bash session from the live project directory.
Use the approved full commit ID. The detached worktree supplies only
the new build contexts. Compose keeps the live project name, configuration
and existing `.env`. Stop if the approved branch has moved or if the
release modifies shared infrastructure.

```bash
set -euo pipefail
approved_sha='<approved-40-character-commit-id>'
git fetch origin migrate-supabase-to-mysql
test "$(git rev-parse FETCH_HEAD)" = "$approved_sha"
git diff --exit-code --stat 2c054e29 "$approved_sha" -- deployment/vps/Caddyfile docker-compose.prod.yml
release_dir=$(mktemp -d "$HOME/quickcric-release.XXXXXXXX")
git worktree add --detach "$release_dir/src" "$approved_sha"
test "$(git -C "$release_dir/src" rev-parse HEAD)" = "$approved_sha"
test -S /var/run/mysqld/mysqld.sock

cat > "$release_dir/app.yml" <<EOF
services:
  frontend:
    image: quickcric-frontend:$approved_sha
    build:
      context: $release_dir/src/frontend
      labels:
        org.opencontainers.image.revision: "$approved_sha"
  sim-engine:
    image: quickcric-sim-engine:$approved_sha
    build:
      context: $release_dir/src/sim-engine
      labels:
        org.opencontainers.image.revision: "$approved_sha"
  multiplayer:
    image: quickcric-multiplayer:$approved_sha
    build:
      context: $release_dir/src/sim-engine
      labels:
        org.opencontainers.image.revision: "$approved_sha"
EOF
apps=(frontend sim-engine multiplayer)
release=(docker compose -f docker-compose.prod.yml -f "$release_dir/app.yml")
"${release[@]}" config --quiet
rollback_tag="quickcric-rollback-$(date -u +%Y%m%dT%H%M%SZ)"
echo "$rollback_tag $release_dir $approved_sha"
for service in "${apps[@]}"; do
  container=$(docker compose -f docker-compose.prod.yml ps -q "$service")
  test -n "$container"
  image_id=$(docker inspect --format '{{.Image}}' "$container")
  docker image inspect --format '{{.Id}} {{with .Config.Labels}}{{index . "org.opencontainers.image.revision"}}{{end}}' "$image_id"
  docker image tag "$image_id" "$rollback_tag-$service"
done
changes=$(git -C "$release_dir/src" status --porcelain --ignored -- frontend sim-engine)
test -z "$changes"
"${release[@]}" build "${apps[@]}"
for service in "${apps[@]}"; do
  test "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "quickcric-$service:$approved_sha")" = "$approved_sha"
done
```

Retain the printed rollback tag, worktree path, approved commit and image
IDs in the release record. During the approved window, recreate only the
three applications. Verify all three running image IDs. The main checkout
will still show the earlier shared VPS commit.

```bash
"${release[@]}" up -d --no-build --no-deps --pull never --wait --wait-timeout 90 "${apps[@]}"
for service in "${apps[@]}"; do
  container=$("${release[@]}" ps -q "$service")
  running=$(docker inspect --format '{{.Image}}' "$container")
  expected=$(docker image inspect --format '{{.Id}}' "quickcric-$service:$approved_sha")
  test "$running" = "$expected"
done
docker compose -f docker-compose.prod.yml ps
curl -fsS https://quickcric.online/sim/health
curl -fsS -o /dev/null https://quickcric.online/mp/rooms/open
curl -fsS -o /dev/null https://quickcric.online/match/showcase
curl -fsS -o /dev/null https://quickcric.online/setup
```

Repeat the guest, account, match, audio and multiplayer checks from the
[launch log](docs/quickcric-audit/launch-progress.md). Check a real phone
and a desktop. Verify that a signed-in user can reopen a finished scorecard
and that verified owners retain admin access. Keep the release override
for future application restarts. A plain rebuild from the live checkout
could put the old application back.

## 6. Application rollback

Use the recorded tag and the same Compose project directory. Verify each
tag exists before restarting anything. Restore only the application
services. Preserve MySQL, the host socket, Caddy, Redis and all volumes.

```bash
set -euo pipefail
test -n "$rollback_tag"
for service in frontend sim-engine multiplayer; do
  docker image inspect "$rollback_tag-$service" --format '{{.Id}}' || exit 1
done
docker compose -f docker-compose.prod.yml -f - up -d --no-build --no-deps --pull never --wait --wait-timeout 90 frontend sim-engine multiplayer <<EOF
services:
  frontend:
    image: $rollback_tag-frontend
  sim-engine:
    image: $rollback_tag-sim-engine
  multiplayer:
    image: $rollback_tag-multiplayer
EOF
for service in frontend sim-engine multiplayer; do
  container=$(docker compose -f docker-compose.prod.yml ps -q "$service")
  running=$(docker inspect --format '{{.Image}}' "$container")
  expected=$(docker image inspect --format '{{.Id}}' "$rollback_tag-$service")
  test "$running" = "$expected"
done
docker compose -f docker-compose.prod.yml ps
```

Repeat the health and playback checks, then record the running images.
The detached worktree and live checkout remain available for diagnosis.
Rollback restores the previous authorization behavior too. Review any
access implications with the owner before restoring older images.

## Notes

- **Only Caddy is exposed** (80/443). Frontend, sim engine and Redis are
  internal-only by design — do not add `ports:` to them.
- `.env` lives only on the VPS (it is gitignored). Back it up somewhere
  safe; it is the one file `git clone` can't restore.
- Retain rollback images until the release has been accepted.
- GitHub Actions runs CI. The VPS deployment is manual.
- For a local routing check, start the [standalone preview](docs/quickcric-audit/launch-progress.md)
  on port 3617. With Caddy 2 and the Python and frontend dependencies
  installed, run `python3 docs/quickcric-audit/check_services.py`. It starts
  temporary services on loopback and tests the QuickCric HTTP handlers,
  both WebSocket routes, a T5 scorecard and a multiplayer rematch. TLS,
  the VPS network and co-hosted sites require separate checks.
- The CI production stack runs in a disposable checkout with a blank
  environment file, no MySQL socket and an HTTP-only Caddy listener
  published on loopback. Keep `compose.smoke.yml` off the live project.
