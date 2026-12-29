// Writes down what every maker answers: a hash of each answer, by test file, maker and turn.
import { createHash } from 'node:crypto'; import { appendFileSync } from 'node:fs'; import { expect } from 'vitest';
const out = process.env.TOLD!, seen = (n: string, v: unknown) => {
  const h = createHash('sha1'); let size = 0;
  const go = (x: unknown): void => {
    if (typeof x === 'number') { const b = Buffer.alloc(8); b.writeDoubleLE(x); h.update(b); size++; } else if (ArrayBuffer.isView(x)) { h.update(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)); size += x.byteLength; }
    else if (x instanceof ArrayBuffer) { h.update(new Uint8Array(x)); size += x.byteLength; } else if (Array.isArray(x)) { h.update(`[${x.length}`); x.forEach(go); } else if (x instanceof Map) go([...x]); else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) { h.update(k); go(y); }
    else if (typeof x !== 'function') { h.update(String(x)); size++; }
  };
  go(v); appendFileSync(out, `${(expect.getState().testPath ?? '').replace(/.*tests\/unit\//, '')} ${n} ${size} ${h.digest('hex').slice(0, 16)}\n`);
};
(globalThis as unknown as { __told: typeof seen }).__told = seen;
// Those that are asked without the engine's door (a memory of their own, or a test's own start): the numbers their functions give back, and the first quarter of what lies ready to be read.
const Real = WebAssembly.Instance, places = /^(at|room|io|free_room|out_len|memory|alloc)$/, called = new Map<string, number>();
(WebAssembly as { Instance: unknown }).Instance = function (m: WebAssembly.Module, i?: WebAssembly.Imports) {
  const e = new Real(m, i ?? {}).exports as Record<string, WebAssembly.ExportValue>, names = Object.keys(e).filter(k => typeof e[k] === 'function').sort().join().slice(0, 60), x: Record<string, unknown> = {};
  for (const k of Object.keys(e)) { const f = e[k] as (...a: number[]) => unknown; x[k] = typeof f !== 'function' || places.test(k) || k === 'size' ? f : (...a: number[]) => {
    const v = f(...a), n = (called.get(names + k) ?? 0) + 1; called.set(names + k, n);
    if (n <= 400) { if (typeof v === 'number') seen(`call:${k}`, v); if (typeof e.at === 'function' && !e.at.length && typeof e.size === 'function' && !e.size.length) { const at = (e.at as () => number)() >>> 0, len = (e.size as () => number)() >>> 0, all = (e.memory as WebAssembly.Memory).buffer.byteLength; if (at + len <= all) seen(`ready:${k}`, new Uint8Array((e.memory as WebAssembly.Memory).buffer, at, len)); } }
    return v; }; }
  return { exports: x };
};
