// @ts-nocheck
// source: cloud/buildings 18d744f11 living-ground/keep.ts
import { ENV } from '../node.ts';
import { createHash } from '../node.ts';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from '../node.ts';
import { deserialize, serialize } from '../node.ts';
export const spell = (o: unknown): string => JSON.stringify(o, (_k, v) => typeof v === 'function' ? String(v) : v as unknown);
export function keep<T>(key: string, make: () => T): T { const d = ENV.KEEP; if (!d) return make(); const f = `${d}/${createHash('sha1').update(key).digest('hex')}`; if (existsSync(f)) return deserialize(readFileSync(f)) as T; const v = make(); mkdirSync(d, { recursive: true }); writeFileSync(`${f}.${process.pid}`, serialize(v)); renameSync(`${f}.${process.pid}`, f); return v; }
