export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh; cd $HOME/qorsentinel-run/tools
node -e '
const s=require("/home/user/qorsentinel-demo/run2/scenarios.json").result;
for(const x of s.scenarios){const a=x.actual;console.log([x.id,"exp="+x.expected.outcome+(x.expected.errorName?"/"+x.expected.errorName:""),"act="+a.outcome+(a.errorName?"/"+a.errorName:""),"match="+x.matches,"blk="+a.block,a.txHash].join(" "))}
console.log("other keys:",Object.keys(s).join(","));
' > /tmp/hashes.txt; cat /tmp/hashes.txt
echo "== independent receipts (read-only)"
TOTAL=0
while read id e a m b h; do case $h in 0x*) ;; *) continue;; esac
  cast receipt $h --rpc-url $E --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);const g=BigInt(r.gasUsed),p=BigInt(r.effectiveGasPrice);console.log(process.argv[1],"status",parseInt(r.status,16),"block",parseInt(r.blockNumber,16),"from",r.from.slice(0,8),"to",r.to.slice(0,8),"gasUsed",String(g),"fee_uqor",String(g*p/10n**12n))})' $id
  echo "   tx nonce=$(cast tx $h nonce --rpc-url $E) gas=$(cast tx $h gas --rpc-url $E) value=$(cast tx $h value --rpc-url $E)"
done < /tmp/hashes.txt
