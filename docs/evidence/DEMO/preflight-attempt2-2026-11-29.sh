set -u
source $HOME/qorsentinel-demo/run2/env.sh   # cd's into the clone's tools
S=/mnt/c/Users/USER/AppData/Local/Temp/claude/9da909aa98717dd5/11f51d5c-27e2-4e56-9a6c-4d7f839af97e/scratchpad
# bounded read-only retry: at most 3 attempts, 2 s apart; used for reads only
r(){ local i out; for i in 1 2 3; do out=$("$@" 2>&1) && { echo "$out"; return 0; }; echo "  (read attempt $i failed: ${out:0:120})" >&2; sleep 2; done; echo "READ FAILED"; return 1; }
echo "== $(date -u +%FT%TZ) final pre-flight, attempt 2 (read-only)"
echo "clone HEAD=$(git rev-parse HEAD) status=[$(git -C .. status --porcelain)] changes-since-7ff3175=[$(git -C .. diff --stat 7ff3175 -- tools contracts)]"
(cd ../contracts && forge build --offline 2>&1 | tail -1); npm run -s k2 -- pins
r npm run -s fingerprint -- --verify $O/guardian-fingerprint.json --rpc $E | tail -1
echo "chainId=$(r cast chain-id --rpc-url $E) anchor=$(r cast block 10752329 -f hash --rpc-url $E)"
echo "pendingNonce=$(r cast nonce $D --block pending --rpc-url $E) latestNonce=$(r cast nonce $D --rpc-url $E)"
r curl -4 -sS -f -m 30 $A/cosmos/auth/v1beta1/accounts/$Q | grep -oE '"sequence": ?"[0-9]+"'
echo "balance=$(r curl -4 -sS -f -m 30 "$BAL")"
echo "gasPrice=$(r cast gas-price --rpc-url $E) baseFee=$(r cast block latest -f baseFeePerGas --rpc-url $E)"
for i in 1 2 3; do echo "wsl-head=$(( $(date +%s) - $(r cast block latest -f timestamp --rpc-url $E) ))s"; sleep 1; done; timedatectl | grep -i synchron
T=$(date +%s); r npm run -s window -- status --address $D | grep -E '"(state|found|expiryHeight)"'; echo "window status $(( $(date +%s)-T ))s"
echo "== window open, DRY RUN (no --broadcast)"
r npm run -s window -- open --address $D $WIN | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log("dryRun",j.dryRun,"blocks",j.scope.blocks,"maxTxs",j.scope.maxTxs,"maxValue",j.scope.maxValueUqor,"targets",JSON.stringify(j.scope.targets),"seq",j.sequence,"bal",j.balanceUqor,"warnings",JSON.stringify(j.warnings))})'
echo "== network timing: 3 hosts x 10 HTTPS requests"
for u in $E $A/cosmos/base/tendermint/v1beta1/node_info https://rpc-testnet.qore.host/status; do f=0; m=0; for i in $(seq 10); do t=$(curl -4 -s -o /dev/null -m 30 -w '%{time_total}' -H 'content-type: application/json' $([[ $u == $E ]] && echo --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}') $u) || f=$((f+1)); m=$(echo "$t $m" | awk '{print ($1>$2)?$1:$2}'); done; echo "$u failures=$f/10 slowest=${m}s"; done
echo "== timing rounds (committed modules)"
cp $S/probe6.mts $HOME/qorsentinel-demo/probe/probe6.mts
node --dns-result-order=ipv4first --no-network-family-autoselection --import tsx $HOME/qorsentinel-demo/probe/probe6.mts 2>&1 | grep -vE "FAIL checkWindow after [0-9]+ms: window: window is expired"
echo "== after $(date -u +%FT%TZ): pendingNonce=$(r cast nonce $D --block pending --rpc-url $E)"
echo "run2: $(ls -A $O | tr '\n' ' ')"; echo "key files (mode only): $(stat -c '%a %n' $DK $HOME/qorsentinel-keys/guardian.json | sed "s#$HOME#~#g" | tr '\n' ' ')"
