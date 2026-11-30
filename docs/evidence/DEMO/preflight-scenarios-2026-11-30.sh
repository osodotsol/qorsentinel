set -u
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH; cd $HOME/qorsentinel-run/tools
source $HOME/qorsentinel-demo/run2/env.sh
LK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f; PA=0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3; PX=0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29
r(){ local i out; for i in 1 2 3; do out=$("$@" 2>&1) && { echo "$out"; return 0; }; echo "  (read attempt $i failed)" >&2; sleep 2; done; echo "READ FAILED"; return 1; }
NOW=$(date +%s); DL=$(node -e "console.log(require('$O/approval.json').deadline)")
echo "== $(date -u +%FT%TZ) pre-flight for S1/S2 (read-only)"
echo "approval deadline $DL ($(date -u -d @$DL +%FT%TZ)): remaining $((DL-NOW)) s; plan must be made with >1800 s left (latest plan time $(date -u -d @$((DL-1800)) +%T) UTC); S2 itself must finish before the deadline"
echo "approval sha256=$(sha256sum $O/approval.json | cut -c1-8)…; files: $(ls -A $O | tr '\n' ' ')"
echo "clone HEAD=$(git -C .. rev-parse --short HEAD) status=[$(git -C .. status --porcelain)]"; npm run -s k2 -- pins
r npm run -s fingerprint -- --verify $O/guardian-fingerprint.json --rpc $E | tail -1
echo "chainId=$(r cast chain-id --rpc-url $E) pending=$(r cast nonce $D --block pending --rpc-url $E) latest=$(r cast nonce $D --rpc-url $E)"
B=$(r curl -4 -sS -f -m 30 "$BAL" | grep -oE '[0-9]+' | tail -1); echo "balance=$B (floor 92293125; worst case after S2 $((B-629000)); margin over floor after S2 worst $((B-629000-92293125)))"
echo "gasPrice=$(r cast gas-price --rpc-url $E) baseFee=$(r cast block latest -f baseFeePerGas --rpc-url $E)"
for i in 1 2; do echo "wsl-head=$(( $(date +%s) - $(r cast block latest -f timestamp --rpc-url $E) ))s"; sleep 1; done; timedatectl | grep -i synchron
echo "lock.nonce=$(cast call $LK 'nonce()(uint256)' --rpc-url $E) status=$(cast call $LK 'status()(bool,bool,bool,uint8,bool,uint256,bool,uint256)' --rpc-url $E | tr '\n' ' ')"
echo "proxyAdmin.owner=$(cast call $PA 'owner()(address)' --rpc-url $E)"
echo "proxy.version=$(cast call $PX 'version()(string)' --rpc-url $E) impl=$(cast storage $PX 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $E | cut -c27-) totalDeposits=$(cast call $PX 'totalDeposits()(uint256)' --rpc-url $E) balance=$(cast balance $PX --rpc-url $E) owner=$(cast call $PX 'owner()(address)' --rpc-url $E)"
npm run -s window -- status --address $D | grep -E '"(state|usedTxs)"'
echo "== window dry run (scenarios, no --broadcast)"
r npm run -s window -- open --address $D --target $LK --target $PA --target $PX --blocks 900 --max-fee-gwei 150 --tx 120000:10000000000000000 --tx 120000 --tx 600000 --tx 600000 --tx 600000 --tx 700000 --tx 120000 --tx 600000 --replace | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log("dryRun",j.dryRun,"blocks",j.scope.blocks,"maxTxs",j.scope.maxTxs,"maxValue",j.scope.maxValueUqor,"targets",JSON.stringify(j.scope.targets),"seq",j.sequence,"bal",j.balanceUqor,"warnings",JSON.stringify(j.warnings))})'
echo "== timing: 3 hosts x 10 HTTPS; 2 module rounds"
for u in $E $A/cosmos/base/tendermint/v1beta1/node_info https://rpc-testnet.qore.host/status; do f=0; m=0; for i in $(seq 10); do t=$(curl -4 -s -o /dev/null -m 30 -w '%{time_total}' -H 'content-type: application/json' $([[ $u == $E ]] && echo --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}') $u) || f=$((f+1)); m=$(echo "$t $m" | awk '{print ($1>$2)?$1:$2}'); done; echo "$u failures=$f/10 slowest=${m}s"; done
sed -i 's/i <= 5/i <= 2/' $HOME/qorsentinel-demo/probe/probe6.mts
node --dns-result-order=ipv4first --no-network-family-autoselection --import tsx $HOME/qorsentinel-demo/probe/probe6.mts 2>&1 | grep -vE "FAIL checkWindow after [0-9]+ms: window: window is expired"
echo "== after $(date -u +%FT%TZ): pending=$(cast nonce $D --block pending --rpc-url $E) remaining $(( DL-$(date +%s) )) s"
