/** How often it's looked at. */
const TICK_MS = 1_000;

/**
 * Calls `onStill` each time `mark` has given the same answer `seconds` times in a row, once a second:
 * something that should be moving isn't. Seconds the page saw, not the clock's: a phone stops a locked
 * page and lets it go on later, and what stood still with it is fine. Gives back how to stop looking.
 */
export function whenStill(mark: () => unknown, seconds: number, onStill: () => void): () => void {
  let last = mark();
  let still = 0;
  const timer = window.setInterval(() => {
    const now = mark();
    if (now === last) still++;
    else still = 0;
    last = now;
    if (still < seconds) return;
    still = 0;
    onStill();
  }, TICK_MS);
  return () => window.clearInterval(timer);
}
