#!/bin/zsh
# Runs a second backend on port 8001 against the QA copy of the database
# (ibc_version_1_qa), with quantity stock mode allowed. The main app (8000) is untouched.
# The database URL comes from .env with only the database name swapped; nothing is printed.
cd "$(dirname "$0")/.."
export DATABASE_URL="$(.venv/bin/python -I -c 'import sys; sys.path.insert(0, "."); from app.core.config import settings; from sqlalchemy.engine import make_url; print(make_url(settings.DATABASE_URL).set(database="ibc_version_1_qa").render_as_string(hide_password=False))')"
export QUANTITY_STOCK_MODE_ENABLED=true
export CORS_ORIGINS="http://localhost:5174,http://127.0.0.1:5174"
export UPLOADS_DIR="${QA_UPLOADS_DIR:-/private/tmp/ibc_qa_uploads}"
mkdir -p "$UPLOADS_DIR"
# Alexa on QA: local fake skill id, no Amazon signature (this server only listens on 127.0.0.1),
# and no Claude calls unless QA_ALLOW_CLAUDE=1 (so QA never spends API credit by accident).
export ALEXA_SKILL_ID="${QA_ALEXA_SKILL_ID:-amzn1.ask.skill.local-qa}"
export ALEXA_VERIFY_SIGNATURE=false
[ "${QA_ALLOW_CLAUDE:-0}" = "1" ] || export ANTHROPIC_API_KEY=""
exec .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8001
