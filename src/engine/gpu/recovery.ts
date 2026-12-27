import { read, readRecord, write, keepHash, takeHash, type Store } from './records';

const AREA_KEY = 'almagest.gpu.heldArea';
const STATE_KEY = 'almagest.recovery.state';
const RELOADS_KEY = 'almagest.recovery.reloads';
export const MAX_RECOVERY_RELOADS = 1;
export const RELOAD_WINDOW_MS = 10 * 60_000;
export const UNSAFE_DAYS = 3;
export const LEAST_AREA = 960 * 600;
export const AREA_STEP = 1.5 ** 2;

export interface Recovery {
  store: Store | null;
  tab: Store | null;
  unixMs: () => number;
  nowMs: () => number;
}

export function deviceSignature(info: Partial<GPUAdapterInfo> | undefined, screen: {width: number; height: number},
  dpr: number): string {
  return [info?.vendor, info?.architecture, info?.device, info?.description,
    `${screen.width}x${screen.height}`, dpr].map(v => String(v ?? '')).join('|');
}

interface Learned { area: number; t: number; losses?: number; visit?: string }
const VISIT_KEY = 'almagest.visit';
const visits = new WeakMap<Store, string>();
let serial = 0, page: string | undefined;
function visit(tab: Store | null, now: number): string {
  if (!tab) return page ??= String(now) + '-' + ++serial;
  const old = visits.get(tab) ?? read(tab, VISIT_KEY, (v): v is string => typeof v === 'string');
  if (old) return old;
  const made = String(now) + '-' + ++serial;
  visits.set(tab, made);
  write(tab, VISIT_KEY, made);
  return made;
}

const areas = (value: unknown): value is Record<string, Learned> =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(it =>
    it && Number.isFinite(it.area) && it.area > 0 && Number.isFinite(it.t) &&
    (it.losses === undefined || Number.isSafeInteger(it.losses) && it.losses > 0) &&
    (it.visit === undefined || typeof it.visit === 'string'));

const learned = (store: Store | null, signature: string, now: number): Learned | null => {
  const it = read(store, AREA_KEY, areas)?.[signature];
  return it && it.area > 0 && now - it.t < UNSAFE_DAYS * 86_400_000 ? it : null;
};

/** The render area (pixels) to stay under after a loss on this device, or null when none is remembered. */
export function safeArea(signature: string, store: Store | null, now: number, tab: Store | null = null): number | null {
  const it = learned(store, signature, now);
  return it && ((it.losses ?? 1) > 1 || it.visit === visit(tab, now)) ? it.area : null;
}

export function markUnsafe(signature: string, area: number, store: Store | null, now: number, tab: Store | null = null): number {
  const before = learned(store, signature, now);
  const safe = Math.max(Math.min(area, LEAST_AREA), Math.floor(Math.min(safeArea(signature, store, now, tab) ?? Infinity, area / AREA_STEP)));
  write(store, AREA_KEY, {[signature]: {area: safe, t: now, losses: (before ? before.losses ?? 1 : 0) + 1, visit: visit(tab, now)}});
  return safe;
}

export function easeUnsafe(signature: string, area: number, store: Store | null, now: number): number {
  const safe = Math.floor(area * AREA_STEP);
  write(store, AREA_KEY, {[signature]: {t: now, ...learned(store, signature, now), area: safe}});
  return safe;
}

export function forgetUnsafe(signature: string, store: Store | null): void {
  if (learned(store, signature, 0)) write(store, AREA_KEY, {});
}

export function allowReload(now: number, store: Store | null): boolean {
  const record = readRecord(store, RELOADS_KEY, (v): v is { count: number; t: number } =>
    !!v && typeof v === 'object' && 'count' in v && 't' in v && Number.isSafeInteger(v.count) && Number(v.count) >= 0 && Number.isFinite(v.t));
  if (!record.ok) return false;
  const last = record.value;
  const count = last && now - last.t < RELOAD_WINDOW_MS ? last.count : 0;
  if (count >= MAX_RECOVERY_RELOADS) return false;
  return write(store, RELOADS_KEY, { count: count + 1, t: now });
}

export function keepState(hash: string, store: Store) {
  return keepHash(store, STATE_KEY, hash);
}

export function takeState(store: Store): string | null {
  return takeHash(store, STATE_KEY);
}
