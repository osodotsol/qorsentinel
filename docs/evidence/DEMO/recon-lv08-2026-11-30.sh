export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh; cd $HOME/qorsentinel-run/tools
LK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f
echo "== $(date -u +%FT%TZ)"; ls -A $O | tr '\n' ' '; echo
wc -c $O/lv08.json $O/demo-evidence.json $O/journal-lv08.jsonl
echo "== lv08.json"; node -e 'const s=require("/home/user/qorsentinel-demo/run2/lv08.json");console.log(JSON.stringify(s,(k,v)=>typeof v==="string"&&v.length>120?v.slice(0,80)+"…("+v.length+")":v,1).slice(0,5000))'
echo "== journal (kinds only)"; node -e 'for(const l of require("fs").readFileSync("/home/user/qorsentinel-demo/run2/journal-lv08.jsonl","utf8").trim().split("\n")){const j=JSON.parse(l);console.log(Object.keys(j).join(","),"|",String(j.event||j.kind||j.state||"").slice(0,60))}'
echo "== chain"
echo "pending=$(cast nonce $D --block pending --rpc-url $E) latest=$(cast nonce $D --rpc-url $E)"
curl -4 -sS -m 30 $A/cosmos/auth/v1beta1/accounts/$Q | grep -oE '"sequence": ?"[0-9]+"'
B=$(curl -4 -sS -m 30 "$BAL" | grep -oE '[0-9]+' | tail -1); echo "balance=$B lv08_spent=$((93188800-B)) attempt2=$((94093125-B)) cumulative=$((94193125-B)) floor_margin=$((B-92293125))"
npm run -s window -- status --address $D | grep -E '"(state|usedTxs|maxTxs|usedValueUqor|maxValueUqor)"'
echo "dEaD balance=$(cast balance 0x000000000000000000000000000000000000dEaD --rpc-url $E)"
echo "version=$(cast call 0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29 'version()(string)' --rpc-url $E) lock=$(cast call $LK 'status()(bool,bool,bool,uint8,bool,uint256,bool,uint256)' --rpc-url $E | tr '\n' ' ')"
