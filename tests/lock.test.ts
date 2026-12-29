import { describe, expect, it } from 'vitest';
import { comeBack, isCovered, leave, LOCK_AFTER_MS, needsUnlock, startLock } from '../src/domain/lock';

const unlocked = { ...startLock(true), unlocked: true };

describe('app lock', () => {
  it('starts locked when the lock is on, and open when it is off', () => {
    expect(needsUnlock(startLock(true))).toBe(true);
    expect(isCovered(startLock(true))).toBe(true);
    expect(needsUnlock(startLock(false))).toBe(false);
    expect(isCovered(startLock(false))).toBe(false);
  });

  it('stays open after a short trip to another app, and locks after a long one', () => {
    const away = leave(unlocked, 1000);
    expect(needsUnlock(comeBack(away, 1000 + LOCK_AFTER_MS - 1))).toBe(false);
    expect(needsUnlock(comeBack(away, 1000 + LOCK_AFTER_MS))).toBe(true);
  });

  it('hides the jobs while the app is in the background, without asking yet', () => {
    const away = leave(unlocked, 1000);
    expect(isCovered(away)).toBe(true);
    expect(needsUnlock(away)).toBe(false);
  });

  it('counts from the first moment away', () => {
    const away = leave(leave(unlocked, 1000), 25_000);
    expect(needsUnlock(comeBack(away, 1000 + LOCK_AFTER_MS))).toBe(true);
  });

  it('locks when the clock was moved back while away', () => {
    expect(needsUnlock(comeBack(leave(unlocked, 50_000), 10_000))).toBe(true);
  });

  it('cannot be opened by leaving and coming back quickly', () => {
    expect(needsUnlock(comeBack(leave(startLock(true), 1000), 1001))).toBe(true);
  });

  it('never locks when it is off', () => {
    const back = comeBack(leave(startLock(false), 0), LOCK_AFTER_MS * 100);
    expect(isCovered(back)).toBe(false);
  });
});
