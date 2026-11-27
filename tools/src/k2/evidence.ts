// Evidence collection (DEPLOYMENT §8, INV-16/18). Only values the gate verified, and only public ones, are written;
// an existing file is never overwritten. A failed run is recorded too.
import { writeFileSync } from "node:fs";
import { keccak256, type Hex } from "viem";
import { ArmingError } from "../arming.js";
import { K2Error } from "./error.js";
import type { K2Evidence } from "./gate.js";

export interface RunContext {
  /** "T1" local node with mocked precompiles; "T3" live diana. */
  tier: "T1" | "T3";
  commit: string;
  /** Endpoint origins only (no path, query or credentials). */
  sources: [string, string];
  utc: string;
}

export function originOf(url: string): string {
  return new URL(url).origin;
}

/**
 * A run whose sources are all local is never recorded as live evidence (INV-18). A run with any remote source is
 * live: the local source then had to agree with the remote chain on every read.
 */
export function tierOf(...urls: string[]): "T1" | "T3" {
  const local = (u: string): boolean =>
    ["127.0.0.1", "localhost", "[::1]"].includes(new URL(u).hostname);
  return urls.every(local) ? "T1" : "T3";
}

function document(context: RunContext, body: object): { text: string; digest: Hex } {
  const text = `${JSON.stringify(
    { ...context, ...body },
    (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v),
    2,
  )}\n`;
  return { text, digest: keccak256(new TextEncoder().encode(text)) };
}

export function writePassed(path: string, context: RunContext, evidence: K2Evidence): Hex {
  const { text, digest } = document(context, evidence);
  writeFileSync(path, text, { flag: "wx" });
  return digest;
}

export function writeFailed(path: string, context: RunContext, error: unknown): Hex {
  const gate =
    error instanceof K2Error
      ? error.gate
      : error instanceof ArmingError
        ? error.check
        : "unclassified";
  const message = (error instanceof Error ? error.message : "unknown failure").slice(0, 500);
  const { text, digest } = document(context, {
    schema: "qorsentinel.k2-evidence/v1",
    result: "failed",
    gate,
    message,
    transferAuthorised: false,
  });
  writeFileSync(path, text, { flag: "wx" });
  return digest;
}
