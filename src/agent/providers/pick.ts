import type { Provider } from '../types';
import { createAnthropicProvider } from './anthropic';
import { demoProvider } from './demo';
import { createGroqProvider } from './groq';

export type KeyKind = 'groq' | 'claude';

/** The start of a key shows which service it belongs to, so the user never has to choose. */
export function keyKind(key: string): KeyKind | null {
  if (key.startsWith('gsk_')) return 'groq';
  if (key.startsWith('sk-ant-')) return 'claude';
  return null;
}

export function pickProvider(key: string): Provider {
  const kind = keyKind(key);
  if (kind === 'groq') return createGroqProvider(key);
  return kind === 'claude' ? createAnthropicProvider(key) : demoProvider;
}
