set -u
export PATH=$HOME/node/bin:$HOME/.foundry/bin:$PATH
source $HOME/qorsentinel-demo/run2/env.sh
cd $HOME/qorsentinel-run/tools
LK=0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f; PA=0xC391f3DCD2f4a64328B148F65Ba5aE9b7069e4e3; PX=0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29
echo "== $(date -u +%FT%TZ) recon4 (read-only) clone HEAD=$(git -C .. rev-parse --short HEAD) status=[$(git -C .. status --porcelain)]"
npm run -s k2 -- pins
npm run -s fingerprint -- --verify $O/guardian-fingerprint.json --rpc $E 2>&1 | tail -1
echo "chainId=$(cast chain-id --rpc-url $E) block=$(cast block-number --rpc-url $E) pending=$(cast nonce $D --block pending --rpc-url $E) latest=$(cast nonce $D --rpc-url $E)"
curl -4 -sS -m 30 $A/cosmos/auth/v1beta1/accounts/$Q | grep -oE '"sequence": ?"[0-9]+"'
echo "balance=$(curl -4 -sS -m 30 "$BAL" | grep -oE '[0-9]+' | tail -1)"
echo "gasPrice=$(cast gas-price --rpc-url $E) wsl-head=$(( $(date +%s) - $(cast block latest -f timestamp --rpc-url $E) ))s"; timedatectl | grep -i synchron
echo "lock.nonce=$(cast call $LK 'nonce()(uint256)' --rpc-url $E) status=$(cast call $LK 'status()(bool,bool,bool,uint8,bool,uint256,bool,uint256)' --rpc-url $E | tr '\n' ' ')"
echo "proxyAdmin.owner=$(cast call $PA 'owner()(address)' --rpc-url $E)"
echo "impl slot=$(cast storage $PX 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url $E | cut -c27-)"
echo "proxy.version=$(cast call $PX 'version()(string)' --rpc-url $E) totalDeposits=$(cast call $PX 'totalDeposits()(uint256)' --rpc-url $E) balance=$(cast balance $PX --rpc-url $E)"
npm run -s window -- status --address $D | grep -E '"(state|usedTxs|maxTxs)"'
echo "old approval deadline: $(node -e "const d=require('$O/approval.json').deadline;console.log(d,new Date(d*1000).toISOString())") now=$(date -u +%FT%TZ)"
echo "run2: $(ls -A $O | tr '\n' ' ')"
echo "nonce-19 tx check: $(cast tx-by-nonce 2>/dev/null; true)"
