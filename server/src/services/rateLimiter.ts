import { ApiUnavailableError } from "../utils/httpError.js";

/**
 * Keeps OUR calls to a provider under its limit: at most `max` calls in any `windowMs` period ("sliding window").
 * If a slot frees up soon, the caller simply waits for it. If the wait would be too long, it gives up at once,
 * so the cache can answer with saved data instead of leaving the visitor waiting.
 * The count lives in memory: it is per server process.
 */
export class RateLimiter {
  private sent: number[] = []; // send times inside the current window, oldest first
  private blockedUntil = 0; // set when the provider itself says we have no requests left

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly maxWaitMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Resolves when one call may be sent (and counts it). Throws ApiUnavailableError if that would take too long. */
  async acquire(): Promise<void> {
    const deadline = this.now() + this.maxWaitMs;
    for (;;) {
      const t = this.now();
      this.sent = this.sent.filter((at) => t - at < this.windowMs);
      const slotAt = this.sent.length >= this.max ? (this.sent[0] as number) + this.windowMs : t;
      const readyAt = Math.max(slotAt, this.blockedUntil);
      if (readyAt <= t) {
        // Checking and counting happen in the same tick, so two callers can never take the same slot.
        this.sent.push(t);
        return;
      }
      if (readyAt > deadline) throw new ApiUnavailableError("our own request limit for the data provider is reached");
      await this.sleep(readyAt - t);
    }
  }

  /** The provider says how many requests are left and in how many seconds its counter resets. */
  report(remaining: number, resetSeconds: number): void {
    if (remaining <= 0 && resetSeconds > 0) this.blockedUntil = this.now() + resetSeconds * 1000;
  }

  /** How many calls could be sent right now. */
  available(): number {
    const t = this.now();
    if (t < this.blockedUntil) return 0;
    return this.max - this.sent.filter((at) => t - at < this.windowMs).length;
  }
}
