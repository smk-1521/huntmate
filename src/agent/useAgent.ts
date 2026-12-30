import { useCallback, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { keyKind, pickProvider } from './providers/pick';
import { canRetry, decide, initialState, retry, send } from './loop';
import type { AgentState, Decision } from './types';

/** Connects the plain-TypeScript agent loop to React. */
export function useAgent() {
  const { world, apiKey } = useStore();
  const provider = useMemo(() => pickProvider(apiKey), [apiKey]);
  const [state, setState] = useState<AgentState>(initialState);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false); // state updates are async; the ref stops a double tap from running twice
  const run = useCallback(async (job: () => Promise<AgentState>) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      setState(await job());
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, []);
  return {
    state,
    busy,
    service: keyKind(apiKey),
    ask: (text: string) => run(() => send(state, text, provider, world)),
    canRetry: !busy && canRetry(state),
    retry: () => run(() => retry(state, provider, world)),
    /** One decision per proposal, keyed by callId. A missing one counts as declined. */
    resolve: (decisions: Record<string, Decision>) => run(() => decide(state, decisions, provider, world)),
    reset: () => {
      if (!lock.current) setState(initialState);
    },
  };
}
