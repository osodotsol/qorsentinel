# Documentation Index (canonical)

Start with [PROGRESS.md](../PROGRESS.md) for the current state, then load only what your task needs.

| Document | Purpose | Load when |
|---|---|---|
| [AGENTS.md](../AGENTS.md) / [CLAUDE.md](../CLAUDE.md) | Agent rules and session workflow | Always (session start) |
| [PROGRESS.md](../PROGRESS.md) | Active milestone, authorised scope, results, next action | Always |
| [README.md](../README.md) | Public overview | Writing public docs |
| [SECURITY.md](../SECURITY.md) | Security policy, scope, limitations, reporting | Security work; release |
| [ROADMAP.md](../ROADMAP.md) | Post-hackathon roadmap | Planning beyond MVP |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | How to contribute | Human contributors |
| [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md) | Problem, users, FR/NFR with MoSCoW, MVP, acceptance | Any implementation |
| [HACKATHON_REQUIREMENTS.md](HACKATHON_REQUIREMENTS.md) | Verified rules, dates, rubric analysis, DQ risks | Scope/submission decisions |
| [MARKET_AND_COMPETITION.md](MARKET_AND_COMPETITION.md) | Competitors, positioning, monetisation hypotheses | Positioning, README, D-01 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, diagrams, interfaces, **approval message spec** | Contracts, tools, frontend |
| [DECISIONS.md](DECISIONS.md) | ADRs and open decisions | Before changing any design |
| [THREAT_MODEL.md](THREAT_MODEL.md) | Assets, actors, attack tree, threat register, review gates | Security-relevant work |
| [INVARIANTS.md](INVARIANTS.md) | INV-01…INV-20, terms (authorisation vs submission), compatibility condition CI-1…CI-7 | Contract code, tests, reviews |
| [TESTING_STRATEGY.md](TESTING_STRATEGY.md) | Tiers, fixtures, test matrix, gates | Writing or reporting tests |
| [UX_DESIGN.md](UX_DESIGN.md) | Personas, journeys, screens, design system | Frontend |
| [BACKEND_HANDOFF.md](BACKEND_HANDOFF.md) | Addresses, ABIs, integration, verified live results, limitations | Frontend, submission |
| [FRONTEND_CHECKPOINT.md](FRONTEND_CHECKPOINT.md) | Where to resume: read order, data, gates | Frontend start |
| [TECH_STACK.md](TECH_STACK.md) | Stack, versions, licences, supply-chain policy | Installing anything |
| [ENGINEERING_STANDARDS.md](ENGINEERING_STANDARDS.md) | Conventions, secrets, git, CI, severity policy | Writing code; commits |
| [AUDIT.md](AUDIT.md) | QCAI Stage 1 findings, dispositions, source fingerprint; Stage 2 status (incomplete) | Audit, security claims, submission |
| [PUBLISHING.md](PUBLISHING.md) | GitHub publication procedure and free hosting (GitHub Pages) | Publishing the repository and site |
| [ONBOARDING_FEASIBILITY.md](ONBOARDING_FEASIBILITY.md) | Read-only feasibility of customer onboarding and QoreX integration (scopes, estimates, blockers) | Planning beyond the current product |
| [FEASIBILITY.md](FEASIBILITY.md) | Completed feasibility + Phase 0C gates | Milestone C; anything ⚠ |
| [SDLC.md](SDLC.md) | Milestones A–U, calendar, critical path, scope ladder | Planning; milestone start |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Testnet deployment, live acceptance, evidence | Milestones L, R |
| [RISK_REGISTER.md](RISK_REGISTER.md) | Risks, triggers, escalation | Milestone gates |
| [TRACEABILITY.md](TRACEABILITY.md) | Official req → FR → component → test → evidence → artefact | Gates D, K, R, T |
| [SUBMISSION_PLAN.md](SUBMISSION_PLAN.md) | Demo narrative, video script, final checklist | Milestones S, T |
| [AGENT_GOVERNANCE.md](AGENT_GOVERNANCE.md) | Roles, workflows, permissions, claims policy, skills | Agent onboarding |
| [SOURCES.md](SOURCES.md) | Verified sources, execution evidence, missing refs, discrepancies | Before any research or factual claim |

Evidence: [docs/evidence/0C/README.md](evidence/0C/README.md) (Phase 0C gates, 2026-11-25); [docs/evidence/0D/README.md](evidence/0D/README.md) (review-remediation checks: OZ v5.6.1 source read, `abi.decode` leniency experiment, 2026-11-26). Directories created in later milestones: `docs/evidence/` (further live evidence; [milestone I](evidence/I/README.md), [milestone J](evidence/J/README.md), [K1](evidence/K1/README.md), [K1 remediation](evidence/K1R/README.md), [SG-2 remediation](evidence/SG2R/README.md), [SG-2R external-review dispositions](evidence/SG2R-ChatGPT/README.md)), `docs/audit/` + `docs/AUDIT.md` (QCAI), `docs/reviews/` ([review record](reviews/README.md); [K2 evidence](evidence/K2/README.md); [demonstration sender](evidence/DEMO/README.md); latest: [SG-2 report](reviews/2026-11-27-SG2.md), [SG-2 remediation re-review package](reviews/2026-11-27-SG2R-remediation-package.md), [external SG-2R review](reviews/2026-11-27-SG2R-ChatGPT-review.md) and its [dispositions](reviews/2026-11-27-SG2R-ChatGPT-dispositions.md)), `docs/media/` (images).

Skills: `.agents/skills/*/SKILL.md` (canonical) and `.claude/skills/*/SKILL.md` (Claude stubs). The mapping is in AGENT_GOVERNANCE §7.
