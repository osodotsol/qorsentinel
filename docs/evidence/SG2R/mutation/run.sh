#!/usr/bin/env bash
# Reproduces the mutation results on a THROWAWAY COPY of the repository; the working tree is never modified.
#
#   bash docs/evidence/SG2R/mutation/run.sh <suite> [name-regex]
#     curated      90 contract mutants, full forge suite             (~12 min)
#     controls     verdict controls with the real forge              (~1 min)
#     systematic   forge test --mutate over all product sources      (~60 min)
#     h6           13 mutants against the fuzz and invariant suites  (~4 min)
#     survivors    M10, M14, U01a, U11 and their duplicates          (~3 min)
#     signing      approve / record / fingerprint / key-file mutants (~15 min)
#     window       window tooling and bounded-read mutants           (~150 min; split it with a name regex)
#     arming       arming-check mutants, with the local-node test    (~10 min; needs anvil)
#     selftest     the runners themselves: fake forge/npx and the scratch-path guard (~1 min)
#
# Every runner exits non-zero if any run was BROKEN, TIMEOUT or INVALID (runner.mjs); such output is not evidence.
#
# MUTATION_WORK (optional) is the scratch directory. It is guarded (SG2-M03): it must not be, contain or lie inside the
# repository, must not be / or $HOME, and if it exists and is not empty it must carry the marker file
# .qorsentinel-mutation-work written by an earlier run. Without it, a fresh mktemp directory is used.
#
# Needs: Foundry 1.10.0, Node >= 22, submodules checked out, `npm ci --ignore-scripts` done in tools/.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../../.." && pwd)"
MARK=".qorsentinel-mutation-work"
suite="${1:?usage: run.sh curated|controls|systematic|h6|survivors|signing|window|arming|selftest [name-regex]}"

die() {
  echo "run.sh: $*" >&2
  exit 2
}

# Resolves and checks the scratch directory; prints its absolute path. Nothing is deleted before this passes.
guard_work() {
  local raw="$1" w home repo
  [ -n "$raw" ] || die "MUTATION_WORK is empty"
  w="$(realpath -m -- "$raw")"
  home="$(realpath -m -- "${HOME:-/nonexistent}")"
  repo="$(realpath -m -- "$REPO")"
  case "$w" in
    / | /bin | /boot | /dev | /etc | /home | /lib | /lib64 | /media | /mnt | /opt | /proc | /root | /run | /sbin | /srv | /sys | /tmp | /usr | /var)
      die "refusing system directory $w"
      ;;
  esac
  if [ "$(dirname -- "$w")" = "/home" ]; then die "refusing a home directory: $w"; fi
  # /mnt/c, /mnt/c/Users, /mnt/c/Users/<name> (WSL views of Windows drives)
  case "$w" in /mnt/*/*/*/*) ;; /mnt/*) die "refusing a top-level drive directory: $w" ;; esac
  [ "$w" = "$home" ] && die "refusing the home directory"
  [ "$w" = "$repo" ] && die "refusing the repository itself"
  case "$w/" in "$repo"/*) die "refusing a directory inside the repository: $w" ;; esac
  case "$repo/" in "$w"/*) die "refusing a directory that contains the repository: $w" ;; esac
  if [ -e "$w" ]; then
    [ -d "$w" ] || die "not a directory: $w"
    if [ -n "$(ls -A -- "$w")" ] && [ ! -f "$w/$MARK" ]; then
      die "refusing a non-empty directory that is not a mutation workspace: $w"
    fi
  fi
  mkdir -p -- "$w"
  : >"$w/$MARK"
  printf '%s\n' "$w"
}

if [ -n "${MUTATION_WORK+x}" ]; then
  WORK="$(guard_work "$MUTATION_WORK")"
else
  WORK="$(guard_work "$(mktemp -d)")"
fi

contracts_copy() {
  rm -rf -- "$WORK/contracts"
  mkdir -p -- "$WORK/contracts"
  cp -r "$REPO/contracts/foundry.toml" "$REPO/contracts/src" "$REPO/contracts/test" "$REPO/contracts/script" \
    "$REPO/contracts/lib" "$WORK/contracts/"
  cp "$HERE/"*.mjs "$WORK/contracts/"
  cd "$WORK/contracts"
  forge build >/dev/null
}

tools_copy() {
  rm -rf -- "$WORK/tools" "$WORK/docs"
  mkdir -p -- "$WORK/tools" "$WORK/docs/evidence" "$WORK/contracts/test"
  cp -r "$REPO/tools/src" "$REPO/tools/test" "$REPO/tools/fixtures" "$REPO/tools/scripts" "$REPO/tools/package.json" \
    "$REPO/tools/tsconfig.json" "$WORK/tools/"
  cp "$HERE/"*.mjs "$WORK/tools/"
  cp -r "$REPO/docs/evidence/0C" "$WORK/docs/evidence/"
  rm -rf -- "$WORK/contracts/test/vectors"
  cp -r "$REPO/contracts/test/vectors" "$WORK/contracts/test/"
  ln -s "${NODE_MODULES:-$REPO/tools/node_modules}" "$WORK/tools/node_modules"
  cd "$WORK/tools"
}

case "$suite" in
  curated) contracts_copy && node contracts-curated.mjs ;;
  controls) contracts_copy && node contracts-curated.mjs controls ;;
  h6) contracts_copy && node contracts-h6-invariants.mjs ;;
  survivors) contracts_copy && node contracts-survivors.mjs run ;;
  systematic)
    # Optional extra arguments: a subset of the source files (used to resume an interrupted campaign).
    contracts_copy
    if [ "$#" -gt 1 ]; then targets=("${@:2}"); else
      targets=(src/UpgradeLock.sol src/libraries/PqcPrecompiles.sol src/libraries/ApprovalMessage.sol
        src/demo/DemoVaultV1.sol src/demo/DemoVaultV2.sol src/demo/MaliciousV2.sol)
    fi
    forge test --mutate "${targets[@]}" --mutation-jobs 3 --mutation-timeout 240 --fuzz-seed 1
    ;;
  replay)
    # Survivors recorded in an interrupted campaign's forge cache, rerun against the current tests.
    cache="$(realpath -e -- "${2:?usage: run.sh replay <forge-mutation-cache-dir>}")"
    contracts_copy && node contracts-systematic-replay.mjs "$cache"
    ;;
  signing | window)
    tools_copy
    node tools-mutants.mjs "$suite" "${@:2}"
    ;;
  arming)
    contracts_copy # the local-node test deploys from contracts/out
    tools_copy
    node tools-mutants.mjs arming "${@:2}"
    ;;
  k2)
    contracts_copy # the local-node test deploys from contracts/out
    tools_copy
    cp -r "$REPO/tools/pins" "$WORK/tools/"
    node tools-mutants.mjs k2 "${@:2}"
    ;;
  demo)
    contracts_copy # the local-node test deploys from contracts/out
    tools_copy
    cp -r "$REPO/tools/pins" "$WORK/tools/"
    node tools-mutants.mjs demo "${@:2}"
    ;;
  selftest) node "$HERE/runner-selftest.mjs" "$REPO" "$HERE/run.sh" ;;
  guard) printf 'accepted %s\n' "$WORK" ;; # used by the self-test: checks the scratch path and does nothing else
  *) die "unknown suite: $suite" ;;
esac
