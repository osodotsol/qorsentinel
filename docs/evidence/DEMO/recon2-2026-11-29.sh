set -u
source $HOME/qorsentinel-demo/run2/env.sh
R=$O/record.json
j(){ python3 -c "import json,sys;d=json.load(open('$R'));print(eval(sys.argv[1]))" "$1"; }
V1=$(j 'd["creations"]["v1"]["address"]'); V2=$(j 'd["creations"]["v2"]["address"]'); MAL=$(j 'd["creations"]["malicious"]["address"]')
PX=$(j 'd["creations"]["proxy"]["address"]'); LK=$(j 'd["creations"]["lock"]["address"]'); PA=$(j 'd["proxyAdmin"]')
echo "== $(date -u +%FT%TZ) clone HEAD=$(git -C .. rev-parse --short HEAD) status=[$(git -C .. status --porcelain)]"
echo "== account"; echo "pending=$(cast nonce $D --block pending --rpc-url $E) latest=$(cast nonce $D --rpc-url $E)"
curl -4 -sS -m 30 $A/cosmos/auth/v1beta1/accounts/$Q | grep -oE '"sequence": ?"[0-9]+"'
echo "balance=$(curl -4 -sS -m 30 "$BAL")"; echo "spent_uqor=$((94093125-$(curl -4 -sS -m 30 "$BAL" | grep -oE '[0-9]+' | tail -1)))"
npm run -s window -- status --address $D | grep -E '"(state|found|usedTxs|maxTxs|expiryHeight|openedHeight|usedValueUqor|maxValueUqor)"'
echo "== receipts"
for s in v1 v2 malicious proxy lock; do
  H=$(j "d['creations']['$s']['txHash']"); X=$(j "d['creations']['$s']['address']")
  echo "-- $s tx=$H"
  cast receipt $H --rpc-url $E --json | python3 -c "import json,sys;r=json.load(sys.stdin);print(' status',r['status'],'block',int(r['blockNumber'],16),'from',r['from'],'to',r['to'],'contract',r['contractAddress'],'gasUsed',int(r['gasUsed'],16),'effGasPrice',int(r['effectiveGasPrice'],16),'fee_wei',int(r['gasUsed'],16)*int(r['effectiveGasPrice'],16),'logs',len(r['logs']))"
  echo " code bytes=$(( ($(cast code $X --rpc-url $E | wc -c)-3)/2 )) nonce_of_tx=$(cast tx $H nonce --rpc-url $E) gasLimit=$(cast tx $H gas --rpc-url $E)"
done
echo "== configuration (getters)"
echo "lock.guardian=$(cast call $LK 'guardian()(address)' --rpc-url $E) (want $G)"
echo "lock.guardianKeyHash=$(cast call $LK 'guardianKeyHash()(bytes32)' --rpc-url $E)"
echo "lock.proxy=$(cast call $LK 'proxy()(address)' --rpc-url $E) (want $PX)"
echo "lock.proxyAdmin=$(cast call $LK 'proxyAdmin()(address)' --rpc-url $E) (want $PA)"
echo "lock.expectedChainId=$(cast call $LK 'expectedChainId()(uint256)' --rpc-url $E)"
echo "lock.status=$(cast call $LK 'status()(bool,bool,bool,uint8,bool,uint256,bool,uint256)' --rpc-url $E | tr '\n' ' ')"
echo "registry pqcKeyStatus(guardian)=$(cast call 0x0000000000000000000000000000000000000a02 'pqcKeyStatus(address)(bool,uint8,bool,bytes)' $G --rpc-url $E | head -3 | cut -c1-60 | tr '\n' ' ')"
echo "proxy.version=$(cast call $PX 'version()(string)' --rpc-url $E) owner=$(cast call $PX 'owner()(address)' --rpc-url $E) totalDeposits=$(cast call $PX 'totalDeposits()(uint256)' --rpc-url $E) balance=$(cast balance $PX --rpc-url $E)"
echo "proxyAdmin.owner=$(cast call $PA 'owner()(address)' --rpc-url $E) (want deployer $D)"
echo "impl slot=$(cast storage $PX 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $E) (want v1 $V1)"
echo "admin slot=$(cast storage $PX 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103 --rpc-url $E) (want $PA)"
echo "== bytecode vs the pinned build"
cd ../contracts
for p in "v1 DemoVaultV1 $V1" "v2 DemoVaultV2 $V2" "malicious DemoVaultMalicious $MAL"; do set -- $p
  a=$(cast keccak $(cast code $3 --rpc-url $E)); b=$(cast keccak $(forge inspect $2 deployedBytecode --offline 2>/dev/null)); echo "$1 on-chain=$a built=$b $([ "$a" = "$b" ] && echo MATCH || echo DIFF)"; done
echo "(proxy, lock, proxyAdmin carry immutables or are OZ-created: checked below by the sender's provenance and arming checks)"
cd ../tools
echo "== sender checks: arm plan rehearsal, throwaway folder (not run2)"
RH=$HOME/qorsentinel-demo/rehearsal-arm-$(date +%H%M%S); mkdir -p $RH
T=$(date +%s); npm run -s demo -- plan --phase arm --deployer $D --guardian $G --fingerprint $O/guardian-fingerprint.json --record $R --rpc $E --rest $A --out $RH/plan-arm.json > $RH/plan.out 2>$RH/plan.err; echo "plan rc=$? $(( $(date +%s)-T ))s"; tail -5 $RH/plan.out | cut -c1-300; tail -3 $RH/plan.err | cut -c1-300
python3 - <<EOF
import json
p=json.load(open("$RH/plan-arm.json")); print({k:(v if not isinstance(v,(dict,list)) else "...") for k,v in p.items() if k!="record"}); print("window",p.get("window"),"txs",[(t["step"],t["nonce"],t["to"],t["gas"],t.get("value")) for t in p["txs"]])
EOF
T=$(date +%s); npm run -s demo -- check --plan $RH/plan-arm.json --rpc $E --rest $A --out $RH/check-arm.json > $RH/check.out 2>&1; echo "check rc=$? $(( $(date +%s)-T ))s: $(tail -3 $RH/check.out | cut -c1-300)"
echo "run2 files: $(ls -A $O | tr '\n' ' ')"
echo "== after $(date -u +%FT%TZ) pending=$(cast nonce $D --block pending --rpc-url $E)"
