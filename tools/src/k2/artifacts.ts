// Pinned build artifacts. The pin file is committed with the reviewed source; the gate refuses a local build whose
// bytecode differs from it, so "matches the local build" means "matches the reviewed build" (K2-1, ARCHITECTURE §5.3).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { keccak256, type Hex } from "viem";
import type { Artifact } from "../arming.js";
import { K2Error } from "./error.js";

export const PINNED_CONTRACTS = {
  lock: ["UpgradeLock.sol", "UpgradeLock"],
  proxy: ["TransparentUpgradeableProxy.sol", "TransparentUpgradeableProxy"],
  proxyAdmin: ["ProxyAdmin.sol", "ProxyAdmin"],
  v1: ["DemoVaultV1.sol", "DemoVaultV1"],
  v2: ["DemoVaultV2.sol", "DemoVaultV2"],
} as const;
export type ContractRole = keyof typeof PINNED_CONTRACTS;
const ROLES = Object.keys(PINNED_CONTRACTS) as ContractRole[];

export const PIN_SCHEMA = "qorsentinel.build-pins/v1";

export interface PinnedArtifact extends Artifact {
  /** Creation bytecode, without constructor arguments. */
  creation: Hex;
}
export type PinnedBuild = Record<ContractRole, PinnedArtifact>;

export interface Pins {
  schema: typeof PIN_SCHEMA;
  contracts: Record<
    ContractRole,
    { creationKeccak256: Hex; runtimeKeccak256: Hex; immutableReferencesKeccak256: Hex }
  >;
  /** The public FX-2 probe triples used for ARM-9d (hash of the committed file's text). */
  probeFixtureKeccak256: Hex;
}

export function fixturePath(repo: string): string {
  return resolve(repo, "contracts/test/vectors/sigs/upgrade-v1.json");
}
export function pinPath(repo: string): string {
  return resolve(repo, "tools/pins/build-pins.json");
}

/** The probe file's hash, independent of line-ending conversion. */
export function fixtureKeccak(text: string): Hex {
  return keccak256(new TextEncoder().encode(text.replace(/\r\n/g, "\n")));
}

function readArtifact(repo: string, role: ContractRole): PinnedArtifact {
  const [file, name] = PINNED_CONTRACTS[role];
  const path = resolve(repo, `contracts/out/${file}/${name}.json`);
  let json: {
    bytecode?: { object?: string; linkReferences?: object };
    deployedBytecode?: { object?: string; immutableReferences?: Artifact["immutableReferences"] };
  };
  try {
    json = JSON.parse(readFileSync(path, "utf8")) as typeof json;
  } catch {
    throw new K2Error("K2-1", `no build artifact for ${name}: run forge build`);
  }
  const creation = json.bytecode?.object;
  const runtime = json.deployedBytecode?.object;
  const hex = /^0x([0-9a-fA-F]{2})+$/;
  if (!creation || !runtime || !hex.test(creation) || !hex.test(runtime)) {
    throw new K2Error("K2-1", `${name}: artifact has no complete bytecode`);
  }
  if (Object.keys(json.bytecode?.linkReferences ?? {}).length !== 0) {
    throw new K2Error("K2-1", `${name}: unlinked library references`);
  }
  return {
    creation: creation.toLowerCase() as Hex,
    runtime: runtime.toLowerCase() as Hex,
    immutableReferences: json.deployedBytecode?.immutableReferences ?? {},
  };
}

export function loadBuild(repo: string): PinnedBuild {
  return Object.fromEntries(ROLES.map((r) => [r, readArtifact(repo, r)])) as PinnedBuild;
}

/** The runtime comparison masks these positions, so they are pinned too (sorted, canonical JSON). */
function immutablesKeccak(a: PinnedArtifact): Hex {
  const refs = Object.entries(a.immutableReferences ?? {})
    .map(
      ([id, list]) =>
        [id, [...list].map((x) => [x.start, x.length]).sort((p, q) => p[0]! - q[0]!)] as const,
    )
    .sort(([p], [q]) => (p < q ? -1 : p > q ? 1 : 0));
  return keccak256(new TextEncoder().encode(JSON.stringify(refs)));
}

export function pinsOf(build: PinnedBuild, probeText: string): Pins {
  return {
    schema: PIN_SCHEMA,
    contracts: Object.fromEntries(
      ROLES.map((r) => [
        r,
        {
          creationKeccak256: keccak256(build[r].creation),
          runtimeKeccak256: keccak256(build[r].runtime),
          immutableReferencesKeccak256: immutablesKeccak(build[r]),
        },
      ]),
    ) as Pins["contracts"],
    probeFixtureKeccak256: fixtureKeccak(probeText),
  };
}

/** Throws unless every contract matches the pins exactly (creation, runtime and immutable positions). */
export function assertContractsPinned(build: PinnedBuild, pins: Pins): void {
  if (pins?.schema !== PIN_SCHEMA) throw new K2Error("K2-1", "unknown or missing build pins");
  const actual = pinsOf(build, "");
  for (const role of ROLES) {
    for (const k of [
      "creationKeccak256",
      "runtimeKeccak256",
      "immutableReferencesKeccak256",
    ] as const) {
      if (pins.contracts?.[role]?.[k] !== actual.contracts[role][k]) {
        throw new K2Error("K2-1", `the local build of ${role} differs from the pin (${k})`);
      }
    }
  }
}

/** Throws unless every contract and the probe file match the pins exactly. */
export function assertPinned(build: PinnedBuild, probeText: string, pins: Pins): void {
  assertContractsPinned(build, pins);
  if (pins.probeFixtureKeccak256 !== fixtureKeccak(probeText)) {
    throw new K2Error("K2-9", "the probe fixture file differs from the pin");
  }
}

export function loadPins(repo: string): Pins {
  try {
    return JSON.parse(readFileSync(pinPath(repo), "utf8")) as Pins;
  } catch {
    throw new K2Error("K2-1", "the build pin file is missing or unreadable");
  }
}
