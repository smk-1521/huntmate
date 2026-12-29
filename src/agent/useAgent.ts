import { useCallback, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { createAnthropicProvider } from './providers/anthropic';
import { demoProvider } from './providers/demo';
import { decide, initialState, send } from './loop';
import type { AgentState, Decision } from './types';

/** Connects the plain-TypeScript agent loop to React. */
export function useAgent() {
  const { world, apiKey } = useStore();
  const provider = useMemo(() => (apiKey ? createAnthropicProvider(apiKey) : demoProvider), [apiKey]);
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
    providerName: provider.name,
    isDemo: !apiKey,
    ask: (text: string) => run(() => send(state, text, provider, world)),
    /** One decision per proposal, keyed by callId. A missing one counts as declined. */
    resolve: (decisions: Record<string, Decision>) => run(() => decide(state, decisions, provider, world)),
    reset: () => {
      if (!lock.current) setState(initialState);
    },
  };
}
