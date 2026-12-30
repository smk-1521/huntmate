import { useCallback, useMemo, useRef, useState } from 'react';
import { useAccount } from '../account';
import { accessToken, AI_URL } from '../data/cloud';
import { useStore } from '../store';
import { keyKind, pickProvider } from './providers/pick';
import { createSharedProvider } from './providers/shared';
import { canRetry, decide, initialState, retry, send } from './loop';
import type { AgentState, Decision } from './types';

/** Connects the plain-TypeScript agent loop to React. */
export function useAgent() {
  const { world, apiKey } = useStore();
  const { user, aiReady, setAiUsage } = useAccount();
  // Your own key wins if you added one. Otherwise a signed-in person gets the included AI.
  const included = !keyKind(apiKey) && !!user && !!aiReady;
  const provider = useMemo(() => (included ? createSharedProvider(AI_URL, accessToken, setAiUsage) : pickProvider(apiKey)), [apiKey, included, setAiUsage]);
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
    service: included ? ('included' as const) : keyKind(apiKey),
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
