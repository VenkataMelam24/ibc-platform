#!/bin/zsh
# Runs the backend tests against the QA copy of the database (ibc_version_1_qa).
# The tests need the seeded test users (staff02, staff06, ...), which the main DB no longer has.
# Each test rolls back, so the QA data is not changed. Nothing secret is printed.
cd "$(dirname "$0")/.."
export DATABASE_URL="$(.venv/bin/python -I -c 'import sys; sys.path.insert(0, "."); from app.core.config import settings; from sqlalchemy.engine import make_url; print(make_url(settings.DATABASE_URL).set(database="ibc_version_1_qa").render_as_string(hide_password=False))')"
exec .venv/bin/python -m unittest discover -s tests "$@"
