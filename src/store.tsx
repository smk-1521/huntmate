import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { mergeApplications, type AppData } from './data/backup';
import { SAMPLE_DATA } from './data/sample';
import { loadApiKey, loadData, loadWelcomed, saveApiKey, saveData, saveWelcomed, type SyncLink } from './data/storage';
import type { AgentWorld } from './agent/types';
import { todayLocal } from './domain/dates';
import type { Application, Profile } from './domain/types';

const EMPTY: AppData = { version: 1, profile: { name: '', skills: [] }, applications: [] };

type Store = {
  ready: boolean;
  /** Set when saved data could not be read or written. While reading fails we never overwrite it. */
  storageError: string | null;
  today: string;
  applications: Application[];
  profile: Profile;
  apiKey: string;
  /** False only for someone new, so an update never shows the welcome page to people who already have jobs. */
  welcomed: boolean;
  finishWelcome: () => void;
  setApplications: (next: Application[] | ((prev: Application[]) => Application[])) => void;
  setProfile: (p: Profile) => void;
  setApiKey: (key: string) => Promise<void>;
  importData: (data: AppData) => { added: number; skipped: number };
  loadSample: () => void;
  clearAll: () => void;
  exportJson: () => string;
  world: AgentWorld;
  /** Used only by the account sync. */
  sync: { usable: () => boolean; read: () => { data: AppData; link: SyncLink | null }; write: (data: AppData, link: SyncLink | null) => void };
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(EMPTY);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [apiKey, setKey] = useState('');
  const [welcomed, setWelcomed] = useState(true);
  const [today, setToday] = useState(todayLocal());
  // The agent reads and writes between renders, so it needs the latest data, not a captured copy.
  const latest = useRef<AppData>(EMPTY);
  const link = useRef<SyncLink | null>(null);
  const canSave = useRef(false);

  const commit = useCallback((next: AppData) => {
    latest.current = next;
    setData(next);
    if (canSave.current) saveData(next, link.current).then(() => setStorageError(null), (e) => setStorageError(`Could not save: ${String(e)}`));
  }, []);

  useEffect(() => {
    (async () => {
      const result = await loadData();
      if (result.ok) {
        canSave.current = true;
        link.current = result.link;
        if (result.data) {
          latest.current = result.data;
          setData(result.data);
        }
      } else setStorageError(`Saved data could not be read, so new changes will not be saved. Clear all data in Settings to start again. (${result.error})`);
      const known = !result.ok || !!result.data?.applications.length || !!result.data?.profile.name;
      setWelcomed(known || (await loadWelcomed()));
      try {
        setKey(await loadApiKey());
      } catch {
        // The app works without a key, in basic mode.
      }
      setReady(true);
    })();
    const timer = setInterval(() => setToday(todayLocal()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const setApplications = useCallback<Store['setApplications']>(
    (next) => {
      const cur = latest.current;
      commit({ ...cur, applications: typeof next === 'function' ? next(cur.applications) : next });
    },
    [commit],
  );

  const world = useMemo<AgentWorld>(
    () => ({
      today: () => todayLocal(),
      profile: () => latest.current.profile,
      getApplications: () => latest.current.applications,
      setApplications: (apps) => setApplications(apps),
    }),
    [setApplications],
  );

  const sync = useMemo<Store['sync']>(
    () => ({
      // Never sync a list that could not be read. An empty screen would look like deleted jobs.
      usable: () => canSave.current,
      read: () => ({ data: latest.current, link: link.current }),
      write: (next, nextLink) => {
        link.current = nextLink;
        commit(next);
      },
    }),
    [commit],
  );
  const clearAll = useCallback(() => {
    canSave.current = true;
    link.current = null;
    commit(EMPTY);
    setWelcomed(false);
    void saveWelcomed(false);
  }, [commit]);
  const setApiKey = useCallback(async (key: string) => {
    await saveApiKey(key.trim());
    setKey(key.trim());
  }, []);

  const value: Store = {
    sync, clearAll, setApiKey, ready, storageError, today, apiKey, world, setApplications, welcomed,
    finishWelcome: () => {
      setWelcomed(true);
      void saveWelcomed(true);
    },
    applications: data.applications,
    profile: data.profile,
    setProfile: (profile) => commit({ ...latest.current, profile }),
    importData: (incoming) => {
      const cur = latest.current;
      const { applications, added, skipped } = mergeApplications(cur.applications, incoming.applications);
      commit({
        version: 1,
        applications,
        profile: {
          name: cur.profile.name || incoming.profile.name,
          skills: [...new Set([...cur.profile.skills, ...incoming.profile.skills])],
        },
      });
      return { added, skipped };
    },
    loadSample: () => {
      const sample = SAMPLE_DATA(todayLocal());
      const { name, skills } = latest.current.profile;
      commit({ ...sample, profile: { name: name || sample.profile.name, skills: skills.length ? skills : sample.profile.skills } });
    },
    exportJson: () => JSON.stringify(latest.current, null, 2),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
