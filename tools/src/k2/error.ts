/** A failed K2 gate. Every K2 failure means: do not transfer ownership. */
export class K2Error extends Error {
  override name = "K2Error";
  constructor(
    /** The failed gate, e.g. "K2-1" ("K2-F" freshness, "K2-X" evidence sources and inputs). */
    readonly gate: string,
    message: string,
  ) {
    super(`${gate}: ${message}. Do NOT transfer ownership`);
  }
}
