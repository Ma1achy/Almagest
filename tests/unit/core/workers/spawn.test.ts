import { expect, it } from 'vitest';
import { spawn, workerFaults } from '../../../../src/core/workers/spawn';

it('wires error and messageerror handlers and reports named worker faults', () => {
  const fake = { onerror: null as ((e: ErrorEvent) => void) | null, onmessageerror: null as ((e: MessageEvent) => void) | null };
  const seen: string[] = [];
  let prevented = false;

  const w = spawn('test-spawn-unit', () => fake, (why) => seen.push(why));
  expect(w).toBe(fake);
  expect(fake.onerror).toBeTypeOf('function');
  expect(fake.onmessageerror).toBeTypeOf('function');

  fake.onerror!({ type: 'error', message: 'boom', preventDefault: () => { prevented = true; } } as ErrorEvent);
  expect(prevented).toBe(true);
  expect(seen).toEqual(['boom']);
  expect(workerFaults.some((f) => f.includes("Worker 'test-spawn-unit': boom"))).toBe(true);

  fake.onmessageerror!({ type: 'messageerror' } as MessageEvent);
  expect(seen).toEqual(['boom', 'an answer that cannot be read']);
});
