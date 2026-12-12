# IBC backend + MCP server for Google Cloud Run.
# Build context: the backend folder. Cloud Run sets $PORT.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# poppler-utils: pdf2image (invoice PDFs)
RUN apt-get update \
    && apt-get install -y --no-install-recommends poppler-utils \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements-cloud.txt .
RUN pip install -r requirements-cloud.txt

COPY app ./app
COPY alembic ./alembic
COPY scripts ./scripts

RUN useradd --create-home ibc && mkdir -p /app/uploads && chown ibc /app/uploads
USER ibc

CMD exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips="*"
