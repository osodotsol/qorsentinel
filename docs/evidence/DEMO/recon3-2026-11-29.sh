set -u
source $HOME/qorsentinel-demo/run2/env.sh
R=$O/record.json
j(){ node -e "const d=require('$R');console.log(eval(process.argv[1]))" "$1"; }
V1=$(j 'd.creations.v1.address'); V2=$(j 'd.creations.v2.address'); PX=$(j 'd.creations.proxy.address'); LK=$(j 'd.creations.lock.address'); PA=$(j 'd.proxyAdmin')
H=0xe153fa4a07761887003e23e2320aa277305eefd6f4ae38e99d891ca4f35aabad
echo "== $(date -u +%FT%TZ) clone HEAD=$(git -C .. rev-parse --short HEAD) status=[$(git -C .. status --porcelain)]"
echo "== arm receipt"
cast receipt $H --rpc-url $E --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);console.log("status",r.status,"block",parseInt(r.blockNumber,16),"from",r.from,"to",r.to,"gasUsed",parseInt(r.gasUsed,16),"effGasPrice",parseInt(r.effectiveGasPrice,16),"fee_wei",BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice),"logs",r.logs.length);for(const l of r.logs)console.log(" log",l.address,l.topics[0].slice(0,18)+"…",l.topics.slice(1).map(t=>"0x"+t.slice(26)).join(" "))})'
echo "tx nonce=$(cast tx $H nonce --rpc-url $E) gas=$(cast tx $H gas --rpc-url $E) to=$(cast tx $H to --rpc-url $E) value=$(cast tx $H value --rpc-url $E) input=$(cast tx $H input --rpc-url $E)"
echo "expected transferOwnership($LK) calldata: $(cast calldata 'transferOwnership(address)' $LK)"
echo "== account"; echo "pending=$(cast nonce $D --block pending --rpc-url $E) latest=$(cast nonce $D --rpc-url $E)"
curl -4 -sS -m 30 $A/cosmos/auth/v1beta1/accounts/$Q | grep -oE '"sequence": ?"[0-9]+"'
B=$(curl -4 -sS -m 30 "$BAL" | grep -oE '[0-9]+' | tail -1); echo "balance=$B spent_since_deploy=$((93600031-B)) spent_attempt2=$((94093125-B)) cumulative=$((94193125-B))"
npm run -s window -- status --address $D | grep -E '"(state|found|usedTxs|maxTxs|expiryHeight|openedHeight|usedValueUqor|maxValueUqor)"'
echo "== ownership and lock"
echo "proxyAdmin.owner=$(cast call $PA 'owner()(address)' --rpc-url $E) (want lock $LK)"
echo "lock.status=$(cast call $LK 'status()(bool,bool,bool,uint8,bool,uint256,bool,uint256)' --rpc-url $E | tr '\n' ' ')"
echo "lock.guardian=$(cast call $LK 'guardian()(address)' --rpc-url $E) keyHash=$(cast call $LK 'guardianKeyHash()(bytes32)' --rpc-url $E | cut -c1-12)… nonce(proxy)=$(cast call $LK 'nonce()(uint256)' --rpc-url $E 2>&1 | head -1)"
echo "impl slot=$(cast storage $PX 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $E) (want v1 $V1)"
echo "admin slot=$(cast storage $PX 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103 --rpc-url $E)"
echo "proxy.version=$(cast call $PX 'version()(string)' --rpc-url $E) owner=$(cast call $PX 'owner()(address)' --rpc-url $E) totalDeposits=$(cast call $PX 'totalDeposits()(uint256)' --rpc-url $E) balance=$(cast balance $PX --rpc-url $E)"
echo "registry guardian key: $(cast call 0x0000000000000000000000000000000000000a02 'pqcKeyStatus(address)(bool,uint8,bool,bytes)' $G --rpc-url $E | head -3 | cut -c1-40 | tr '\n' ' ')"
echo "== arm journal vs chain"; cat $O/journal-arm.jsonl | head -4 | cut -c1-200
echo "run2: $(ls -A $O | tr '\n' ' ')"
