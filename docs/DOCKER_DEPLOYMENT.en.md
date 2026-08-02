# Portable Docker Deployment

This deployment is intended for running ModelProbe on a computer, mini PC, or VPS and exposing it through Sakura FRP.

## Security layout

```text
Public users
    │ HTTPS
    ▼
Sakura FRP
    │ forwards only to the loopback address
    ▼
127.0.0.1:4173
    │
    ▼
ModelProbe Docker container
```

The Compose service is hardened with a non-root `node` user, a read-only root filesystem, a non-executable temporary directory, no Linux capabilities, no privilege escalation, and CPU/memory/process limits. It does not mount host directories, the Docker socket, credentials, or a CC Switch database.

## Start

Requirements: Docker Desktop or Docker Engine with Compose v2.

```bash
docker compose up -d --build
curl http://127.0.0.1:4173/
docker compose ps
docker compose logs -f model-probe
```

Stop or update:

```bash
docker compose down
docker compose up -d --build
```

The host port can be changed with `MODEL_PROBE_PORT`. Keep the bind address on `127.0.0.1` so only the local Sakura client can reach it.

## Sakura FRP principles

Create an HTTP/HTTPS tunnel with this local target:

```text
Host: 127.0.0.1
Port: 4173
```

Prefer an HTTPS tunnel or an HTTPS custom domain. Never put the Sakura token in Git, the Dockerfile, Compose files, or public screenshots. Run the Sakura client as a non-administrator user and never run the ModelProbe container as `privileged`.

## Preflight checklist

- production mode is enabled;
- local CC Switch, private upstreams, and HTTP upstreams are disabled;
- the host firewall does not expose port 4173;
- no host directory or Docker socket is mounted;
- Docker, the host OS, and the Sakura client are updated;
- ModelProbe is isolated from other important backends;
- the public URL uses HTTPS.

This reduces blast radius; it cannot provide an absolute security guarantee. For a long-running commercial service, use a dedicated VM/VPS, a CDN/WAF, and a reverse proxy exposing only port 443.
