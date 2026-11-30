set -u
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh
cd $HOME/qorsentinel-run/tools
LK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f; PX=0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29; V2=0x77aabe4991e5eb31138BB9e1f0C0070666752cAe
GK=$HOME/qorsentinel-keys/guardian.json
mv -n $O/approval.json $O/approval-1-expired-20261130T0107Z.json && echo "old approval renamed (sha $(sha256sum $O/approval-1-expired-20261130T0107Z.json | cut -c1-8))"
B=$(cast keccak $(cd ../contracts && forge inspect DemoVaultV2 deployedBytecode --offline))
echo "codehash=$B"
echo "== $(date -u +%FT%TZ) text only (no --yes, stdin not a terminal): key must not be opened"
npm run -s approve -- --rpc $E --lock $LK --proxy $PX --implementation $V2 --data $(cast calldata "initializeV2(uint256)" 1000000000000000000) --ttl 7200 --expect-codehash $B --expect-nonce 0 --key-file $GK --out $O/approval.json </dev/null 2>&1 | cut -c1-200
echo "exit=${PIPESTATUS[0]} approval.json exists: $([ -e $O/approval.json ] && echo YES || echo no)"
