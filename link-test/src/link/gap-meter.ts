/** Counts arrivals and remembers the longest wait between two of them. */
export class GapMeter {
  count = 0;
  #lastAt: number | null;
  #largest = 0;

  constructor(startedAt: number | null = null) {
    this.#lastAt = startedAt;
  }

  get lastAt(): number | null {
    return this.#lastAt;
  }

  arrived(at: number): void {
    this.#largest = this.largestGap(at);
    this.#lastAt = at;
    this.count += 1;
  }

  /** Includes the wait still running at `now`. */
  largestGap(now: number): number {
    return this.#lastAt === null ? this.#largest : Math.max(this.#largest, now - this.#lastAt);
  }
}
