export function readRequest(body: unknown): { kind: 'chat' | 'search'; question: boolean; request: Record<string, unknown> } | null;
export function createHandlers(options: { key?: string; fetchFn?: typeof fetch }): { GET: (r: Request) => Promise<Response>; POST: (r: Request) => Promise<Response> };
