// Curated integrated mutation set (87) over every product source, run against the FULL forge suite. Reconstructed from
// the categories recorded at H2-H6 (the original per-milestone scripts were not committed). Run by run.sh in a throwaway
// copy of contracts/ (cwd).   node contracts-curated.mjs [startIndex] [endIndex]
import fs from "node:fs";
import cp from "node:child_process";

const L = "src/UpgradeLock.sol";
const P = "src/libraries/PqcPrecompiles.sol";
const A = "src/libraries/ApprovalMessage.sol";
const V1 = "src/demo/DemoVaultV1.sol";
const V2 = "src/demo/DemoVaultV2.sol";
const MV = "src/demo/MaliciousV2.sol";

// [id, file, from, to, occurrence?]  `from` must be unique unless an occurrence index is given.
export const MUTANTS = [
  // ---- UpgradeLock constructor ----
  ["L01 ctor zero-address guard", L, "guardian_ == address(0) || proxy_ == address(0) || proxyAdmin_ == address(0)", "false"],
  ["L02 ctor zero key hash", L, "if (guardianKeyHash_ == bytes32(0)) revert ZeroGuardianKeyHash();", ""],
  ["L03 ctor chain check", L, "if (block.chainid != expectedChainId_) revert WrongChain(expectedChainId_, block.chainid);", ""],
  ["L04 ctor proxy==admin", L, "if (proxy_ == proxyAdmin_) revert ProxyIsProxyAdmin();", ""],
  ["L05 ctor proxy code", L, "if (proxy_.code.length == 0) revert NotAContract(proxy_);", ""],
  ["L06 ctor admin code", L, "if (proxyAdmin_.code.length == 0) revert NotAContract(proxyAdmin_);", ""],
  ["L07 ctor key pin", L, "if (registered != guardianKeyHash_) revert GuardianKeyMismatch(guardianKeyHash_, registered);", "registered;"],
  // ---- UpgradeLock execution ----
  ["L08 deadline removed", L, "if (block.timestamp > deadline) revert ApprovalExpired(deadline, block.timestamp);", ""],
  ["L09 deadline off by one", L, "if (block.timestamp > deadline)", "if (block.timestamp >= deadline)"],
  ["L10 admin-owner precheck", L, "if (ProxyAdmin(proxyAdmin).owner() != address(this)) revert AdminNotOwnedByLock();", ""],
  ["L11 key pin at execution", L, "if (actual != guardianKeyHash) revert GuardianKeyMismatch(guardianKeyHash, actual);", "actual;"],
  ["L12 signature result ignored", L, "PqcPrecompiles.requireValidSignature(pubkey, mldsaSignature, ApprovalMessage.upgradeMessage(a));", "PqcPrecompiles.tryVerify(pubkey, mldsaSignature, ApprovalMessage.upgradeMessage(a));"],
  ["L13 no verification at all", L, "PqcPrecompiles.requireValidSignature(pubkey, mldsaSignature, ApprovalMessage.upgradeMessage(a));", ""],
  ["L14 key flags not required", L, "bytes memory pubkey = PqcPrecompiles.requireGuardianKey(guardian);", "(, PqcPrecompiles.KeyStatus memory ks_) = PqcPrecompiles.tryKeyStatus(guardian);\n        bytes memory pubkey = ks_.pubkey;"],
  ["L15 nonce not incremented", L, "nonce = usedNonce + 1;", "nonce = usedNonce;"],
  ["L16 nonce +2", L, "nonce = usedNonce + 1;", "nonce = usedNonce + 2;"],
  ["L17 event nonce wrong", L, "emit UpgradeExecuted(usedNonce,", "emit UpgradeExecuted(usedNonce + 1,"],
  ["L18 event submitter wrong", L, "a.calldataHash, msg.sender);", "a.calldataHash, address(this));"],
  ["L19 event removed", L, "emit UpgradeExecuted(usedNonce, implementation, a.implementationCodehash, a.calldataHash, msg.sender);", ""],
  ["L20 nonReentrant removed", L, ") external nonReentrant {", ") external {"],
  ["L21 upgrade call removed", L, "ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data);", ""],
  ["L22 upgrade failure swallowed", L, "ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data);", "try ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data) {} catch {}"],
  ["L23 init calldata dropped", L, "upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data);", "upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, \"\");"],
  ["L24 interaction before effects", L, "        nonce = usedNonce + 1;\n        emit UpgradeExecuted(usedNonce, implementation, a.implementationCodehash, a.calldataHash, msg.sender);\n", "        ProxyAdmin(proxyAdmin).upgradeAndCall(ITransparentUpgradeableProxy(proxy), implementation, data);\n        nonce = usedNonce + 1;\n        emit UpgradeExecuted(usedNonce, implementation, a.implementationCodehash, a.calldataHash, msg.sender);\n"],
  ["L25 signature length wrong constant", L, "if (mldsaSignature.length != PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH) {", "if (mldsaSignature.length > PqcPrecompiles.ML_DSA_87_SIGNATURE_LENGTH) {"],
  // ---- bound fields ----
  ["L26 impl code check", L, "if (implementation.code.length == 0) revert NotAContract(implementation);", ""],
  ["L27 views/exec chain check (both)", L, "if (block.chainid != expectedChainId) revert WrongChain(expectedChainId, block.chainid);\n        if (implementation", "if (implementation"],
  ["L28 chain id not bound", L, "evmChainId: block.chainid,", "evmChainId: expectedChainId,"],
  ["L29 lock not bound", L, "lock: address(this),", "lock: address(0),"],
  ["L30 proxy not bound", L, "proxy: proxy,\n", "proxy: address(0),\n"],
  ["L31 implementation not bound", L, "implementation: implementation,\n", "implementation: address(0),\n"],
  ["L32 codehash not bound", L, "implementationCodehash: implementation.codehash,", "implementationCodehash: bytes32(0),"],
  ["L33 calldata not bound", L, "calldataHash: calldataHash,", "calldataHash: calldataHash & bytes32(0),"],
  ["L34 nonce not bound", L, "nonce: nonce_,", "nonce: nonce_ * 0,"],
  ["L35 deadline not bound", L, "deadline: deadline\n", "deadline: deadline * 0\n"],
  ["L36 approvalData ignores calldata", L, "return ApprovalMessage.upgradeData(_approvalFields(implementation, keccak256(data), nonce_, deadline));", "return ApprovalMessage.upgradeData(_approvalFields(implementation, keccak256(data) & bytes32(0), nonce_, deadline));"],
  // ---- status() ----
  ["L37 status liveness ignores the probe answer", L, "precompileLive = verifyStatus == PqcPrecompiles.Status.OK && !probeAccepted;", "precompileLive = verifyStatus == PqcPrecompiles.Status.OK && (probeAccepted || !probeAccepted);"],
  ["L38 status pin always true", L, "keyMatchesPin = ks.pubkey.length != 0 && keccak256(ks.pubkey) == guardianKeyHash;", "keyMatchesPin = ks.pubkey.length != 0;"],
  ["L39 status owner short return", L, "if (!ok || ret.length != 32) return false;", "if (!ok) return false;"],
  ["L40 status owner dirty word", L, "if (word >> 160 != 0) return false;", ""],
  // ---- PqcPrecompiles ----
  ["P01 requireOk unavailable ignored", P, "if (status == Status.UNAVAILABLE) revert IUpgradeLock.PrecompileUnavailable(precompile);", ""],
  ["P02 requireOk malformed ignored", P, "if (status == Status.MALFORMED) revert IUpgradeLock.MalformedPrecompileResponse(precompile);", ""],
  ["P03 registered not required", P, "if (!ks.registered) revert IUpgradeLock.GuardianKeyNotRegistered();", ""],
  ["P04 algorithm not required", P, "if (ks.algorithmId != ALGORITHM_ML_DSA_87) revert", "if (ks.algorithmId == 255) revert"],
  ["P05 proof not required", P, "if (!ks.possessionProven) revert IUpgradeLock.GuardianKeyNotProven();", ""],
  ["P06 key length not required", P, "if (ks.pubkey.length != ML_DSA_87_PUBKEY_LENGTH) {\n            revert IUpgradeLock.GuardianKeyWrongLength(ks.pubkey.length);", "if (ks.pubkey.length == 1) {\n            revert IUpgradeLock.GuardianKeyWrongLength(ks.pubkey.length);"],
  ["P07 pubkey length precheck", P, "if (pubkey.length != ML_DSA_87_PUBKEY_LENGTH) revert IUpgradeLock.GuardianKeyWrongLength(pubkey.length);", ""],
  ["P08 invalid signature accepted", P, "if (!valid) revert IUpgradeLock.InvalidPqcSignature();", "if (!valid && pubkey.length == 0) revert IUpgradeLock.InvalidPqcSignature();"],
  ["P09 argument order swapped", P, "abi.encodeCall(IQorePQC.pqcVerify, (pubkey, signature, message))", "abi.encodeCall(IQorePQC.pqcVerify, (pubkey, message, signature))"],
  ["P10 verify decoder any word", P, "if (word > 1) return (Status.MALFORMED, false);\n        return (Status.OK, word == 1);", "return (Status.OK, word != 0);"],
  ["P11 key bool dirty accepted", P, "wRegistered > 1 || ", ""],
  ["P12 key algorithm overflow accepted", P, "wAlgorithm > type(uint8).max || ", ""],
  ["P13 key offset not canonical", P, "wOffset != KEY_STATUS_BYTES_OFFSET || ", ""],
  ["P14 key proven dirty accepted", P, " || wProven > 1) {", ") {"],
  ["P15 key length overflow guard", P, "if (keyLength > size - KEY_STATUS_HEAD_SIZE) return (Status.MALFORMED, ks);", ""],
  ["P16 dirty padding accepted", P, "if (lastWord << (tail * 8) != 0) return (Status.MALFORMED, ks);", ""],
  ["P17 minimum head size", P, "size < KEY_STATUS_HEAD_SIZE || ", ""],
  ["P18 registered decoded inverted", P, "registered: wRegistered == 1,", "registered: wRegistered != 2,"],
  ["P19 proven decoded constant", P, "possessionProven: wProven == 1", "possessionProven: true"],
  ["P20 empty return accepted", P, "if (!ok || size == 0) return (Status.UNAVAILABLE, new bytes(0));", "if (!ok) return (Status.UNAVAILABLE, new bytes(0));"],
  ["P21 call failure ignored", P, "if (!ok || size == 0) return (Status.UNAVAILABLE, new bytes(0));", "if (size == 0) return (Status.UNAVAILABLE, new bytes(0));"],
  ["P22 gas precheck disabled", P, "if (gasleft() < innerGas + innerGas / 63 + CALL_OVERHEAD_GAS) return (Status.UNAVAILABLE, out);", "if (gasleft() < innerGas * 0) return (Status.UNAVAILABLE, out);"],
  ["P23 wrong verify address", P, "address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;", "address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000902;"],
  // ---- ApprovalMessage ----
  ["A01 prefix chain", A, "QORESIGN_PREFIX = \"qorechain-msg-v1|qorechain-diana|\"", "QORESIGN_PREFIX = \"qorechain-msg-v1|qorechain-vladi|\""],
  ["A02 prefix missing", A, "return bytes.concat(QORESIGN_PREFIX, upgradeData(a));", "return upgradeData(a);"],
  ["A03 header action", A, "action: upgrade\\n", "action: cancel\\n"],
  ["A04 trailing newline", A, "data, _line(\"nonce: \", Strings.toString(a.nonce)), \"deadline: \", bytes(Strings.toString(a.deadline))", "data, _line(\"nonce: \", Strings.toString(a.nonce)), \"deadline: \", bytes(Strings.toString(a.deadline)), \"\\n\""],
  ["A05 field swap lock/proxy", A, "_line(\"lock: \", Strings.toHexString(a.lock)),\n            _line(\"proxy: \", Strings.toHexString(a.proxy))", "_line(\"lock: \", Strings.toHexString(a.proxy)),\n            _line(\"proxy: \", Strings.toHexString(a.lock))"],
  ["A06 checksum address", A, "_line(\"implementation: \", Strings.toHexString(a.implementation)),", "_line(\"implementation: \", Strings.toChecksumHexString(a.implementation)),"],
  ["A07 short hex width", A, "return Strings.toHexString(uint256(value), 32);", "return Strings.toHexString(uint256(value));"],
  ["A08 CR before LF", A, "return bytes.concat(label, bytes(value), \"\\n\");", "return bytes.concat(label, bytes(value), \"\\r\\n\");"],
  // ---- demo vaults ----
  ["D01 v1 initializers enabled", V1, "_disableInitializers();", ""],
  ["D02 v1 re-initialisable", V1, "function initialize(address owner_) external initializer {", "function initialize(address owner_) external {"],
  ["D03 v1 zero owner", V1, "if (owner_ == address(0)) revert ZeroOwner();", ""],
  ["D04 deposit not credited", V1, "balanceOf[msg.sender] += msg.value;\n        totalDeposits += msg.value;", "totalDeposits += msg.value;"],
  ["D05 withdraw balance check", V1, "if (amount > available) revert InsufficientBalance(amount, available);", ""],
  ["D06 withdraw effects after call", V1, "        balanceOf[msg.sender] = available - amount;\n        totalDeposits -= amount;\n        emit Withdrawn(msg.sender, amount);\n        (bool ok,) = msg.sender.call{value: amount}(\"\");\n        if (!ok) revert TransferFailed();\n", "        (bool ok,) = msg.sender.call{value: amount}(\"\");\n        if (!ok) revert TransferFailed();\n        balanceOf[msg.sender] = available - amount;\n        totalDeposits -= amount;\n        emit Withdrawn(msg.sender, amount);\n"],
  ["D07 withdraw failure ignored", V1, "(bool ok,) = msg.sender.call{value: amount}(\"\");\n        if (!ok) revert TransferFailed();", "(bool ok,) = msg.sender.call{value: amount}(\"\");\n        ok;"],
  ["D08 v2 init not admin-only", V2, "if (msg.sender != ERC1967Utils.getAdmin()) revert NotProxyAdmin();", ""],
  ["D09 v2 init version 3", V2, "reinitializer(2)", "reinitializer(3)"],
  ["D10 v2 init unguarded", V2, "external reinitializer(2) {", "external {"],
  ["D11 v2 deposit fail-closed", V2, "if (_getInitializedVersion() < 2) revert NotInitializedV2();", ""],
  ["D12 v2 cap ignored", V2, "if (newTotal > depositCap) revert DepositCapExceeded(depositCap, newTotal);", ""],
  ["D13 v2 cap off by one", V2, "if (newTotal > depositCap)", "if (newTotal >= depositCap)"],
  ["D14 v2 version string", V2, "return \"2\";", "return \"3\";"],
  ["D15 v2 cap not stored", V2, "depositCap = cap_;", ""],
  ["D16 malicious drain does nothing", MV, "(bool ok,) = to.call{value: address(this).balance}(\"\");", "(bool ok,) = to.call{value: 0}(\"\");"],
];

