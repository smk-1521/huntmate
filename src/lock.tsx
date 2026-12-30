import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Modal, Text, View } from 'react-native';
import { Logo } from './components/Bars';
import { Button, s } from './components/ui';
import { authenticate, loadLockEnabled, saveLockEnabled, type AuthResult } from './data/lockStorage';
import { comeBack, isCovered, leave, needsUnlock, startLock, type LockState } from './domain/lock';
import { color, space } from './theme';

type Lock = { enabled: boolean; setEnabled: (on: boolean) => Promise<AuthResult> };
const Ctx = createContext<Lock | null>(null);

export function LockProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LockState | null>(null);
  // The app is not drawn at all until the first unlock. After that it stays mounted, so a half-filled form survives a lock.
  const [opened, setOpened] = useState(false);
  const [failed, setFailed] = useState(false);
  const asking = useRef(false);

  useEffect(() => {
    loadLockEnabled().then((on) => {
      setState(startLock(on));
      if (!on) setOpened(true);
    });
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      // The phone's own PIN screen also puts the app in the background.
      if (next === 'background' && !asking.current) setState((p) => p && leave(p, Date.now()));
      if (next === 'active') setState((p) => p && comeBack(p, Date.now()));
    });
    return () => sub.remove();
  }, []);

  const ask = useCallback(async (message: string): Promise<AuthResult> => {
    if (asking.current) return 'failed';
    asking.current = true;
    try {
      return await authenticate(message);
    } catch {
      return 'failed';
    } finally {
      asking.current = false;
      if (AppState.currentState === 'background') setState((p) => p && leave(p, Date.now()));
    }
  }, []);

  const unlock = useCallback(async () => {
    setFailed(false);
    const result = await ask('Unlock HuntMate');
    // Without a screen lock on the phone there is nothing to check against. Android needs the old PIN to remove one.
    if (result === 'failed') setFailed(true);
    else {
      setState((p) => p && { ...p, unlocked: true });
      setOpened(true);
    }
  }, [ask]);

  const locked = !!state && needsUnlock(state);
  useEffect(() => {
    if (locked) void unlock();
  }, [locked, unlock]);

  const setEnabled = async (on: boolean): Promise<AuthResult> => {
    const result = await ask(on ? 'Turn on the app lock' : 'Turn off the app lock');
    if (result === 'failed' || (on && result === 'no-screen-lock')) return result;
    await saveLockEnabled(on);
    setState((p) => p && { ...p, enabled: on, unlocked: true });
    return 'ok';
  };

  if (!state) return <View style={s.screen} />;
  const covered = isCovered(state);
  const screen = <LockScreen locked={!state.unlocked} failed={failed} onUnlock={unlock} />;
  return (
    <Ctx.Provider value={{ enabled: state.enabled, setEnabled }}>
      {opened ? children : screen}
      {/* Back does nothing here, so it cannot close the lock. */}
      <Modal visible={opened && covered} animationType="none" onRequestClose={() => undefined}>
        {screen}
      </Modal>
    </Ctx.Provider>
  );
}

function LockScreen({ locked, failed, onUnlock }: { locked: boolean; failed: boolean; onUnlock: () => void }) {
  return (
    <View style={[s.screen, { alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.l, backgroundColor: color.ink }]}>
      <Logo size={56} light />
      <Text style={[s.h1, { color: color.onDark }]} accessibilityRole="header">
        HuntMate
      </Text>
      {locked ? (
        <>
          <Text style={[s.body, { textAlign: 'center', color: color.onDarkMuted }]}>{failed ? 'Not unlocked. Try again to see your jobs.' : 'Use your fingerprint or phone PIN to see your jobs.'}</Text>
          <Button label="Unlock" testID="unlock" onPress={onUnlock} />
        </>
      ) : null}
    </View>
  );
}

export function useLock(): Lock {
  const lock = useContext(Ctx);
  if (!lock) throw new Error('useLock must be used inside LockProvider');
  return lock;
}
