export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh; cd $HOME/qorsentinel-run/tools
LK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f
echo "== $(date -u +%FT%TZ) LV-08 window dry run (no --broadcast)"
npm run -s window -- open --address $D --target $LK --blocks 300 --max-fee-gwei 150 --tx 30000:1 --replace | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log("dryRun",j.dryRun,"blocks",j.scope.blocks,"maxTxs",j.scope.maxTxs,"maxValue",j.scope.maxValueUqor,"targets",JSON.stringify(j.scope.targets),"seq",j.sequence,"bal",j.balanceUqor,"warnings",JSON.stringify(j.warnings))})'
echo "pending=$(cast nonce $D --block pending --rpc-url $E) gas=$(cast gas-price --rpc-url $E) wsl-head=$(( $(date +%s) - $(cast block latest -f timestamp --rpc-url $E) ))s"
echo "finalState: $(node -e 'const s=require("/home/user/qorsentinel-demo/run2/scenarios.json").result.finalState;console.log(JSON.stringify(s))' | cut -c1-600)"
npm run -s demo -- --help 2>&1 | grep -iE "evidence|lv08" | head
