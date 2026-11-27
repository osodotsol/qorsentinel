#!/usr/bin/env bash
# Reproduces the mutation results on a THROWAWAY COPY of the repository; the working tree is never modified.
#
#   bash docs/evidence/K1R/mutation/run.sh <suite>
#     curated      87 contract mutants, full forge suite            (~11 min)
#     systematic   forge test --mutate over all product sources     (~60 min)
#     h6           13 mutants against the fuzz and invariant suites (~3 min)
#     survivors    M10, M14, U01a, U11 and their duplicates         (~3 min)
#     signing      approve / fingerprint / key-file mutants         (~5 min)
#     window       window tooling mutants                           (~100 min; one test waits 2 x 60 s)
#
# signing and window accept a mutant-name regex, so parts can run in parallel with separate MUTATION_WORK.
#
# Needs: Foundry 1.10.0, Node >= 22, submodules checked out, `npm ci --ignore-scripts` done in tools/.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
WORK="${MUTATION_WORK:-$(mktemp -d)}"
suite="${1:?usage: run.sh curated|systematic|h6|survivors|signing|window}"

contracts_copy() {
  rm -rf "$WORK/contracts"
  mkdir -p "$WORK/contracts"
  cp -r "$REPO/contracts/foundry.toml" "$REPO/contracts/src" "$REPO/contracts/test" "$REPO/contracts/script" \
    "$REPO/contracts/lib" "$WORK/contracts/"
  cd "$WORK/contracts"
  forge build >/dev/null
  forge test --fuzz-seed 1 | grep "test suites" # the baseline must pass before any mutant is meaningful
}

tools_copy() {
  rm -rf "$WORK/tools" "$WORK/docs" "$WORK/contracts"
  mkdir -p "$WORK/tools" "$WORK/docs/evidence" "$WORK/contracts/test"
  cp -r "$REPO/tools/src" "$REPO/tools/test" "$REPO/tools/fixtures" "$REPO/tools/scripts" "$REPO/tools/package.json" \
    "$REPO/tools/tsconfig.json" "$WORK/tools/"
  cp -r "$REPO/docs/evidence/0C" "$WORK/docs/evidence/"
  cp -r "$REPO/contracts/test/vectors" "$WORK/contracts/test/"
  ln -s "${NODE_MODULES:-$REPO/tools/node_modules}" "$WORK/tools/node_modules"
  cd "$WORK/tools"
}

case "$suite" in
  curated) contracts_copy && node "$HERE/contracts-curated.mjs" ;;
  h6) contracts_copy && node "$HERE/contracts-h6-invariants.mjs" ;;
  survivors) contracts_copy && node "$HERE/contracts-survivors.mjs" run ;;
  systematic)
    contracts_copy
    forge test --mutate src/UpgradeLock.sol src/libraries/PqcPrecompiles.sol src/libraries/ApprovalMessage.sol \
      src/demo/DemoVaultV1.sol src/demo/DemoVaultV2.sol src/demo/MaliciousV2.sol \
      --mutation-jobs 3 --mutation-timeout 240 --fuzz-seed 1
    ;;
  signing | window)
    tools_copy
    npx --no-install tsx --test test/*.test.ts | grep -E "^# (pass|fail)" # baseline
    node "$HERE/tools-mutants.mjs" "$suite" "${@:2}"
    ;;
  *) echo "unknown suite: $suite" >&2; exit 2 ;;
esac
