# Contributing

Thanks for your interest. During the fest (until 2 Dec 2026) this is a single-team project. Issues and suggestions are welcome; pull requests from outside the team may be held until after judging.

## Before you start
- Read [AGENTS.md](AGENTS.md) (rules for humans and AI agents alike), [docs/INVARIANTS.md](docs/INVARIANTS.md) and [docs/ENGINEERING_STANDARDS.md](docs/ENGINEERING_STANDARDS.md).
- Security issues: follow [SECURITY.md](SECURITY.md), not public issues.

## Workflow
1. Open an issue that references the requirement, invariant or finding ID.
2. Branch `feat/<id>-<slug>` or `fix/<finding-id>`.
3. Keep changes small; include tests (security fixes need `test_Regression_<id>_*`).
4. Run locally in WSL: `forge fmt --check && forge test` in `contracts/`, and `npm ci && npm run typecheck && npm test` in `tools/` and `frontend/` (the frontend tests use the tools' installed `tsx`, so run `npm ci` in `tools/` first). See the [README](README.md#engineering-and-testing).
5. Conventional Commit messages. Update docs in the same change.
6. Never include keys, mnemonics, `.env` files or real funds.

## Licence
Contributions are accepted under the repository licence, Apache-2.0 ([LICENSE](LICENSE)).
