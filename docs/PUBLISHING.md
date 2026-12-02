# Publishing: GitHub repository and free hosting

Status: **recommendation, nothing has been done** (2026-12-02). No remote exists yet; the repository has 29 local commits on `main`, one author identity (a GitHub noreply address), and no tracked secret. Pushing, creating the repository and enabling hosting are owner actions. Costs: none (a public repository gets GitHub Actions, GitHub Pages and secret scanning free).

## 1. Decide before the first push

| Item | Why it matters | Action |
|---|---|---|
| **Gitleaks (run 2026-12-02)** | Gitleaks 8.30.1 (official release, SHA-256 `551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb`, checked against the release `checksums.txt` and GitHub's asset digest) was run on the full history with `.gitleaks.toml`. Without the ignore file it reports **11** findings, all `generic-api-key` on public values: the 9 original exceptions plus two lines added by the frontend work, `docs/media/secure-updates/example-request-unsigned.json:25` (commit `a64b096f96c3a6a37406e4e45c2cedd4b4c0ae89`) and `docs/media/usability-pass/example-request-unsigned.json:25` (commit `aabf327d8eaaa2361ed580a65f26fbb70799b6df`). Both new lines hold exactly the public pin `0x221d7e8f…8ce5`, which equals `lock.guardianKeyHash()` on diana and the keccak256 of the public key in the on-chain registry. The owner approved those two commit-pinned exceptions on 2026-12-02 and they are in `.gitleaksignore`; with all 11 entries the scan reports **no leaks** (30 commits scanned) | Re-run on the final commits before the first push (below). Do not add any other entry without a written reason |
| **GitHub token scope** | `gh auth status` shows scopes `gist, read:org, repo` and no `workflow`. GitHub rejects a push that adds or changes `.github/workflows/*` (the repository already has `ci.yml`) without it | `gh auth refresh -s workflow` (browser confirmation) |
| **History is not rewritten** | The `.gitleaksignore` entries are pinned to commit hashes, which would change | Keep all 29+ commits as they are |
| **Identity strings in history** | Only the local Windows account name `USER` appears (evidence run scripts under `docs/evidence/`, one test string); nothing sensitive | Accept, or leave as is; the evidence manifest hashes some of these files |

To repeat the local check before pushing (Linux/WSL; download the release asset and verify its checksum first):

```bash
gitleaks git . --config .gitleaks.toml --redact --no-banner   # full history; reads .gitleaksignore from the repository root
gitleaks dir . --config .gitleaks.toml --redact --no-banner   # working tree (see the note below)
```

`gitleaks dir` also reports the 11 excepted lines (the ignore file applies to history scans only), the vendored test vectors under `contracts/lib/` (public OpenZeppelin and forge-std tests, not part of this repository's own history) and the git-ignored `frontend/dist/` build output; none of these is a secret.

## 2. Recommended procedure (private first, then public)

```bash
# 0. In the repository root, on main, with nothing uncommitted:
git status --short            # must print nothing (UpgradeLock.flat.sol is excluded on purpose)
gh auth refresh -s workflow   # once

# 1. Create the repository PRIVATE, without pushing. Replace OWNER with the GitHub account.
gh repo create OWNER/qorsentinel --private --source . --remote origin \
  --description "Post-quantum upgrade authorisation for OpenZeppelin transparent proxies on the QoreChain diana testnet"

# 2. First push (owner action). CI runs: contracts, tools, local-integration, secrets (gitleaks).
git push -u origin main
gh run watch                  # all jobs must be green; read the gitleaks job carefully

# 3. If the gitleaks job reports anything (the local run found none after the two approved exceptions): stop and investigate before going public.

# 4. Make it public.
gh repo edit OWNER/qorsentinel --visibility public --accept-visibility-change-consequences
# Then in Settings -> Code security: confirm secret scanning and push protection are on (default for public repositories)
# and enable "Private vulnerability reporting" (SECURITY.md relies on it).
```

Why private first: a public push cannot be undone (forks, caches, indexers). The private run costs nothing and shows the real Gitleaks verdict before anything is visible. GitHub Pages needs a public repository on a free account, so hosting is enabled after step 4.

**CI secret-scan coverage.** The first push (2026-12-02) ran the `secrets (gitleaks)` job green, but it scanned **20 commits**, not the full history: for push events the pinned `gitleaks-action` scans only the commits listed in the push event (GitHub lists at most 20), even though the checkout already uses `fetch-depth: 0`. The full history was scanned locally (Gitleaks 8.30.1, no leaks). The `ci` workflow now also has a `workflow_dispatch` trigger; on that event the action applies no commit range, so **run the `ci` workflow manually once after pushing** (done for `b12be80`: run 46980547747, event `workflow_dispatch`, **33 commits scanned, no leaks found**, all six jobs green) (Actions → ci → Run workflow, or `gh workflow run ci.yml --ref main`) to obtain a full-history scan in CI.

## 3. Simplest free hosting: GitHub Pages (decision D-06)

The website is a static build (`frontend/dist`) that uses hash routes and relative asset paths (`base: "./"`), so it works under `https://OWNER.github.io/qorsentinel/` with no server and no change to the contracts. It builds from tracked files only (the evidence file and `tools/src/approval-message.ts` are in the repository). No extra account, no paid service, no redeployment.

1. `.github/workflows/pages.yml` is already in the repository (a new workflow; it does not change the existing CI jobs). It is **manual only** (`workflow_dispatch`) while the repository is private, because Pages needs a public repository; after making it public and enabling Pages, run it once from the Actions tab or add the `push` trigger described in its header. Its content (for reference): Actions are pinned by commit SHA like `ci.yml` (versions resolved 2026-12-02):

```yaml
name: pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
        with:
          node-version: "22.23.5"
      - name: Build
        working-directory: frontend
        run: |
          npm ci --ignore-scripts
          npm run build
      - uses: actions/configure-pages@45bfe0192ca1faeb007ade9deae92b16b8254a0d # v6.0.0
      - uses: actions/upload-pages-artifact@fc324d3547104276b827a68afc52ff2a11cc49c9 # v5.0.0
        with:
          path: frontend/dist
      - id: deployment
        uses: actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1
```

2. Enable Pages with the Actions source (once the repository is public): `gh api -X POST repos/OWNER/qorsentinel/pages -f build_type=workflow` (or Settings → Pages → Source: GitHub Actions).
3. Push the workflow; the first run publishes `https://OWNER.github.io/qorsentinel/`.
4. Verify on the live URL: the landing page loads; `#/app/overview` shows live data; Verification → Security Assurance shows "Matches the recorded fingerprint"; the downloaded evidence file hashes to `447cd349…94ff`.
5. Replace `<repository-url>` in the README quick start and add the live link to the README status block in a follow-up commit.

QoreX mobile's in-app browser needs a public `https://` page on a domain name (no port, IP or localhost); a `github.io` address qualifies. Alternatives (Cloudflare Pages, Netlify, Vercel) are also free but need another account and add nothing here.

## 3b. Repository metadata (copy-ready)

```bash
gh repo edit osodotsol/qorsentinel   --description "Post-quantum smart contract upgrade protection powered by QoreChain, with independent ML-DSA-87 authorization and verifiable on-chain security."   --add-topic qorechain --add-topic post-quantum-cryptography --add-topic smart-contract-security --add-topic solidity   --add-topic ml-dsa --add-topic blockchain-security --add-topic upgradeable-contracts --add-topic foundry --add-topic evm --add-topic web3
# after the site is verified live:
gh repo edit osodotsol/qorsentinel --homepage "https://osodotsol.github.io/qorsentinel/"
```

## 4. After publication

- Keep `UpgradeLock.flat.sol` out of the repository (it is excluded locally); the audited input is reproducible with `forge flatten` (README, "Reproduce the evidence").
- The live testnet stack is disposable and single-operator; the site states this. Do not describe it as production or as audited.
- Report any later Gitleaks finding to the owner; never add an exception without a written reason.
