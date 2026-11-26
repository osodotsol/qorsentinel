// SCAFFOLD ONLY (milestone G): checks that the pinned dependencies resolve and expose the APIs the design
// relies on (SOURCES E-06). This is not product code and not a milestone I test.
import assert from "node:assert/strict";
import { test } from "node:test";
import * as sdk from "@qorechain/sdk";
import * as qoresign from "@qorechain/qoresign";
import { keccak256, toHex } from "viem";

test("scaffold: @qorechain/sdk exports the PQ and window helpers the design needs", () => {
  const names = [
    "pqcSign",
    "pqcVerify",
    "generatePqcKeypair",
    "buildRegisterPqcKeyMsg",
    "signProofOfPossession",
    "fetchPqcStatus",
    "openEvmWindowMsg",
    "closeEvmWindowMsg",
    "fetchEvmWindow",
    "classifyEvmWindowRejection",
  ];
  const exported = sdk as unknown as Record<string, unknown>;
  for (const name of names) {
    assert.equal(typeof exported[name], "function", `missing SDK export ${name}`);
  }
});

test("scaffold: @qorechain/qoresign resolves (cross-check only, ADR-05)", () => {
  assert.equal(
    typeof (qoresign as unknown as Record<string, unknown>)["messagePqSignBytes"],
    "function",
  );
});

test("scaffold: viem keccak256 of the empty byte string is the known constant", () => {
  assert.equal(
    keccak256(toHex(new Uint8Array())),
    "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470",
  );
});
