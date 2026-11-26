# Roadmap

The hackathon MVP is defined in [docs/PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md) §12 and scheduled in [docs/SDLC.md](docs/SDLC.md). **Nothing below enters the MVP without owner approval.**

## Now: hackathon MVP (until 30 Nov 2026)
UpgradeLock (single guardian, exact approvals), demo vault, approve/window/demo CLI, console (Overview, Attack lab, Evidence; QoreX approve if feasible), two-stage QCAI, live diana evidence.

## Next: hardening (post-fest, if continued)

| Item | Why | Needs |
|---|---|---|
| PQ-approved exit (FR-15) | Required before any production use (ADR-10); also the only remedy for a rotated, lost or mis-pinned guardian key now that the key hash is pinned (D-10, D-12) | Design + review |
| Cancel and application-level guardian replacement (FR-13/14), deferred by D-05 | Operational safety | Small |
| Multi-guardian M-of-N (distinct registered keys) | Removes single-key loss and theft risk | Research on signature size and gas (each ML-DSA-87 signature is 4,627 B) |
| Timelock queue (or an OZ TimelockController integration, ADR-02 D) | Detection window if the guardian key is compromised | Design + UX |
| UUPS and Beacon integrations | Wider adoption | Separate threat model (the authority sits inside the implementation for UUPS) |
| Preflight v2 (storage-layout diff, Hallmark-style source match) | Reduces "approved malicious code" risk | Tooling |
| Independent professional audit | Production credibility | **Capital** |
| Mainnet readiness | Precompiles need a mainnet governance activation (S-05) | External dependency |

## Later: commercial exploration (hypotheses, unvalidated)

Reusable SDK for integrators; monitoring and alerting of pending approvals and upgrades (requires operational infrastructure); enterprise policy administration; documentation and support offerings; ecosystem grant application (QoreChain follow-on grants from Jan 2027). Each needs **customer validation first**: interviews with QoreChain dApp teams and security service providers. See [docs/MARKET_AND_COMPETITION.md](docs/MARKET_AND_COMPETITION.md) §5.
