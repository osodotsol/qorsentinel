# Roadmap

The hackathon MVP is defined in [docs/PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md) §12 and scheduled in [docs/SDLC.md](docs/SDLC.md). **Nothing below enters the MVP without owner approval.**

## Done: hackathon build (2026-11-26 to 2026-12-02)
UpgradeLock (single guardian, exact approvals), demo vaults, approve/window/arming/demo command-line tools, live diana evidence (nine scenarios matched, 2026-11-30), the website (landing page and a five-section console that prepares unsigned requests), and QCAI Stage 1 with its findings review. **Open:** QCAI Stage 2 (attempted, no report), QoreX `signArbitrary` check, public hosting, independent review of the website and of the K2 gate.

## Next: hardening (post-fest, if continued)

| Item | Why | Needs |
|---|---|---|
| PQ-approved exit (FR-15) | Required before any production use (ADR-10); also the only remedy for a rotated, lost or mis-pinned guardian key now that the key hash is pinned (D-10, D-12) | Design + review |
| Cancel and application-level guardian replacement (FR-13/14), deferred by D-05 | Operational safety | Small |
| Multi-guardian M-of-N (distinct registered keys) | Removes single-key loss and theft risk | Research on signature size and gas (each ML-DSA-87 signature is 4,627 B) |
| Timelock queue (or an OZ TimelockController integration, ADR-02 D) | Detection window if the guardian key is compromised | Design + UX |
| UUPS and Beacon integrations | Wider adoption | Separate threat model (the authority sits inside the implementation for UUPS) |
| Preflight v2 (storage-layout diff, Hallmark-style source match) | Reduces "approved malicious code" risk | Tooling |
| Customer onboarding and QoreX wallet integration (connect, add compatible contracts, approver signing check) | Lets other people use the product on their own contracts | Owner decisions on INV-19 and INV-20; see [docs/ONBOARDING_FEASIBILITY.md](docs/ONBOARDING_FEASIBILITY.md) (estimates 40 to 180 hours) |
| Independent professional audit | Production credibility | **Capital** |
| Mainnet readiness | Precompiles need a mainnet governance activation (S-05) | External dependency |

## Later: commercial exploration (hypotheses, unvalidated)

Reusable SDK for integrators; monitoring and alerting of pending approvals and upgrades (requires operational infrastructure); enterprise policy administration; documentation and support offerings; ecosystem grant application (QoreChain follow-on grants from Jan 2027). Each needs **customer validation first**: interviews with QoreChain dApp teams and security service providers. See [docs/MARKET_AND_COMPETITION.md](docs/MARKET_AND_COMPETITION.md) §5.
