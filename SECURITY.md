# Security Policy

## Supported versions

Security fixes are made against the latest `main` branch. Users running an older checkout should update before reporting a vulnerability.

## Reporting a vulnerability

Please do not open a public issue for a suspected security vulnerability. Use GitHub's private vulnerability reporting for this repository when available. If it is unavailable, contact the repository owner privately through the contact options on the owner's GitHub profile and include:

- a concise description and impact;
- reproduction steps or a proof of concept;
- affected versions or commits; and
- any suggested mitigation.

Do not include live API keys, provider credentials, or private database files in a report.

## Security boundaries

ModelProbe is designed so API keys, probe requests, response data, and imported `cc-switch.db` contents stay in the browser. The server hosts the application and static assets. The upstream endpoint must permit browser CORS requests. Treat any endpoint and browser extension environment as untrusted, and use HTTPS for remote endpoints.
