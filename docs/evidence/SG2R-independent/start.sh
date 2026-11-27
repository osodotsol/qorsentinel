#!/usr/bin/env bash
set -euo pipefail
export PATH="$HOME/node/bin:$HOME/.foundry/bin:$PATH"
cd /mnt/c/Users/USER/QorSentinel
python3 docs/evidence/SG2R-independent/prepare.py
WORK=$(cat docs/evidence/SG2R-independent/scratch-path.txt)
cd "$WORK/contracts"
forge test --match-contract SG2Regression --fuzz-seed 1
