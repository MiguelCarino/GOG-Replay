# True GOG as a container: the guide (/), Search (/search/: one game or a list), Compare (/compare/), Stats (/stats/), GOG Replay (/replay/), the GOG reader, copies
# of GOG's catalog (every 6 hours, with a price history when GOG_REPLAY_DATA is a writable folder) and FFmpeg for Replay's exports.
#   podman build -t localhost/gog-replay .
#   podman run -p 127.0.0.1:8114:8769 -e GOG_REPLAY_ORIGIN=https://gog.example.org localhost/gog-replay
# Put a web server with HTTPS in front of it (see README.md, "Hosting a copy").
# Debian, because its FFmpeg has libx264 (Fedora's ffmpeg-free does not); Python's standard library only.
FROM docker.io/library/debian:trixie-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/* /var/cache/apt/* /var/log/*
COPY server.py encoder.py store.py prices.py drm.py owned.py index.html site.css space.ttf OFL.txt /app/
COPY replay/ /app/replay/
COPY search/ /app/search/
COPY compare/ /app/compare/
COPY stats/ /app/stats/
USER 65534:65534
# Renders write a temporary file: /tmp must be writable (a tmpfs when the container is read-only)
ENV GOG_REPLAY_BIND=0.0.0.0 GOG_REPLAY_PORT=8769 PYTHONDONTWRITEBYTECODE=1 TMPDIR=/tmp
EXPOSE 8769
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["python3", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8769/health', timeout=4)"]
WORKDIR /app
CMD ["python3", "-u", "server.py"]
