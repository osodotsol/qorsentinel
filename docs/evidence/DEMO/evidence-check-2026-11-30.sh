export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh; cd $HOME/qorsentinel-run/tools
H=0x50fcc9be0f0ea8774c1622fbab205b85fef6c9681426116a7617c45d35538816
echo "== journal-lv08 (public)"; cut -c1-260 $O/journal-lv08.jsonl
echo "== evidence"
node -e '
const e=require("/home/user/qorsentinel-demo/run2/demo-evidence.json");
console.log("keys",Object.keys(e).join(","));
const walk=(o,p="")=>{if(o&&typeof o=="object")for(const[k,v]of Object.entries(o))walk(v,p+"/"+k);else if(typeof o=="string"&&o.length>400)console.log("LONG",p,o.length)};walk(e);
console.log(JSON.stringify(e.meta||e.header||{},null,1).slice(0,900));
for(const k of Object.keys(e)){const v=e[k];console.log(k,Array.isArray(v)?"array["+v.length+"]":typeof v)}
const j=JSON.stringify(e);
console.log("secret-ish words:",["secretKey","privateKey","mnemonic","seed","recovery","BEGIN"].filter(w=>j.toLowerCase().includes(w.toLowerCase())));
console.log("ids:",JSON.stringify((e.scenarios||e.results||[]).map?.(x=>x.id+":"+(x.matches??x.passed))));
'
echo "== schema doc"; grep -n "demo-evidence\|allow-list\|allowlist" /mnt/c/Users/USER/QorSentinel/docs/evidence/DEMO/SCHEMA.md | head
