
const AREA_KEY = 'almagest.gpu.heldArea';
const STATE_KEY = 'almagest.recovery.state';
const RELOADS_KEY = 'almagest.recovery.reloads';
export const MAX_RECOVERY_RELOADS = 1;
export const RELOAD_WINDOW_MS = 10 * 60_000;
export const UNSAFE_DAYS = 3;
export const LEAST_AREA = 960 * 600;
export const AREA_STEP = 1.5 ** 2;

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export const local = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const session = (): Store | null => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };

export function read<T>(store: Store | null, key: string): T | null {
  try {
    const text = store?.getItem(key);
    return text ? JSON.parse(text) as T : null;
  } catch {
    return null;
  }
}

export function write(store: Store | null, key: string, value: unknown) {
  try { store?.setItem(key, JSON.stringify(value)); } catch {   }
}

export function deviceSignature(info: Partial<GPUAdapterInfo> | undefined, screen: {width: number; height: number},
  dpr: number): string {
  return [info?.vendor, info?.architecture, info?.device, info?.description,
    `${screen.width}x${screen.height}`, dpr].map(v => String(v ?? '')).join('|');
}

interface Learned { area: number; t: number; losses?: number; visit?: string }
const VISIT_KEY = 'almagest.visit';
const newVisit = () => Math.random().toString(36).slice(2);
const page = newVisit();
function visit(tab = session()): string {
  const old = read<string>(tab, VISIT_KEY); if (old) return old;
  const made = tab === session() ? page : newVisit(); write(tab, VISIT_KEY, made);
  return read<string>(tab, VISIT_KEY) ?? page;
}
const learned = (store: Store | null, signature: string, now: number): Learned | null => {
  const it = read<Record<string, Learned>>(store, AREA_KEY)?.[signature];
  return it && it.area > 0 && now - it.t < UNSAFE_DAYS * 86_400_000 ? it : null;
};

/** The render area (pixels) to stay under after a loss on this device, or null when none is remembered. */
export function safeArea(signature: string, store = local(), now = Date.now(), tab = session()): number | null {
  const it = learned(store, signature, now);
  return it && ((it.losses ?? 1) > 1 || it.visit === visit(tab)) ? it.area : null;
}

export function markUnsafe(signature: string, area: number, store = local(), now = Date.now(), tab = session()): number {
  const before = learned(store, signature, now);
  const safe = Math.max(Math.min(area, LEAST_AREA), Math.floor(Math.min(safeArea(signature, store, now, tab) ?? Infinity, area / AREA_STEP)));
  write(store, AREA_KEY, {[signature]: {area: safe, t: now, losses: (before ? before.losses ?? 1 : 0) + 1, visit: visit(tab)}});
  return safe;
}

export function easeUnsafe(signature: string, area: number, store = local(), now = Date.now()): number {
  const safe = Math.floor(area * AREA_STEP);
  write(store, AREA_KEY, {[signature]: {t: now, ...learned(store, signature, now), area: safe}});
  return safe;
}

export function forgetUnsafe(signature: string, store = local()): void {
  if (learned(store, signature, 0)) write(store, AREA_KEY, {});
}

export function allowReload(now = Date.now(), store = session()): boolean {
  const last = read<{count: number; t: number}>(store, RELOADS_KEY);
  const count = last && now - last.t < RELOAD_WINDOW_MS ? last.count : 0;
  if (count >= MAX_RECOVERY_RELOADS) return false;
  write(store, RELOADS_KEY, {count: count + 1, t: now});
  return true;
}

export function keepState(hash: string, store = session()) {
  try { store?.setItem(STATE_KEY, hash); } catch {   }
}

export function takeState(store = session()): string | null {
  try {
    const hash = store?.getItem(STATE_KEY) ?? null;
    store?.removeItem(STATE_KEY);
    return hash;
  } catch {
    return null;
  }
}
