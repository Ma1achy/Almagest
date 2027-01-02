import { afterAll, beforeAll, expect } from 'vitest';
import { client } from '../agent/mcp-client.mjs';

export let agent;
beforeAll(async () => { agent = await client(); });
afterAll(async () => { await agent?.close(); });
export const opens = async (more = {}) => { const answer = await agent.tool('open', { on: 'twin', ...more }); expect(answer.ok, answer.error).toBe(true); };
