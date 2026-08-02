# Portable Docker Deployment Design

## Goal

Provide a portable, production-oriented Docker deployment for ModelProbe that can be exposed through Sakura FRP without exposing the host machine or other services.

## Decisions

- Run only the static production server in the container.
- Bind the host port to `127.0.0.1` so Sakura FRP is the only intended public path.
- Keep production safety defaults: no local CC Switch database, no private upstream targets, and no HTTP upstream targets.
- Run as the existing non-root `node` user with a read-only root filesystem, a temporary non-executable `/tmp`, no Linux capabilities, no privilege escalation, and resource limits.
- Do not mount host directories, the Docker socket, credentials, or the CC Switch database.
- Document HTTPS Sakura tunneling and explicitly discourage raw unauthenticated TCP exposure.

## User flow

1. Install Docker Desktop or Docker Engine.
2. Run `docker compose up -d --build` in the project directory.
3. Verify `http://127.0.0.1:4173` locally.
4. Configure Sakura FRP to forward its HTTPS endpoint to `127.0.0.1:4173`.
5. Monitor with `docker compose logs` and stop with `docker compose down`.

## Validation

Run type checking, unit/component tests, production build, and Playwright tests after all edits. Validate the Compose file and Docker image when Docker is available. Review the final diff to ensure no secrets or host mounts were introduced.
