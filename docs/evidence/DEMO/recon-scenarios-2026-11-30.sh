set -u
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh; cd $HOME/qorsentinel-run/tools
LK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f; PA=0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3; PX=0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29; V2=0x77aabe4991e5eb31138BB9e1f0C0070666752cAe
echo "== $(date -u +%FT%TZ) reconciliation (read-only) clone=$(git -C .. rev-parse --short HEAD) status=[$(git -C .. status --porcelain)]"
echo "run2: $(ls -A $O | tr '\n' ' ')"
wc -c $O/scenarios.json $O/journal-scenarios.jsonl
node -e '
const s=require(process.env.O+"/scenarios.json");
console.log("top keys:",Object.keys(s).join(","));
console.log(JSON.stringify(s,(k,v)=>typeof v==="string"&&v.length>140?v.slice(0,70)+"…("+v.length+")":v,1).slice(0,9000));
'
echo "== chain"
echo "pending=$(cast nonce $D --block pending --rpc-url $E) latest=$(cast nonce $D --rpc-url $E)"
curl -4 -sS -m 30 $A/cosmos/auth/v1beta1/accounts/$Q | grep -oE '"sequence": ?"[0-9]+"'
B=$(curl -4 -sS -m 30 "$BAL" | grep -oE '[0-9]+' | tail -1); echo "balance=$B spent_since_arming_state=$((93496641-B)) attempt2_total=$((94093125-B)) cumulative=$((94193125-B))"
npm run -s window -- status --address $D | grep -E '"(state|usedTxs|maxTxs|usedValueUqor|maxValueUqor|expiryHeight)"'
echo "impl slot=$(cast storage $PX 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $E | cut -c27-) (V2 $V2)"
echo "version=$(cast call $PX 'version()(string)' --rpc-url $E) totalDeposits=$(cast call $PX 'totalDeposits()(uint256)' --rpc-url $E) vaultBalance=$(cast balance $PX --rpc-url $E) owner=$(cast call $PX 'owner()(address)' --rpc-url $E)"
echo "V2 codehash on chain=$(cast codehash $V2 --rpc-url $E) implcodehash=$(cast codehash $V2 --rpc-url $E)"
echo "lock.nonce=$(cast call $LK 'nonce()(uint256)' --rpc-url $E) status=$(cast call $LK 'status()(bool,bool,bool,uint8,bool,uint256,bool,uint256)' --rpc-url $E | tr '\n' ' ')"
echo "proxyAdmin.owner=$(cast call $PA 'owner()(address)' --rpc-url $E)"
echo "block=$(cast block-number --rpc-url $E) gas=$(cast gas-price --rpc-url $E)"
