// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;

// SG2-M02: real compiled layouts for the storage-layout checker's self-test
// (contracts/script/test-storage-layout-check.mjs). Each "Old" contract is paired with compatible and incompatible
// successors. Never deployed; they exist only so `forge inspect` produces genuine solc layouts with nested types.

// ---- mapping to a struct (the reviewer's case)
contract LayoutMapStructOld {
    struct Settings {
        uint128 authority;
        uint128 budget;
    }

    mapping(address => Settings) public settings;
}

/// @dev Incompatible: the two members swap offsets inside every mapping value.
contract LayoutMapStructSwapped {
    struct Settings {
        uint128 budget;
        uint128 authority;
    }

    mapping(address => Settings) public settings;
}

/// @dev Compatible: same structure under another struct name, plus an appended variable.
contract LayoutMapStructRenamedAppended {
    struct Config {
        uint128 authority;
        uint128 budget;
    }

    mapping(address => Config) public settings;
    uint256 public appended;
}

// ---- nested mapping value type
contract LayoutNestedOld {
    mapping(address => mapping(uint256 => uint128)) public limits;
}

/// @dev Incompatible: the innermost value is reinterpreted as signed.
contract LayoutNestedSigned {
    mapping(address => mapping(uint256 => int128)) public limits;
}

/// @dev Incompatible: the inner key type changes.
contract LayoutNestedKey {
    mapping(address => mapping(bytes32 => uint128)) public limits;
}

// ---- dynamic array of structs
contract LayoutArrayOld {
    struct Entry {
        address who;
        uint64 at;
    }

    Entry[] public entries;
}

/// @dev Incompatible: members reordered within each element.
contract LayoutArrayReordered {
    struct Entry {
        uint64 at;
        address who;
    }

    Entry[] public entries;
}

/// @dev Incompatible: a member appended to the element changes the element stride.
contract LayoutArrayGrown {
    struct Entry {
        address who;
        uint64 at;
        uint256 extra;
    }

    Entry[] public entries;
}

/// @dev Incompatible: a fixed-size array changes length (and so every later slot).
contract LayoutFixedOld {
    uint256[3] public fixedValues;
}

contract LayoutFixedLonger {
    uint256[4] public fixedValues;
}

// ---- ERC-7201 namespaced struct
contract LayoutNamespaceOld {
    /// @custom:storage-location erc7201:qorsentinel.probe.main
    struct MainStorage {
        uint128 authority;
        uint128 budget;
        mapping(address => uint256) credit;
    }
}

/// @dev Incompatible: two members swap.
contract LayoutNamespaceSwapped {
    /// @custom:storage-location erc7201:qorsentinel.probe.main
    struct MainStorage {
        uint128 budget;
        uint128 authority;
        mapping(address => uint256) credit;
    }
}

/// @dev Incompatible: a nested mapping value type changes.
contract LayoutNamespaceNested {
    /// @custom:storage-location erc7201:qorsentinel.probe.main
    struct MainStorage {
        uint128 authority;
        uint128 budget;
        mapping(address => int256) credit;
    }
}

/// @dev Incompatible: a member inserted before existing ones.
contract LayoutNamespaceInserted {
    /// @custom:storage-location erc7201:qorsentinel.probe.main
    struct MainStorage {
        uint256 inserted;
        uint128 authority;
        uint128 budget;
        mapping(address => uint256) credit;
    }
}

/// @dev Compatible: a member appended at the end of the namespace.
contract LayoutNamespaceAppended {
    /// @custom:storage-location erc7201:qorsentinel.probe.main
    struct MainStorage {
        uint128 authority;
        uint128 budget;
        mapping(address => uint256) credit;
        uint256 appended;
    }
}

// ---- SG2R R-M02: enum and user-defined value types. solc's storage layout gives only their name and size, not the
// member list or the underlying type, so these pairs look identical to a layout-only check.
contract LayoutEnumOld {
    enum Mode {
        Open,
        Closed
    }

    Mode public mode;
}

contract LayoutEnumReordered {
    enum Mode {
        Closed,
        Open
    }

    Mode public mode;
}

contract LayoutUdvtOld {
    type Amount is uint128;

    Amount public amount;
}

contract LayoutUdvtSigned {
    type Amount is int128;

    Amount public amount;
}

contract LayoutEnumNested {
    enum Mode {
        Open,
        Closed
    }

    mapping(address => Mode) public modes;
}
