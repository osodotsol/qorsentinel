# Publishing: GitHub repository and free hosting

Status: **recommendation, nothing has been done** (2026-12-02). No remote exists yet; the repository has 29 local commits on `main`, one author identity (a GitHub noreply address), and no tracked secret. Pushing, creating the repository and enabling hosting are owner actions. Costs: none (a public repository gets GitHub Actions, GitHub Pages and secret scanning free).

## 1. Decide before the first push

| Item | Why it matters | Action |
|---|---|---|
| **Two new Gitleaks findings are likely** | The CI job `secrets (gitleaks)` scans the whole history with the default rules. Two example files committed during the frontend work carry the *public* guardian key hash on a `"guardianKeyHash"` line, the same pattern as the four existing exceptions: `docs/media/secure-updates/example-request-unsigned.json` line 25 (commit `a64b096f96c3a6a37406e4e45c2cedd4b4c0ae89`) and `docs/media/usability-pass/example-request-unsigned.json` line 25 (commit `aabf327d8eaaa2361ed580a65f26fbb70799b6df`). Both lines hold exactly `0x221d7e8f443e2d83c0efdd25773c0d578ad3cb6c9675e67bc801f887b11b8ce5`, the public pin in the lock and the evidence file | Gitleaks itself could not be run in the session that prepared this (not installed). Either run it locally first, or push to a **private** repository first and read the CI result (section 2). If it reports these two lines, the owner may add two commit-pinned entries to `.gitleaksignore` with a written reason, as was done for the earlier four; entries must not be added without the owner's approval (`.gitleaksignore` header) |
| **GitHub token scope** | `gh auth status` shows scopes `gist, read:org, repo` and no `workflow`. GitHub rejects a push that adds or changes `.github/workflows/*` (the repository already has `ci.yml`) without it | `gh auth refresh -s workflow` (browser confirmation) |
| **History is not rewritten** | The `.gitleaksignore` entries are pinned to commit hashes, which would change | Keep all 29+ commits as they are |
| **Identity strings in history** | Only the local Windows account name `USER` appears (evidence run scripts under `docs/evidence/`, one test string); nothing sensitive | Accept, or leave as is; the evidence manifest hashes some of these files |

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

# 3. If gitleaks reports only the two lines in section 1: add the two pinned entries (owner approval), commit, push.
#    If it reports anything else: stop and investigate before going public.

# 4. Make it public.
gh repo edit OWNER/qorsentinel --visibility public --accept-visibility-change-consequences
# Then in Settings -> Code security: confirm secret scanning and push protection are on (default for public repositories)
# and enable "Private vulnerability reporting" (SECURITY.md relies on it).
```

Why private first: a public push cannot be undone (forks, caches, indexers). The private run costs nothing and shows the real Gitleaks verdict before anything is visible. GitHub Pages needs a public repository on a free account, so hosting is enabled after step 4.

## 3. Simplest free hosting: GitHub Pages (decision D-06)

The website is a static build (`frontend/dist`) that uses hash routes and relative asset paths (`base: "./"`), so it works under `https://OWNER.github.io/qorsentinel/` with no server and no change to the contracts. It builds from tracked files only (the evidence file and `tools/src/approval-message.ts` are in the repository). No extra account, no paid service, no redeployment.

1. Add `.github/workflows/pages.yml` (a new workflow; it does not change the existing CI jobs). Actions are pinned by commit SHA like `ci.yml` (versions resolved 2026-12-02):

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

## 4. After publication

- Keep `UpgradeLock.flat.sol` out of the repository (it is excluded locally); the audited input is reproducible with `forge flatten` (README, "Reproduce the evidence").
- The live testnet stack is disposable and single-operator; the site states this. Do not describe it as production or as audited.
- Report any later Gitleaks finding to the owner; never add an exception without a written reason.
