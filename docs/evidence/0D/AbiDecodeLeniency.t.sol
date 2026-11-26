// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.28;
contract DecT {
    function dec(bytes calldata r) external pure returns (bool a, uint8 b, bytes memory c, bool d) { (a,b,c,d) = abi.decode(r,(bool,uint8,bytes,bool)); }
    function ok(bytes memory r) internal view returns (bool) { try this.dec(r) returns (bool,uint8,bytes memory,bool) { return true; } catch { return false; } }
    function head(uint a,uint b,uint off,uint d) internal pure returns (bytes memory) { return abi.encodePacked(a,b,off,d); }
    function test_canonical_unreg() public view { require(ok(abi.encode(false,uint8(0),bytes(""),false)), "canon-unreg"); }
    function test_trailing_bytes_accepted() public view { require(ok(bytes.concat(abi.encode(false,uint8(0),bytes(""),false), new bytes(32))), "trailing"); }
    function test_noncanonical_offset_accepted() public view {
        // offset 0xa0, one junk word at 0x80, length word 0 at 0xa0
        require(ok(bytes.concat(head(1,1,0xa0,1), bytes32(uint(7)), bytes32(0))), "offset");
    }
    function test_dirty_padding_accepted() public view {
        // length 3, nonzero padding after 3 bytes
        bytes memory r = bytes.concat(head(1,1,0x80,1), bytes32(uint(3)), hex"aabbcc", hex"ff", new bytes(28));
        require(ok(r), "pad");
    }
    function test_bool2_rejected() public view { require(!ok(bytes.concat(head(2,1,0x80,1), bytes32(0))), "bool2"); }
    function test_alg256_rejected() public view { require(!ok(bytes.concat(head(1,256,0x80,1), bytes32(0))), "alg256"); }
    function test_truncated_rejected() public view { bytes memory r = abi.encode(true,uint8(1),new bytes(64),true); bytes memory t = new bytes(r.length-32); for (uint i; i<t.length; i++) t[i]=r[i]; require(!ok(t), "trunc"); }
}
