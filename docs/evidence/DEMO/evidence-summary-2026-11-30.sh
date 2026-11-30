export PATH=$HOME/node/bin:$PATH
node -e '
const e=require("/home/user/qorsentinel-demo/run2/demo-evidence.json");
const sh=o=>JSON.stringify(o,(k,v)=>typeof v==="string"&&v.length>70?v.slice(0,40)+"…("+v.length+")":v);
for(const k of ["schema","label","trust","tier","commit","utc","source","chainId","summary"])console.log(k,"=",sh(e[k]));
console.log("stack",sh(e.stack).slice(0,700)); console.log("arming",sh(e.arming).slice(0,500));
console.log("calls",e.calls.map(c=>c.id+":"+c.matches).join(" "));
console.log("finalState",sh(e.finalState).slice(0,400));
function keys(o,p=""){let r=[];if(o&&typeof o=="object")for(const[k,v]of Object.entries(o))r.push(...(typeof v=="object"&&v?keys(v,p+k+"."):[p+k]));return r}
console.log("distinct field names:",[...new Set(keys(e).map(x=>x.replace(/\d+\./g,"")))].join(" ").slice(0,1800));
'
