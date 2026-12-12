#!/usr/bin/env bash
# Builds the zip that goes to Azure App Service: API + built web app in one package.
#   bash deploy/azure/build_bundle.sh
# Output: deploy/azure/out/ibc-azure.zip  (no .env, no uploads, no tests, no secrets)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/deploy/azure/out"
STAGE="$OUT/bundle"

rm -rf "$OUT"
mkdir -p "$STAGE/scripts"

echo "1/3 Building the web app..."
# Empty API base URL: the web app calls the API on its own host.
(cd "$ROOT/frontend" && VITE_API_BASE_URL="" npm run build --silent)
cp -R "$ROOT/frontend/dist" "$STAGE/web"

echo "2/3 Copying the API..."
cp -R "$ROOT/backend/app" "$ROOT/backend/alembic" "$STAGE/"
cp "$ROOT/backend/scripts/start_azure.sh" "$ROOT/backend/scripts/create_cloud_admin.py" "$STAGE/scripts/"
# Azure installs requirements.txt; the cloud list skips the local PaddleOCR stack.
cp "$ROOT/backend/requirements-cloud.txt" "$STAGE/requirements.txt"
# CI (Linux, Python 3.13) installs the packages into the zip, so Azure does not build on deploy.
if [ "${PREBUILD_PYTHON:-0}" = "1" ]; then
  echo "   installing Python packages into the bundle..."
  python3 -m pip install --quiet --disable-pip-version-check \
    -r "$STAGE/requirements.txt" --target "$STAGE/.python_packages/lib/site-packages"
fi
find "$STAGE" -name "__pycache__" -type d -prune -exec rm -rf {} +
find "$STAGE" -name ".DS_Store" -delete

echo "3/3 Zipping..."
(cd "$STAGE" && zip -qr "$OUT/ibc-azure.zip" .)
echo "Done: $OUT/ibc-azure.zip ($(du -h "$OUT/ibc-azure.zip" | cut -f1))"
