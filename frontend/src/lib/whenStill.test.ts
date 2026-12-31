// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { whenStill } from './whenStill';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('tells of what stands still for that long in a row, each time, until it’s stopped', () => {
  const still = vi.fn();
  let at = 0;
  const stop = whenStill(() => at, 3, still);
  vi.advanceTimersByTime(2_000);
  at++;
  vi.advanceTimersByTime(3_000);
  at++;
  vi.advanceTimersByTime(3_000);
  expect(still).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1_000);
  expect(still).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(3_000);
  expect(still).toHaveBeenCalledTimes(2);
  stop();
  vi.advanceTimersByTime(30_000);
  expect(still).toHaveBeenCalledTimes(2);
});
