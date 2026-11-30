set -u
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
S=/mnt/c/Users/USER/AppData/Local/Temp/claude/9da909aa98717dd5/11f51d5c-27e2-4e56-9a6c-4d7f839af97e/scratchpad
D=0x6807A9109DD5092926a6F67b7B7d08b9F1c95Df8; G=0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e
E=https://evm-testnet.qore.host; A=https://api-testnet.qore.host; Q=qor1dqr6jyya65yjjf4x7eahklggh8cujh0cx53jdy
O=$HOME/qorsentinel-demo/run1
cd $HOME/qorsentinel-run/tools
echo "== $(date -u +%FT%TZ) clone HEAD=$(git rev-parse --short HEAD) status=[$(git -C .. status --porcelain)]"
echo "== DNS, 20 lookups per host"
for h in evm-testnet.qore.host api-testnet.qore.host rpc-testnet.qore.host; do f=0; for i in $(seq 20); do getent ahostsv4 $h >/dev/null || f=$((f+1)); sleep 0.5; done; echo "$h failures=$f/20"; done
echo "== HTTPS, 10 requests per host (slowest total)"
for u in $E $A/cosmos/base/tendermint/v1beta1/node_info https://rpc-testnet.qore.host/status; do f=0; m=0; for i in $(seq 10); do t=$(curl -4 -s -o /dev/null -m 30 -w '%{time_total}' -H 'content-type: application/json' $([[ $u == $E ]] && echo --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}') $u) || f=$((f+1)); m=$(echo "$t $m" | awk '{print ($1>$2)?$1:$2}'); done; echo "$u failures=$f/10 slowest=${m}s"; done
echo "== clock"; for i in 1 2 3; do h=$(cast block latest -f timestamp --rpc-url $E); n=$(date +%s); echo "wsl-head=$((n-h))s"; sleep 2; done
timedatectl | grep -i synchron
echo "== chain"; echo "chainId=$(cast chain-id --rpc-url $E) block=$(cast block-number --rpc-url $E) anchor=$(cast block 10752329 -f hash --rpc-url $E)"
echo "gasPrice=$(cast gas-price --rpc-url $E) baseFee=$(cast block latest -f baseFeePerGas --rpc-url $E)"
echo "pendingNonce=$(cast nonce $D --block pending --rpc-url $E) latestNonce=$(cast nonce $D --rpc-url $E)"
curl -4 -s -m 30 $A/cosmos/auth/v1beta1/accounts/$Q | grep -oE '"sequence": ?"[0-9]+"'
curl -4 -s -m 30 "$A/cosmos/bank/v1beta1/balances/$Q/by_denom?denom=uqor"; echo
echo "guardianBalanceWei=$(cast balance $G --rpc-url $E) guardianNonce=$(cast nonce $G --rpc-url $E)"
T=$(date +%s); npm run -s window -- status --address $D | grep -E '"(state|found)"'; echo "window status $(( $(date +%s)-T ))s"
npm run -s fingerprint -- --verify $O/guardian-fingerprint.json --rpc $E 2>&1 | tail -1
echo "== window dry run"
npm run -s window -- open --address $D --unscoped-for-deployment --blocks 300 --max-fee-gwei 150 --tx 470000 --tx 620000 --tx 510000 --tx 860000 --tx 2350000 | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log("dryRun",j.dryRun,"blocks",j.scope.blocks,"maxTxs",j.scope.maxTxs,"maxValue",j.scope.maxValueUqor,"targets",JSON.stringify(j.scope.targets),"seq",j.sequence,"bal",j.balanceUqor,"warnings",JSON.stringify(j.warnings))})'
echo "== CLI rehearsal (throwaway folder; check is expected to stop at 'window is none')"
R=$HOME/qorsentinel-demo/rehearsal-$(date +%H%M%S); mkdir -p $R
T=$(date +%s); npm run -s demo -- plan --phase deploy --deployer $D --guardian $G --fingerprint $O/guardian-fingerprint.json --rpc $E --rest $A --out $R/plan.json 2>$R/plan.err >/dev/null; echo "plan rc=$? $(( $(date +%s)-T ))s stderr-lines=$(wc -l <$R/plan.err)"
node -e 'const p=require(process.argv[1]);console.log("nonceStart",p.nonceStart,"txs",p.txs.length,"window",JSON.stringify(p.window))' $R/plan.json
T=$(date +%s); npm run -s demo -- check --plan $R/plan.json --rpc $E --rest $A --out $R/check.json >$R/check.out 2>&1; echo "check rc=$? $(( $(date +%s)-T ))s: $(grep -oE 'window is none' $R/check.out | head -1)"
echo "== module probe, 5 rounds"
mkdir -p $HOME/qorsentinel-demo/probe; cp $S/probe6.mts $HOME/qorsentinel-demo/probe/probe6.mts
node --dns-result-order=ipv4first --no-network-family-autoselection --import tsx $HOME/qorsentinel-demo/probe/probe6.mts
echo "== after: $(date -u +%FT%TZ) pendingNonce=$(cast nonce $D --block pending --rpc-url $E) wsl-head=$(( $(date +%s)-$(cast block latest -f timestamp --rpc-url $E) ))s"
npm run -s window -- status --address $D | grep -E '"state"'
echo "run1: $(ls $O | tr '\n' ' ')"; echo "run2 exists: $([ -e $HOME/qorsentinel-demo/run2 ] && echo yes || echo no)"
echo "clone status=[$(git -C .. status --porcelain)]"
