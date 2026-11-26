# Engineering and DevSecOps Standards

Purpose: how code is written, checked, committed and released. Applies to humans and agents. Agent-specific permissions are in [AGENT_GOVERNANCE.md](AGENT_GOVERNANCE.md).

## 1. Repository organisation

See ARCHITECTURE.md §13. Rules: contracts only in `contracts/`; tooling only in `tools/`; frontend only in `app/`; evidence only in `docs/evidence/`; audit artefacts only in `docs/audit/` (+ `docs/AUDIT.md`). Scratch work never goes into the repo.

## 2. Naming conventions

| Item | Convention | Example |
|---|---|---|
| Solidity contracts/libraries | PascalCase, one per file | `UpgradeLock.sol` |
| Custom errors | PascalCase, descriptive | `GuardianKeyNotProven()` |
| Events | PascalCase past tense | `UpgradeExecuted` |
| Immutables/constants | `UPPER_SNAKE` for constants; camelCase immutables with a getter | `PQC_VERIFY`, `proxyAdmin` |
| Tests | `test_<Unit>_<Behaviour>`; reverts `test_RevertWhen_<Condition>`; regressions `test_Regression_<FindingId>_<Behaviour>`; fuzz `testFuzz_…`; invariants `invariant_…` | `test_RevertWhen_CalldataModified` |
| TS files | kebab-case | `approval-message.ts` |
| Docs | `UPPER_SNAKE.md` in `docs/` | `THREAT_MODEL.md` |
| IDs | FR-, NFR-, INV-, T-, TC-, LV-, G0C-, ADR-, D-, R-, HR-, S-, E- | — |

## 3. Coding standards

**Solidity**
- `pragma solidity 0.8.28;` (exact). No assembly except where an invariant needs it (it must then be documented and tested). The one planned exception is the bounded precompile call and canonical decoder in `PqcPrecompiles` (INV-08, ARCHITECTURE §5.2), covered by TC-F10…F13 and a mutation table. Custom errors, not strings. Checks-effects-interactions. `external` over `public` where possible.
- Precompile addresses in **lowercase** (S-02).
- NatSpec on every external function, stating the invariant(s) it upholds.
- No `tx.origin`, no `delegatecall`, no `selfdestruct`, no payable functions in UpgradeLock.
- No compiler warnings in `src/`.
- Formatting: `forge fmt` (default config, committed `foundry.toml` `[fmt]` section).

**TypeScript**
- `strict: true`; no `any` in security-relevant code (message building, signing, evidence). ESM. Run `tsc --noEmit` in CI.
- Byte handling with `Uint8Array` and explicit hex helpers from viem; never string-concatenate hex without length checks.
- Formatting/lint: Prettier + ESLint (typescript-eslint recommended). Keep the config small.

## 4. Environment and secret handling

- `.env` files are **never committed**; `.env.example` holds placeholders only.
- Secrets (mnemonics, ECDSA private keys, ML-DSA secret keys, recovery codes) live outside the repository: `~/qorsentinel-keys/` in WSL, `chmod 600`. Scripts read them from a path given in `.env` (`GUARDIAN_KEY_FILE=…`), never from a CLI argument (shell history).
- No secret appears in logs, evidence, screenshots, the video or agent output. Evidence scripts redact by allow-listing fields (tx hash, addresses, block, status, gas), not by deny-listing.
- The frontend has no secrets. Any env var in `app/` is public by definition (`VITE_` prefix).
- Rotate (abandon) any test key that was ever printed.

## 5. Git conventions

- Branches: `main` (always green); short-lived `feat/<id>-<slug>`, `fix/<finding-id>`, `docs/<slug>`.
- Commits: Conventional Commits (`feat(lock): …`, `test(lock): …`, `fix(lock): QCAI-S1-03 …`, `docs: …`). One logical change per commit, reviewable in under 10 minutes.
- Agents never `git push`, never force-push, never change global git config, never commit without owner authorisation (AGENT_GOVERNANCE §4).
- AI attribution: commits written by an agent carry the co-author trailer the harness specifies. AI_USAGE.md records the workflow.
- Only commits from 4 Nov 2026 count (S-02). This repository is new, so all of them will.

## 6. Change management

Every change references a requirement, invariant, test or finding ID. Security-relevant changes to `src/UpgradeLock.sol` or its libraries need: (a) updated or added tests, (b) a re-run of the invariant suite, (c) a note in PROGRESS.md, and (d) a Codex review before release (SG-2/SG-3). Changing an invariant or an ADR needs owner approval.

## 7. CI quality gates (GitHub Actions, milestone G)

| Job | Command | Blocks merge |
|---|---|---|
| contracts-build | `forge build --sizes` | yes |
| contracts-fmt | `forge fmt --check` | yes |
| contracts-test | `forge test -vv` (T1+T2) | yes |
| contracts-layout | storage-layout diff V1→V2 (script) | yes |
| tools | `npm ci && npm run typecheck && npm test` | yes |
| app | `npm ci && npm run typecheck && npm test && npm run build` | yes (from milestone M) |
| deps | `npm audit --omit=dev --audit-level=high` | report; High/Critical needs written justification |
| secrets | gitleaks (GitHub Action, pinned by SHA) | yes |
| coverage | `forge coverage --report summary` (milestones K/R) | report |

Static analysis: Slither is **optional** (Python toolchain; heavy for 3.7 GB). If used, run it once at milestone K and triage the findings like QCAI findings. Agents must quote real CI or command output; "it should pass" is not evidence.

## 8. Contract verification and release

- The explorer has no source verification (S-02). Instead: keep exact compiler settings in `foundry.toml`; at release, compare `cast code <addr>` with `forge inspect <C> deployedBytecode` (accounting for immutables) and record the result in `docs/evidence/`.
- Versioning: SemVer tags; the hackathon release is `v0.1.0-hackathon`. The deployed addresses for each release are listed in `docs/evidence/deployments.json`.

## 9. Vulnerability severity and remediation policy

| Severity | Definition (for QorSentinel) | Release policy |
|---|---|---|
| **Critical** | Any path that breaks INV-01/02 (upgrade without a valid guardian approval) or makes the lock fail open | Release-blocking. Fix + regression test + Codex re-review |
| **High** | Breaks INV-03…INV-12 or permanently bricks upgrades via an unprivileged action | Release-blocking |
| **Medium** | Weakens defence-in-depth, misleading UI security state, or griefing with cost | Fix, or a documented review accepted by the owner before release |
| **Low / Info** | Style, gas, clarity | Fix if cheap; otherwise document |

False positives are documented in `docs/AUDIT.md` with a technical rationale and, where possible, a test that demonstrates the property. No unresolved Critical or High may be accepted for release.

## 10. Vulnerability reporting

See [SECURITY.md](../SECURITY.md). It is testnet-only software; reports go to the owner through GitHub private security advisories once the repository is public.

## 11. Documentation maintenance

Docs change in the same commit as the behaviour they describe. PROGRESS.md is updated at every session end. SOURCES.md is updated whenever a fact is re-verified (with a date). Broken links count as defects (self-review checklist, AGENT_GOVERNANCE §6).
