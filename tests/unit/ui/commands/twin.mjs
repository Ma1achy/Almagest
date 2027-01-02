import { afterAll, beforeAll, expect } from 'vitest';
import { client } from '../agent/mcp-client.mjs';

export let agent;
let goingOn;
// source: OURS, one example may be too slow for its time; where three in a row had no answer, the twin gives none
const IN_A_ROW = 3, unanswered = [];
// source: suites solar-whole-2 and 3 (2 January 2027), a twin that stood still let each of 90 examples wait its minutes, past the end of the runner, and none was named
export async function alone(name, work) {
  if (goingOn) throw new Error(`The twin has not come back from ${goingOn}, so ${name} was not asked`);
  if (unanswered.length >= IN_A_ROW) throw new Error(`The twin gave no answer to ${unanswered.join(', ')}, so ${name} was not asked`);
  goingOn = name;
  try { await work(); unanswered.length = 0; } catch (cause) {
    if (/No answer to /.test(cause.message)) unanswered.push(name); else unanswered.length = 0;
    throw cause;
  } finally { goingOn = undefined; }
}
beforeAll(async () => { agent = await client(); });
afterAll(async () => { await (goingOn ? agent?.end() : agent?.close()); });
export const opens = async (more = {}) => { const answer = await agent.tool('open', { on: 'twin', ...more }); expect(answer.ok, answer.error).toBe(true); };
