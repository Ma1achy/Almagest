// Device recovery that outlives the page. WebKit refuses every adapter
// request for the rest of a page's life once its device is lost, so the
// only way back is a reload: the view is kept for this tab and restored on
// the next boot. A loss the browser does not explain (iOS ending long GPU
// work) also teaches this device a smaller safe render area for this tab. The next visit begins at full size,
// unless there were two losses within a few days. It is given back after some minutes of good running (context.ts giveBack).

// Another name than before: areas stored under the old one also came from errors of ours, and had no date.
const AREA_KEY = 'almagest.gpu.heldArea';
const STATE_KEY = 'almagest.recovery.state';
const RELOADS_KEY = 'almagest.recovery.reloads';
/** Reloads allowed within RELOAD_WINDOW_MS before the page gives up and asks. */
export const MAX_RECOVERY_RELOADS = 1;
export const RELOAD_WINDOW_MS = 10 * 60_000;
/** A loss teaches nothing about the machine for longer than this. */
export const UNSAFE_DAYS = 3;
/** The picture is never made smaller than this many pixels. */
export const LEAST_AREA = 960 * 600;
/** One quality tier of area (the 1/1.5 viewport scale, squared). */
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
  try { store?.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable or full */ }
}

/** Adapter, screen and pixel ratio: the device a learned area belongs to. Not the build: a new one draws on the same card. */
export function deviceSignature(info: Partial<GPUAdapterInfo> | undefined, screen: {width: number; height: number},
  dpr: number): string {
  return [info?.vendor, info?.architecture, info?.device, info?.description,
    `${screen.width}x${screen.height}`, dpr].map(v => String(v ?? '')).join('|');
}

/** `losses`: within UNSAFE_DAYS of each other; `visit`: the tab of the last one. */
interface Learned { area: number; t: number; losses?: number; visit?: string }
const VISIT_KEY = 'almagest.visit';
const newVisit = () => Math.random().toString(36).slice(2);
/** This page, where the tab keeps nothing: what one loss taught must hold at least until it is closed. */
const page = newVisit();
/** This tab, over its reloads. */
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

/** An unexplained loss at this area: for a while render one step smaller. Returns the new safe area. */
export function markUnsafe(signature: string, area: number, store = local(), now = Date.now(), tab = session()): number {
  const before = learned(store, signature, now);
  const safe = Math.max(Math.min(area, LEAST_AREA), Math.floor(Math.min(safeArea(signature, store, now, tab) ?? Infinity, area / AREA_STEP)));
  write(store, AREA_KEY, {[signature]: {area: safe, t: now, losses: (before ? before.losses ?? 1 : 0) + 1, visit: visit(tab)}});
  return safe;
}

/** Good running for long enough, with a further loss before still counting: one step larger again. Returns the new safe area. */
export function easeUnsafe(signature: string, area: number, store = local(), now = Date.now()): number {
  const safe = Math.floor(area * AREA_STEP);
  write(store, AREA_KEY, {[signature]: {t: now, ...learned(store, signature, now), area: safe}});
  return safe;
}

/** Good running for long enough: full size again. */
export function forgetUnsafe(signature: string, store = local()): void {
  if (learned(store, signature, 0)) write(store, AREA_KEY, {});
}

/** Counts one recovery reload; false once MAX_RECOVERY_RELOADS ran within the window. */
export function allowReload(now = Date.now(), store = session()): boolean {
  const last = read<{count: number; t: number}>(store, RELOADS_KEY);
  const count = last && now - last.t < RELOAD_WINDOW_MS ? last.count : 0;
  if (count >= MAX_RECOVERY_RELOADS) return false;
  write(store, RELOADS_KEY, {count: count + 1, t: now});
  return true;
}

/** Keep the view (a #state= link) for the next page of this tab. */
export function keepState(hash: string, store = session()) {
  try { store?.setItem(STATE_KEY, hash); } catch { /* the reload starts from the URL */ }
}

/** The view kept before a recovery reload, once. */
export function takeState(store = session()): string | null {
  try {
    const hash = store?.getItem(STATE_KEY) ?? null;
    store?.removeItem(STATE_KEY);
    return hash;
  } catch {
    return null;
  }
}
