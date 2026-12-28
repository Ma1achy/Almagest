import { failed, succeeded, type Result } from '../../../core/result';
import type { Need, Nod, When } from './rule';

const hosts = ['void', 'galaxy', 'cluster', 'star', 'neutron star', 'black hole', 'supernova remnant', 'system', 'world', 'small'] as const;
export type HostKind = typeof hosts[number];
const names = new Set<string>(hosts);
const pair = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

function schedule(v: unknown): v is When {
  if (!v || typeof v !== 'object') return v === 'always';
  if ('hour' in v) return pair(v.hour) && (!('season' in v) || pair(v.season));
  if ('once_s' in v) return Number.isFinite(v.once_s);
  return 'every_s' in v && Number.isFinite(v.every_s) && 'for_s' in v && Number.isFinite(v.for_s);
}

function need(v: unknown): v is Need {
  return typeof v === 'string' || typeof v === 'boolean' || pair(v) || Array.isArray(v) && v.every(x => typeof x === 'string');
}

type Row = Omit<Nod, 'on' | 'when' | 'needs' | 'vary'> & {
  on: string[];
  when: unknown;
  needs: Record<string, unknown>;
  vary: Record<string, unknown>;
};

function valid(row: Row): row is Nod {
  return row.on.every(host => names.has(host)) && schedule(row.when)
    && Object.values(row.needs).every(need) && Object.values(row.vary).every(Array.isArray);
}

export function nodRecords(rows: Row[]): Result<Nod[], { kind: 'invalid-nod'; id: string }> {
  const out: Nod[] = [];
  for (const row of rows) {
    if (!valid(row)) return failed({ kind: 'invalid-nod', id: row.id });
    out.push(row);
  }
  return succeeded(out);
}
