FROM python:3.12-slim

ARG PACK_DIR=packs/sample

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    FASTEMBED_CACHE_PATH=/opt/fastembed_cache \
    HF_HOME=/opt/hf_cache \
    PACK_PATH=/app/${PACK_DIR} \
    PORT=8080

WORKDIR /app

# Install Python dependencies first so code edits reuse the cached dependency layer.
# Install the pinned lock file, not the open ranges in pyproject.toml: an unpinned build
# pulled fastapi 0.165.1 with opentelemetry 1.46.0, which crashes every request.
COPY pyproject.toml /app/pyproject.toml
COPY engine/requirements.lock /app/requirements.lock
RUN mkdir -p /app/engine && touch /app/engine/__init__.py && \
    pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r /app/requirements.lock

# Download the open-weight sentence-embedding model at build time (zero start-up download).
RUN mkdir -p "${FASTEMBED_CACHE_PATH}" "${HF_HOME}" && \
    python -c "from fastembed import TextEmbedding; list(TextEmbedding(model_name='BAAI/bge-small-en-v1.5', cache_dir='/opt/fastembed_cache').embed(['warmup']))" && \
    chmod -R a+rX "${FASTEMBED_CACHE_PATH}" "${HF_HOME}"

# Copy engine source and the selected rule pack (default packs/sample; pass
# --build-arg PACK_DIR=packs/full when building the full-pack deploy image).
COPY engine /app/engine
COPY ${PACK_DIR} /app/${PACK_DIR}
RUN pip install --no-cache-dir --no-deps .

# Run as a dedicated non-root user.
RUN groupadd --system app && \
    useradd --system --gid app --home-dir /app --no-create-home app && \
    chown -R app:app /app

USER app

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8080\")}/healthz', timeout=3)" || exit 1

CMD ["sh", "-c", "uvicorn engine.app.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
