// Device recovery that outlives the page. WebKit refuses every adapter
// request for the rest of a page's life once its device is lost, so the
// only way back is a reload: the view is kept for this tab and restored on
// the next boot. A loss the browser does not explain (iOS ending long GPU
// work) also teaches this device a smaller safe render area, kept per build
// so a later build that costs less per pixel starts afresh.

const AREA_KEY = 'rosse.gpu.safeArea';
const STATE_KEY = 'rosse.recovery.state';
const RELOADS_KEY = 'rosse.recovery.reloads';
/** Reloads allowed within RELOAD_WINDOW_MS before the page gives up and asks. */
export const MAX_RECOVERY_RELOADS = 3;
export const RELOAD_WINDOW_MS = 5 * 60_000;
/** One quality tier of area (the 1/1.5 viewport scale, squared). */
export const AREA_STEP = 1.5 ** 2;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const local = (): Store | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const session = (): Store | null => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };

function read<T>(store: Store | null, key: string): T | null {
  try {
    const text = store?.getItem(key);
    return text ? JSON.parse(text) as T : null;
  } catch {
    return null;
  }
}

function write(store: Store | null, key: string, value: unknown) {
  try { store?.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable or full */ }
}

/** Adapter, screen, pixel ratio and build: the device a learned area belongs to. */
export function deviceSignature(info: Partial<GPUAdapterInfo> | undefined, screen: {width: number; height: number},
  dpr: number, build: string): string {
  return [info?.vendor, info?.architecture, info?.device, info?.description,
    `${screen.width}x${screen.height}`, dpr, build].map(v => String(v ?? '')).join('|');
}

/** The largest render area (pixels) this device has held, or null when none was learned. */
export function safeArea(signature: string, store = local()): number | null {
  const areas = read<Record<string, number>>(store, AREA_KEY);
  const area = areas?.[signature];
  return typeof area === 'number' && area > 0 ? area : null;
}

/** An unexplained loss at this area: from now on render one tier smaller. Returns the new safe area. */
export function markUnsafe(signature: string, area: number, store = local()): number {
  const areas = read<Record<string, number>>(store, AREA_KEY) ?? {};
  const safe = Math.floor(Math.min(areas[signature] ?? Infinity, area / AREA_STEP));
  write(store, AREA_KEY, {...areas, [signature]: safe});
  return safe;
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
