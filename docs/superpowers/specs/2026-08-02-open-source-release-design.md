# ModelProbe Open-Source Release Design

## Goal

Publish ModelProbe as a public GitHub repository that a new contributor can understand, run, test, and package without access to the original development machine.

## Decisions

- Repository: `shenwyi/model-probe`, public visibility, default branch `main`.
- License: retain the existing MIT license.
- Distribution: source repository, production static/server build, and Docker image build; no npm package publication because ModelProbe is an application rather than a reusable library.
- Documentation: Chinese-first `README.md` for the primary audience, with a complete `README.en.md` counterpart and mutual language links; both cover architecture, security boundaries, configuration, local development, Docker, and CC Switch import.
- Verification: document and run type checking, unit/component tests, production build, Playwright browser tests, and Docker build when Docker is available.
- Safety: keep API keys and imported databases browser-local; never commit `.env`, generated output, dependency directories, or test artifacts.

## Repository changes

1. Add package metadata and convenient `test:e2e`/`verify` scripts.
2. Rewrite the README around the actual browser-only probe architecture.
3. Add contributor, security, and code-of-conduct documents.
4. Add GitHub issue/PR templates and Dependabot configuration.
5. Add repository text-formatting metadata and verify the resulting release files.

Portable deployment is documented separately in `docs/superpowers/specs/2026-08-02-portable-docker-deployment-design.md` and is intentionally isolated from the public source-release scope.

## Validation

After all file changes are complete, run type checking, Vitest, Playwright against the production server, production build, and Docker build when Docker is available. Review tracked files and scan for secrets before the first commit. Then create the public GitHub repository, push `main`, and verify the remote repository metadata.