function mutate(src, from, to) {
  const count = src.split(from).length - 1;
  if (count !== 1) return { error: `matched ${count} times` };
  return { out: src.replace(from, () => to) };
}

if (process.argv[1].endsWith("contracts-curated.mjs")) {
  const start = Number(process.argv[2] ?? 0);
  const end = Number(process.argv[3] ?? MUTANTS.length);
  const files = [L, P, A, V1, V2, MV];
  const originals = Object.fromEntries(files.map((f) => [f, fs.readFileSync(f, "utf8")]));
  for (const [name, file, from, to] of MUTANTS.slice(start, end)) {
    const m = mutate(originals[file], from, to);
    if (m.error) {
      console.log(`${name} | INVALID: ${m.error}`);
      continue;
    }
    fs.writeFileSync(file, m.out);
    const r = cp.spawnSync("forge", ["test", "--fuzz-seed", "1", "--fail-fast"], { encoding: "utf8", maxBuffer: 1 << 28, timeout: 400_000 });
    fs.writeFileSync(file, originals[file]);
    const text = r.stdout + r.stderr;
    if (/Compiler run failed|Compiler error/.test(text)) console.log(`${name} | COMPILE-ERROR ${(text.match(/Error[^\n]*\n?[^\n]*/) ?? [""])[0].replace(/\s+/g, " ").slice(0, 120)}`);
    else if (r.status === 0) console.log(`${name} | SURVIVED`);
    else {
      const first = (text.match(/^\[FAIL[^\n]*?\]\s+((?:test|invariant)\w*)/m) ?? [])[1] ?? "?";
      console.log(`${name} | KILLED (${first})`);
    }
  }
}
