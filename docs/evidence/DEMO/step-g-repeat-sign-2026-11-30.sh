set -u
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh
cd $HOME/qorsentinel-run/tools
LK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f; PX=0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29; V2=0x77aabe4991e5eb31138BB9e1f0C0070666752cAe
GK=$HOME/qorsentinel-keys/guardian.json
B=$(cast keccak $(cd ../contracts && forge inspect DemoVaultV2 deployedBytecode --offline))
[ -e $O/approval.json ] && { echo "approval.json already exists"; exit 1; }
echo "== $(date -u +%FT%TZ) STEP G (repeat): sign offline, nothing sent"
npm run -s approve -- --rpc $E --lock $LK --proxy $PX --implementation $V2 --data $(cast calldata "initializeV2(uint256)" 1000000000000000000) --ttl 7200 --expect-codehash $B --expect-nonce 0 --key-file $GK --out $O/approval.json --yes > /dev/null 2>$O/approve2.stderr
echo "approve exit=$?"; sed -n '1,40p' $O/approve2.stderr | cut -c1-200
echo "approval.json: $(stat -c '%a %s bytes' $O/approval.json 2>&1) sha256=$(sha256sum $O/approval.json | cut -c1-8)…$(sha256sum $O/approval.json | cut -c61-64)"
chmod 644 $O/approval.json 2>/dev/null
echo "== verification (public data only)"
cp /mnt/c/Users/USER/AppData/Local/Temp/claude/9da909aa98717dd5/30b45bd8-b27f-4f74-871a-5c75e3f093d1/scratchpad/verify-approval.mts $HOME/qorsentinel-demo/probe/verify-approval.mts
node --dns-result-order=ipv4first --no-network-family-autoselection --import tsx $HOME/qorsentinel-demo/probe/verify-approval.mts 2>&1 | cut -c1-400
echo "== state after: nonce pending=$(cast nonce $D --block pending --rpc-url $E) balance=$(curl -4 -sS -m 30 "$BAL" | grep -oE '[0-9]+' | tail -1) lock.nonce=$(cast call $LK 'nonce()(uint256)' --rpc-url $E)"
echo "deadline: $(node -e "const d=require('$O/approval.json').deadline;console.log(d,new Date(d*1000).toISOString())")"
