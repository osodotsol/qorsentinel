#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/node/bin:$HOME/.foundry/bin:$PATH"
REPO=/mnt/c/Users/USER/QorSentinel
EVIDENCE="$REPO/docs/evidence/SG2R-independent"
WORK=$(cat "$EVIDENCE/scratch-path.txt")
run_check() {
  local name=$1
  shift
  local result=0
  "$@" >"$EVIDENCE/$name.log" 2>&1 || result=$?
  printf '%s exit=%s\n' "$name" "$result" | tee -a "$EVIDENCE/summary.txt"
}
cd "$WORK/contracts"
run_check forge forge test --fuzz-seed 1
run_check layout-selftest node script/test-storage-layout-check.mjs
run_check layout node script/check-storage-layout.mjs
cd "$WORK/tools"
run_check typecheck npm run typecheck
run_check public-node node --import tsx --test test/fixtures.test.ts test/message.test.ts test/arming.test.ts test/reads.test.ts
run_check window-keyfree node --import tsx --test --test-name-pattern='^(budget|scope policy|window state|rejection classification|lifecycle)( |$)' test/window.test.ts
run_check arming-e2e node --import tsx --test test/e2e/arming.e2e.ts
cd "$REPO"
run_check runner-selftest bash docs/evidence/SG2R/mutation/run.sh selftest
cp docs/evidence/SG2R/mutation/*.mjs "$WORK/contracts/"
cd "$WORK/contracts"
run_check runner-controls node contracts-curated.mjs controls
