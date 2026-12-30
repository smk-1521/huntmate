import type { Application, Profile } from '../domain/types';

export type ToolCall = { id: string; name: string; input: unknown };
export type ToolResult = { callId: string; name: string; output: string; isError: boolean };

export type Message =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; toolCalls: ToolCall[] }
  | { role: 'tool'; results: ToolResult[] };

export type ToolSpec = { name: string; description: string; inputSchema: Record<string, unknown> };

export type WebResult = { answer: string; sources: { title: string; url: string }[] };
export type WebSearch = (query: string, today: string) => Promise<WebResult>;

export type ProviderRequest = { messages: Message[]; tools: ToolSpec[]; today: string; profile: Profile; jobCount: number; signal?: AbortSignal };
/** The only thing a model has to do: read the conversation, return words and/or tool calls. */
export interface Provider {
  readonly name: string;
  next(req: ProviderRequest): Promise<{ text: string; toolCalls: ToolCall[] }>;
  /** Only services that can look at the live web have this. */
  searchWeb?: WebSearch;
}

/** A change the agent wants to make. Nothing happens until the user approves it. */
export type Proposal = { callId: string; toolName: string; input: unknown; title: string; detail: string };
export type Decision = 'approve' | 'decline';

export type AgentState = {
  messages: Message[];
  status: 'idle' | 'awaiting_approval' | 'error';
  pending: Proposal[];
  /** Results of read tools from the same turn as the pending changes. */
  readyResults: ToolResult[];
  error?: string;
};

/** How the agent touches app data. The store and the tests each supply one. */
export type AgentWorld = {
  today: () => string;
  profile: () => Profile;
  getApplications: () => Application[];
  setApplications: (next: Application[]) => void;
};
