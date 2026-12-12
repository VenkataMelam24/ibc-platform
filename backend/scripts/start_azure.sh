#!/usr/bin/env bash
# Azure App Service start command:  bash scripts/start_azure.sh
# Runs database migrations, then starts the API (which also serves the web app).
set -euo pipefail
cd "$(dirname "$0")/.."

# Refuse to start a public server with missing or sample secrets.
if [ -z "${SECRET_KEY:-}" ] || [ "${SECRET_KEY}" = "change-this-secret" ] || [ "${#SECRET_KEY}" -lt 32 ]; then
  echo "SECRET_KEY is missing or too short (need 32+ characters). Set it in App Service settings." >&2
  exit 1
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is missing. Set it in App Service settings." >&2
  exit 1
fi

# Packages shipped inside the zip (built in GitHub Actions).
if [ -d .python_packages/lib/site-packages ]; then
  export PYTHONPATH="$PWD/.python_packages/lib/site-packages${PYTHONPATH:+:$PYTHONPATH}"
fi

mkdir -p "${UPLOADS_DIR:-/home/uploads}"

if [ "${RUN_MIGRATIONS_ON_START:-true}" = "true" ]; then
  python -c "
from alembic.config import Config
from alembic import command
cfg = Config()
cfg.set_main_option('script_location', 'alembic')
command.upgrade(cfg, 'head')
"
fi

exec python -m uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}" \
  --proxy-headers --forwarded-allow-ips="*"
