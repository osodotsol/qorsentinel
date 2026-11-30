// READ-ONLY verification of the public approval record: offline (reviewed code), then by the chain's pqcVerify (eth_call).
const T = "/home/user/qorsentinel-run/tools/src";
const { checkApprovalRecord } = await import(`${T}/approve.ts`);
const { createRequire } = await import("node:module");
const { keccak256, hexToBytes, encodeFunctionData, decodeFunctionResult, parseAbi, toHex } = await import(
  createRequire("/home/user/qorsentinel-run/tools/package.json").resolve("viem")
);
const { readFileSync } = await import("node:fs");
const E = "https://evm-testnet.qore.host";
const O = "/home/user/qorsentinel-demo/run2";
const rec = JSON.parse(readFileSync(`${O}/approval.json`, "utf8"));
const rpc = async (method: string, params: unknown[]) =>
  (await (await fetch(E, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()) as any;

// the guardian's public key comes from the registry only (pqcKeyStatus), never from the file
const KS = parseAbi(["function pqcKeyStatus(address) view returns (bool, uint8, bytes, bool)"]);
const ksOut = await rpc("eth_call", [{ to: "0x0000000000000000000000000000000000000a02", data: encodeFunctionData({ abi: KS, functionName: "pqcKeyStatus", args: [rec.guardian] }) }, "latest"]);
const [registered, algorithmId, pk, proven] = decodeFunctionResult({ abi: KS, functionName: "pqcKeyStatus", data: ksOut.result }) as [boolean, number, `0x${string}`, boolean];
console.log(`registry: registered=${registered} algorithmId=${algorithmId} possessionProven=${proven} pkBytes=${(pk.length - 2) / 2} keccak=${keccak256(pk).slice(0, 12)}…${keccak256(pk).slice(-4)}`);

const fields = ["schema", "evmChainId", "lock", "proxy", "implementation", "implementationCodehash", "nonce", "deadline", "guardianKeyHash", "calldata"].map((k) => `${k}=${String(rec[k]).slice(0, 66)}`);
console.log("record: " + fields.join(" "));
console.log(`calldataHash=${rec.calldataHash} keccak(calldata) ${keccak256(rec.calldata) === rec.calldataHash.toLowerCase() ? "equal" : "DIFFERS"}; signature ${(rec.signature.length - 2) / 2} bytes; message ${(rec.message.length - 2) / 2} bytes`);
console.log(`deadline ${new Date(Number(rec.deadline) * 1000).toISOString()}; lock/proxy/impl/codehash/nonce/chain expected: ` + JSON.stringify({
  lock: rec.lock === "0xAd95975E775A5a14Fc068762DE27Cb7e93235D3f", proxy: rec.proxy === "0xe7876D48e8cE79Ab4063fc0A1F57a8C2EC279C29", implementation: rec.implementation === "0x77aabe4991e5eb31138BB9e1f0C0070666752cAe",
  codehash: rec.implementationCodehash === "0x046056eb08b063c66d68a0e82f516478aec2acbb10afbcaa0f51abf0d6b604f8", nonce: rec.nonce === "0", chain: rec.evmChainId === "9800",
  calldata: rec.calldata === "0x5b4e128c0000000000000000000000000000000000000000000000000de0b6b3a7640000", guardian: rec.guardian === "0x9E2BCF6f82F65CaCe4A68B5EabF764dC154B989e",
  keyHash: rec.guardianKeyHash === "0x221d7e8f443e2d83c0efdd25773c0d578ad3cb6c9675e67bc801f887b11b8ce5" }));

const problem = checkApprovalRecord(rec, hexToBytes(pk));
console.log(`offline check (SDK pqcVerify, message rebuilt from the fields, key from the registry): ${problem === undefined ? "PASS" : "FAIL " + problem}`);

// the chain's own verifier: pqcVerify(pubkey, signature, message) at 0x...0a01 (precompile argument order)
const PV = parseAbi(["function pqcVerify(bytes, bytes, bytes) view returns (bool)"]);
const call = async (sig: string) => {
  const r = await rpc("eth_call", [{ to: "0x0000000000000000000000000000000000000a01", data: encodeFunctionData({ abi: PV, functionName: "pqcVerify", args: [pk, sig as `0x${string}`, rec.message] }) }, "latest"]);
  return r.error ? `error:${String(r.error.message).slice(0, 60)}` : (r.result as string).slice(-1) === "1" ? "true" : `false(${(r.result as string).slice(0, 12)})`;
};
console.log(`chain pqcVerify(genuine signature): ${await call(rec.signature)}`);
const flipped = rec.signature.slice(0, 10) + (rec.signature[10] === "0" ? "1" : "0") + rec.signature.slice(11);
console.log(`chain pqcVerify(one nibble altered, negative control): ${await call(flipped)}`);
console.log(`no secret fields: keys=${Object.keys(rec).join(",")}`);
