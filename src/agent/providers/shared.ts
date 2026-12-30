import type { Provider } from '../types';
import { connect } from './groq';

export type Usage = { left: number; limit: number };

const REASONS: Record<string, string> = {
  sign_in: 'Your login has ended. Sign in again in Settings to use the AI.',
  daily_limit: 'You have used your free AI questions for today. They come back at midnight, India time. Your job list still works.',
  busy: 'Many people are asking right now. Wait a minute and tap Try again.',
  shared_limit: "Today's free AI is used up for everyone. Try again later. Your job list still works.",
  too_long: 'That was too much at once. Tap New chat and ask a smaller question.',
  off: 'The AI is not available right now. Try again later.',
};

export function readUsage(json: unknown): Usage | null {
  const { left, limit } = (json ?? {}) as Partial<Usage>;
  return typeof left === 'number' && typeof limit === 'number' ? { left, limit } : null;
}

/** The AI that comes with an account. No key is needed: the HuntMate server adds it and counts the questions. */
export function createSharedProvider(url: string, token: () => Promise<string>, onUsage: (u: Usage) => void, fetchFn: typeof fetch = fetch, wait?: (ms: number) => Promise<unknown>): Provider {
  return connect(
    {
      name: 'HuntMate AI',
      url,
      headers: async () => {
        const login = await token();
        if (!login) throw new Error(REASONS.sign_in);
        return { authorization: `Bearer ${login}` };
      },
      body: (req) => req,
      explain: async (res) => {
        const code = await res.json().then((j: { error?: string }) => j.error, () => undefined);
        if (code === 'daily_limit') onUsage({ left: 0, limit: 0 });
        return REASONS[code ?? ''] ?? 'The AI could not finish this. Try again.';
      },
      onReply: (json) => {
        const usage = readUsage(json);
        if (usage) onUsage(usage);
      },
    },
    fetchFn,
    wait,
  );
}
