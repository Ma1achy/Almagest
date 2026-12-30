import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Spot } from '../../../universe/address/faces';

export type Value = number | string | boolean;
export interface Leaf { readonly path: string; readonly value: Value; readonly unit: string }

// source: OURS, the unit suffixes that face types in this tree put on their field names, longest first
const SUFFIXES: readonly (readonly [string, string])[] = [
  ['WM2', 'W/m²'], ['Wm2', 'W/m²'], ['KgM2Yr', 'kg/m²/year'], ['KgM2', 'kg/m²'], ['M3S', 'm³/s'], ['MS2', 'm/s²'], ['Mps2', 'm/s²'], ['MmDay', 'mm/day'], ['MYr', 'm/year'],
  ['Kelvin', 'K'], ['Share', 'share'], ['Gyr', 'Gyr'], ['Myr', 'Myr'], ['Mpc', 'Mpc'], ['Kpc', 'kpc'], ['Deg', 'degrees'], ['KgM3', 'kg/m³'],
  ['M2', 'm²'], ['M3', 'm³'], ['MS', 'm/s'], ['Kg', 'kg'], ['Pa', 'Pa'], ['Pc', 'pc'], ['Px', 'px'], ['Hz', 'Hz'], ['M', 'm'], ['K', 'K'], ['W', 'W'], ['S', 's'], ['J', 'J'],
];
export function unitOfName(name: string): string {
  if (name === 'kelvin') return 'K';
  const found = SUFFIXES.find(([suffix]) => name.length > suffix.length && name.endsWith(suffix) && /[a-z0-9]/.test(name[name.length - suffix.length - 1]!));
  return found?.[1] ?? '';
}

export interface Sampled { at(spot: Spot): unknown }
export const isSampled = (value: unknown): value is Sampled => !!value && typeof value === 'object' && typeof (value as Partial<Sampled>).at === 'function';

interface Told { readonly ok: boolean; readonly value?: unknown; readonly error?: { readonly kind: string; readonly what?: string; readonly says?: string } }
const isTold = (value: unknown): value is Told => !!value && typeof value === 'object' && typeof (value as Partial<Told>).ok === 'boolean' && ('value' in value || 'error' in value);

export function unwrapped(value: unknown): { readonly value?: unknown; readonly why?: string } {
  if (!isTold(value)) return { value };
  return value.ok ? { value: value.value } : { why: value.error?.says ?? value.error?.what ?? value.error?.kind ?? 'refused' };
}

// source: OURS, a readout stays short enough to read: this deep, and this many of a list
const DEEPEST = 4, FIRST_OF_A_LIST = 3, MOST_LEAVES = 400;

export function leavesOf(value: unknown): { readonly leaves: readonly Leaf[]; readonly lists: Readonly<Record<string, number>>; readonly asks: readonly string[] } {
  const leaves: Leaf[] = [], lists: Record<string, number> = {}, asks: string[] = [];
  function walk(node: unknown, path: string, unit: string, depth: number) {
    if (leaves.length >= MOST_LEAVES) return;
    if (typeof node === 'number' || typeof node === 'string' || typeof node === 'boolean') { leaves.push({ path: path || 'value', value: node, unit }); return; }
    if (typeof node === 'bigint') { leaves.push({ path: path || 'value', value: String(node), unit }); return; }
    if (typeof node === 'function') { if (node.length) asks.push(path); return; }
    if (!node || typeof node !== 'object' || depth >= DEEPEST) return;
    if (Array.isArray(node) || ArrayBuffer.isView(node)) {
      const list = node as ArrayLike<unknown>;
      lists[path || 'value'] = list.length;
      for (let i = 0; i < Math.min(FIRST_OF_A_LIST, list.length); i++) walk(list[i], `${path}.${i}`, unit, depth + 1);
      return;
    }
    for (const [key, child] of Object.entries(node)) walk(child, path ? `${path}.${key}` : key, unitOfName(key) || unit, depth + 1);
  }
  walk(value, '', '', 0);
  return { leaves, lists, asks };
}

export const readPath = (value: unknown, path: string): Value | undefined => {
  let node = value;
  for (const part of path.split('.')) {
    if (path === 'value' && (typeof node !== 'object' || !node)) break;
    node = node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined;
  }
  return typeof node === 'number' || typeof node === 'string' || typeof node === 'boolean' ? node : undefined;
};

export function directionAt(latitudeDeg: number, longitudeDeg: number): Vec3 {
  const rad = Math.PI / 180, ring = Math.cos(latitudeDeg * rad);
  return [ring * Math.cos(longitudeDeg * rad), ring * Math.sin(longitudeDeg * rad), Math.sin(latitudeDeg * rad)];
}
