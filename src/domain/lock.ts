/** How long you can be away (for example, to copy a job link) before the app locks again. */
export const LOCK_AFTER_MS = 30_000;

export type LockState = {
  enabled: boolean;
  unlocked: boolean;
  /** When the app went to the background, or null while it is in front. */
  leftAt: number | null;
};

export const startLock = (enabled: boolean): LockState => ({ enabled, unlocked: !enabled, leftAt: null });

export function leave(state: LockState, now: number): LockState {
  return state.leftAt === null ? { ...state, leftAt: now } : state;
}

export function comeBack(state: LockState, now: number): LockState {
  if (state.leftAt === null) return state;
  const away = now - state.leftAt;
  // A negative time means the phone's clock was moved back, so lock to be safe.
  const expired = state.enabled && (away >= LOCK_AFTER_MS || away < 0);
  return { ...state, leftAt: null, unlocked: state.unlocked && !expired };
}

/** Jobs are hidden while locked, and also while the app is in the background. */
export const isCovered = (state: LockState): boolean => state.enabled && (!state.unlocked || state.leftAt !== null);

export const needsUnlock = (state: LockState): boolean => state.enabled && !state.unlocked && state.leftAt === null;
