FROM python:3.12-slim

# ripgrep + git are required by the static-analysis and sandbox modules.
RUN apt-get update \
    && apt-get install -y --no-install-recommends git ripgrep \
    && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

WORKDIR /srv
COPY pyproject.toml ./
RUN uv sync --no-dev --no-install-project
COPY . .
RUN uv sync --no-dev \
    && sed -i 's/\r$//' /srv/start.sh \
    && chmod +x /srv/start.sh

ENV PATH="/srv/.venv/bin:$PATH"
EXPOSE 8000
CMD ["/srv/start.sh"]
