// MaliciousV2 exists only for the demonstration of refused upgrades, so it has its own pin file; the K2 pins and
// gate are unchanged.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { keccak256, type Hex } from "viem";
import type { PinnedArtifact, PinnedBuild, Pins } from "../k2/artifacts.js";
import { assertDemoBuild, DemoError, type DemoBuild } from "./plan.js";
import { msg } from "./safe.js";

export function demoPinPath(repo: string): string {
  return resolve(repo, "tools/pins/demo-pins.json");
}

export function readMalicious(repo: string): PinnedArtifact {
  const path = resolve(repo, "contracts/out/MaliciousV2.sol/MaliciousV2.json");
  let json: { bytecode?: { object?: string }; deployedBytecode?: { object?: string } };
  try {
    json = JSON.parse(readFileSync(path, "utf8")) as typeof json;
  } catch {
    throw new DemoError("not-sent", msg`no MaliciousV2 build: run forge build`);
  }
  const creation = json.bytecode?.object?.toLowerCase();
  const runtime = json.deployedBytecode?.object?.toLowerCase();
  if (!creation || !runtime)
    throw new DemoError("not-sent", msg`MaliciousV2 artifact has no bytecode`);
  return { creation: creation as Hex, runtime: runtime as Hex, immutableReferences: {} };
}

export function demoPinsOf(malicious: PinnedArtifact) {
  return {
    creationKeccak256: keccak256(malicious.creation),
    runtimeKeccak256: keccak256(malicious.runtime),
  };
}

export function loadDemoBuild(repo: string, build: PinnedBuild, pins: Pins): DemoBuild {
  let maliciousPins: DemoBuild["maliciousPins"];
  try {
    maliciousPins = JSON.parse(
      readFileSync(demoPinPath(repo), "utf8"),
    ) as DemoBuild["maliciousPins"];
  } catch {
    throw new DemoError("not-sent", msg`the demonstration pin file is missing or unreadable`);
  }
  const out = { build, pins, malicious: readMalicious(repo), maliciousPins };
  assertDemoBuild(out);
  return out;
}
