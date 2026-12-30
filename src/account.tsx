import type { User } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import type { Usage } from './agent/providers/shared';
import { askAiStatus, deleteAccount, googleSignInReady, pull, push, returnError, signInWithGoogle, supabase } from './data/cloud';
import { planSync, sameData } from './domain/sync';
import { useStore } from './store';

type Account = {
  user: { id: string; email: string; name: string } | null;
  /** null while asking the server. */
  googleReady: boolean | null;
  /** The AI that comes with an account. null while asking. */
  aiReady: boolean | null;
  aiUsage: Usage | null;
  setAiUsage: (u: Usage) => void;
  busy: boolean;
  /** Login problems. Sync problems are in `syncError`. */
  error: string;
  syncing: boolean;
  syncError: string;
  /** True once this login has compared the device with the account, or tried and failed. */
  checked: boolean;
  lastSync: Date | null;
  signIn: () => Promise<void>;
  syncNow: () => Promise<boolean>;
  /** False means the newest changes could not be saved, so nothing was signed out. */
  signOut: (force?: boolean) => Promise<boolean>;
  removeAccount: () => Promise<void>;
};
const Ctx = createContext<Account | null>(null);

const message = (e: unknown): string => {
  const m = e && typeof e === 'object' && 'message' in e ? String(e.message) : String(e);
  return /fetch|network/i.test(m) ? 'No connection to your account. Your jobs are safe on this device.' : m;
};
const limit = <T,>(work: Promise<T>, ms: number) => Promise.race([work, new Promise<never>((_, no) => setTimeout(() => no(new Error('Network timeout')), ms))]);

export function AccountProvider({ children }: { children: ReactNode }) {
  const { ready, applications, profile, sync, clearAll, setApiKey } = useStore();
  const [user, setUser] = useState<User | null>(null);
  const [googleReady, setGoogleReady] = useState<boolean | null>(null);
  const [aiReady, setAiReady] = useState<boolean | null>(null);
  const [aiUsage, setAiUsage] = useState<Usage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(returnError);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [checked, setChecked] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const userId = user?.id ?? null;
  // Work that finishes after a sign-out must not touch the list, so it checks this first.
  const active = useRef<string | null>(null);
  const running = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    // Only state is set here. Calling Supabase inside this callback can lock up its session handling.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user ?? null;
      if (active.current !== (next?.id ?? null)) setChecked(false);
      active.current = next?.id ?? null;
      setUser((prev) => (prev?.id === next?.id ? prev : next));
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const askServer = useCallback(() => {
    googleSignInReady().then(setGoogleReady, () => setGoogleReady((p) => p ?? false));
  }, []);
  useEffect(askServer, [askServer]);

  const checkAi = useCallback(() => {
    const id = active.current;
    askAiStatus(!!id).then(
      ({ ready: on, usage }) => {
        setAiReady(on);
        if (active.current === id) setAiUsage(usage);
      },
      () => setAiReady((p) => p ?? false),
    );
  }, []);
  useEffect(checkAi, [checkAi, userId]);

  const syncNow = useCallback((): Promise<boolean> => {
    if (running.current) return running.current;
    const id = active.current;
    if (!id || !sync.usable()) return Promise.resolve(false);
    const work = async () => {
      setSyncing(true);
      try {
        const remote = await limit(pull(id), 25_000);
        if (active.current !== id) return false;
        // From here to write() nothing waits, so an edit cannot slip in between and be lost.
        const { data, link } = sync.read();
        const mine = !link || link.userId === id;
        const base = link && mine ? link.base : null;
        // The list belongs to someone else who used this device. It is in their account, not this one.
        const plan = planSync(mine ? data : { version: 1, profile: { name: '', skills: [] }, applications: [] }, base, remote);
        sync.write(plan.merged, base ? { userId: id, base } : null);
        await limit(push(id, plan), 25_000);
        if (active.current !== id) return false;
        sync.write(sync.read().data, { userId: id, base: plan.merged });
        setSyncError('');
        setLastSync(new Date());
        return true;
      } catch (e) {
        if (active.current === id) setSyncError(message(e));
        return false;
      } finally {
        running.current = null;
        setSyncing(false);
        if (active.current === id) setChecked(true);
      }
    };
    running.current = work();
    return running.current;
  }, [sync]);

  useEffect(() => {
    if (ready && userId) void syncNow();
  }, [ready, userId, syncNow]);

  // Save edits to the account shortly after typing stops.
  useEffect(() => {
    if (!ready || !userId || !checked) return;
    const { data, link } = sync.read();
    if (link?.userId === userId && sameData(data, link.base)) return;
    const timer = setTimeout(() => void syncNow(), 1500);
    return () => clearTimeout(timer);
  }, [applications, profile, ready, userId, checked, lastSync, sync, syncNow]);

  // Pick up changes from another device when the app comes back to the front.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      checkAi();
      if (active.current) void syncNow();
      else askServer();
    });
    return () => sub.remove();
  }, [syncNow, askServer, checkAi]);

  const leave = useCallback(async () => {
    active.current = null;
    await supabase.auth.signOut({ scope: 'local' });
    setUser(null);
    setLastSync(null);
    setSyncError('');
    await setApiKey('').catch(() => undefined);
    clearAll();
  }, [clearAll, setApiKey]);

  const value = useMemo<Account>(
    () => ({
      user: user && { id: user.id, email: user.email ?? '', name: String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? '') },
      googleReady, aiReady, aiUsage, setAiUsage, busy, error, syncing, syncError, checked, lastSync, syncNow,
      signIn: async () => {
        setBusy(true);
        setError('');
        try {
          await signInWithGoogle();
        } catch (e) {
          setError(message(e));
        } finally {
          setBusy(false);
        }
      },
      signOut: async (force) => {
        if (!force) {
          // A sync already running may have started before the last edit, so run a fresh one after it.
          await running.current;
          if (!(await syncNow())) return false;
        }
        await leave();
        return true;
      },
      removeAccount: async () => {
        await running.current;
        await deleteAccount();
        await leave();
      },
    }),
    [user, googleReady, aiReady, aiUsage, busy, error, syncing, syncError, checked, lastSync, syncNow, leave],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAccount(): Account {
  const a = useContext(Ctx);
  if (!a) throw new Error('useAccount must be used inside AccountProvider');
  return a;
}
