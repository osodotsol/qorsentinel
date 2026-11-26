// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {VmSafe} from "forge-std/Vm.sol";
import {ERC1967Utils} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Utils.sol";

/// @notice Test-side verification of the implementation compatibility condition (INVARIANTS.md CI-1…CI-7, INV-13).
///         Static (bytecode) and dynamic (state-diff) checks; the production preflight (FR-26) is a later, separate
///         tool. A check that never fires proves nothing, so BackdoorV2-style fixtures must trip it (TC-X01).
abstract contract ImplementationChecks is Test {
    bytes4 internal constant SEL_UPGRADE_TO_AND_CALL = 0x4f1ef286; // UUPS / transparent upgradeToAndCall(address,bytes)
    bytes4 internal constant SEL_PROXIABLE_UUID = 0x52d1902d; // UUPS proxiableUUID()
    bytes4 internal constant SEL_UPGRADE_TO = 0x3659cfe6; // legacy upgradeTo(address)

    struct StaticReport {
        bool delegatecall; // 0xf4
        bool callcode; // 0xf2
        bool selfdestruct; // 0xff
        bool create; // 0xf0 / 0xf5
        bool uupsSelector; // PUSH4 of one of the three selectors above
    }

    /// CI-1 / CI-3 / CI-4 static scan of runtime code (PUSH data is skipped; immutables are absent in the demos).
    function scanRuntime(bytes memory code) internal pure returns (StaticReport memory r) {
        for (uint256 i; i < code.length; ++i) {
            uint8 op = uint8(code[i]);
            if (op == 0xf4) r.delegatecall = true;
            else if (op == 0xf2) r.callcode = true;
            else if (op == 0xff) r.selfdestruct = true;
            else if (op == 0xf0 || op == 0xf5) r.create = true;
            if (op == 0x63 && i + 4 < code.length) {
                bytes4 sel = bytes4(abi.encodePacked(code[i + 1], code[i + 2], code[i + 3], code[i + 4]));
                if (sel == SEL_UPGRADE_TO_AND_CALL || sel == SEL_PROXIABLE_UUID || sel == SEL_UPGRADE_TO) {
                    r.uupsSelector = true;
                }
            }
            if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
        }
    }

    function assertCompatibleStatically(address impl, string memory name) internal view {
        StaticReport memory r = scanRuntime(impl.code);
        assertFalse(r.delegatecall, string.concat(name, ": DELEGATECALL (CI-3)"));
        assertFalse(r.callcode, string.concat(name, ": CALLCODE (CI-3)"));
        assertFalse(r.selfdestruct, string.concat(name, ": SELFDESTRUCT (CI-4)"));
        assertFalse(r.create, string.concat(name, ": CREATE/CREATE2"));
        assertFalse(r.uupsSelector, string.concat(name, ": UUPS/upgradeTo surface (CI-1)"));
    }

    /// CI-2 dynamic check: starts a state-diff recording. Call `stopAndCountProtectedSlotWrites` afterwards.
    function startRecording() internal {
        vm.startStateDiffRecording();
    }

    /// Returns (writes to the proxy's ERC-1967 implementation/admin/beacon slots, total non-reverted writes to the proxy).
    function stopAndCountProtectedSlotWrites(address proxy_)
        internal
        returns (uint256 protectedWrites, uint256 allWrites)
    {
        VmSafe.AccountAccess[] memory accesses = vm.stopAndReturnStateDiff();
        bytes32 beaconSlot = bytes32(uint256(keccak256("eip1967.proxy.beacon")) - 1);
        for (uint256 i; i < accesses.length; ++i) {
            VmSafe.StorageAccess[] memory sa = accesses[i].storageAccesses;
            for (uint256 j; j < sa.length; ++j) {
                if (sa[j].account != proxy_ || !sa[j].isWrite || sa[j].reverted) continue;
                // A write that leaves the value unchanged is not a state change.
                if (sa[j].previousValue == sa[j].newValue) continue;
                ++allWrites;
                if (
                    sa[j].slot == ERC1967Utils.IMPLEMENTATION_SLOT || sa[j].slot == ERC1967Utils.ADMIN_SLOT
                        || sa[j].slot == beaconSlot
                ) ++protectedWrites;
            }
        }
    }
}
