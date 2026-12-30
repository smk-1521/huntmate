import { createHandlers } from '../server/ai.mjs';

export const { GET, POST } = createHandlers({ key: process.env.GROQ_API_KEY?.trim() });
