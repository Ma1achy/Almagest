/** The browser's events, turned into what hands.ts takes. Nothing here knows an action except to keep the browser from using a key we use. */
import type { Context } from './actions';
import type { Event, Hands } from './hands';
import { keyInput } from './inputs';
import type { Layout } from './names';

const TEXT = new Set(['text', 'search', 'number', 'email', 'url', 'password', 'tel', 'date', 'time']);
/** Where letters are written, and where the arrows belong to the thing itself. */
export function writes(t: EventTarget | null): 'text' | 'dial' | undefined {
  if (!(t instanceof HTMLElement)) return undefined;
  if (t instanceof HTMLInputElement) return TEXT.has(t.type) ? 'text' : 'dial';
  return t instanceof HTMLTextAreaElement || t.isContentEditable ? 'text' : t instanceof HTMLSelectElement ? 'dial' : undefined;
}
export interface Options {
  hands: Hands; layout: Layout; context: () => Context;
  /** Whether a finger that comes down here moves one instead of turning the view: shares of the picture across and down. */ thumb?: (u: number, v: number) => boolean;
  /** Where that thumb came down and where it is, in points of the window; null when it has gone. */ stick?: (at: { x0: number; y0: number; x: number; y: number; reach: number } | null) => void;
  /** One flies: two fingers that spread push one on, and do not turn a ring. */ flies?: () => boolean;
  /** A finger has begun to move the picture. */ began?: () => void;
  /** Pixels of the picture for a place on the screen. */ place?: (x: number, y: number) => readonly [number, number];
}
/** Points a finger may tremble before it moves anything, and how long it rests to be a hold. */
export const SLOP = 7, HOLD_MS = 550;
/** Pointer, wheel and fingers on one element. */
export function listenPointer(el: HTMLElement, say: (e: Event) => void, o: Pick<Options, 'thumb' | 'place' | 'stick' | 'began' | 'flies'> = {}): () => void {
  let down = 0, x = 0, y = 0, skip = 0, tapAt = -1e9, tapX = 0, tapY = 0;
  const fingers = new Map<number, { x: number; y: number; x0: number; y0: number; thumb: boolean }>(); let most = 0, way = 0, since = 0, pinch: { d: number; x: number; y: number } | undefined, live = false, held = 0, pushed = 0, resting = 0;
  const locked = () => document.pointerLockElement === el, BUTTON = [0, 2, 1, 3, 4];
  const point = (at: number, px: number, py: number) => { const p = o.place?.(px, py); if (p) say({ at, kind: 'point', x: p[0], y: p[1] }); };
  const buttons = (at: number, now: number) => { for (let i = 0; i < 5; i++) if ((now ^ down) >> i & 1) say({ at, kind: now >> i & 1 ? 'down' : 'up', input: `mouse:${BUTTON[i]}` }); down = now; };
  const free = () => [...fingers.values()].filter(f => !f.thumb);
  const spread = () => { const l = free(), a = l[0]!, b = l[1]!; return { d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  /** The push of a pinch in flight, as a stick: how fast the fingers spread, and nothing once they rest. */
  const onward = (at: number, by: number) => { clearTimeout(resting); if (!by && !pushed) return; pushed = by; say({ at, kind: 'stick', input: 'touch:push', x: 0, y: -by }); if (by) resting = window.setTimeout(() => onward(performance.now(), 0), 90); };
  let before = 0;
  /** All fingers are gone, or are no longer ours: nothing goes on by itself. */
  const forget = (at: number) => { clearTimeout(held); if (!fingers.size) return; fingers.clear(); pinch = undefined; live = false; clearTimeout(resting); pushed = 0; o.stick?.(null); say({ at, kind: 'gone', device: 'touch' }); };
  const short = () => Math.min(el.clientWidth, el.clientHeight) || 1;
  const off: (() => void)[] = [], on = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Window | Document, k: K | string, f: (e: never) => void, opt?: AddEventListenerOptions) => { t.addEventListener(k, f as EventListener, opt); off.push(() => t.removeEventListener(k, f as EventListener, opt)); };

  on(el, 'contextmenu', (e: MouseEvent) => e.preventDefault());
  on(el, 'pointerdown', (e: PointerEvent) => {
    if (e.pointerType !== 'touch') { x = e.clientX; y = e.clientY; if (!locked()) point(e.timeStamp, x, y); buttons(e.timeStamp, e.buttons); return; }
    const r = el.getBoundingClientRect(), thumb = ![...fingers.values()].some(f => f.thumb) && !!o.thumb?.((e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height));
    if (!fingers.size) { most = way = 0; since = e.timeStamp; live = false; }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, thumb }); most = Math.max(most, fingers.size);
    if (free().length === 2) { pinch = spread(); live = false; }
    clearTimeout(held); if (fingers.size === 1) held = window.setTimeout(() => { const f = fingers.get(e.pointerId); if (!f || fingers.size > 1 || way > SLOP) return; most = 9; const at = performance.now(); point(at, f.x, f.y); say({ at, kind: 'tap', input: 'touch:hold' }); }, HOLD_MS);
  });
  on(window, 'pointermove', (e: PointerEvent) => {
    if (e.pointerType !== 'touch') {
      if (locked()) {
        // The first moves after a lock are the pointer's own jump to the middle, and some systems throw in a great one at times.
        if (skip > 0) { skip--; return; }
        const c = (v: number) => Math.min(140, Math.max(-140, v)); buttons(e.timeStamp, e.buttons); say({ at: e.timeStamp, kind: 'drag', input: 'mouse:move', x: c(e.movementX), y: c(e.movementY) }); return;
      }
      if (e.target === el) point(e.timeStamp, e.clientX, e.clientY);
      if (!down) return;
      const dx = e.clientX - x, dy = e.clientY - y; x = e.clientX; y = e.clientY; const n = down & 1 ? 0 : down & 2 ? 2 : down & 4 ? 1 : undefined;
      if (n !== undefined && (dx || dy)) say({ at: e.timeStamp, kind: 'drag', input: `mouse:drag${n}`, x: dx, y: dy });
      buttons(e.timeStamp, e.buttons & (down | (e.target === el ? 31 : 0)));
      return;
    }
    const f = fingers.get(e.pointerId); if (!f) return;
    let dx = e.clientX - f.x, dy = e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; way += Math.abs(dx) + Math.abs(dy);
    if (f.thumb) { const s = 0.16 * short(), l = Math.max(1, Math.hypot(f.x - f.x0, f.y - f.y0) / s); o.stick?.({ x0: f.x0, y0: f.y0, x: f.x, y: f.y, reach: s }); say({ at: e.timeStamp, kind: 'stick', input: 'touch:thumb', x: (f.x - f.x0) / s / l, y: (f.y - f.y0) / s / l }); return; }
    // A finger that only rests or taps trembles by a few points: that moves nothing. What goes beyond them counts from there, so that a quick stroke is not lost.
    const past = (v: number) => Math.sign(v) * Math.min(Math.abs(v), SLOP);
    if (!live) {
      if (free().length >= 2 && pinch) {
        const p = spread(), d = p.d - pinch.d, l = Math.hypot(p.x - pinch.x, p.y - pinch.y); if (Math.max(Math.abs(d), l) < SLOP) return;
        const k = l ? Math.min(1, SLOP / l) : 0; pinch = { d: Math.max(1, pinch.d + past(d)), x: pinch.x + (p.x - pinch.x) * k, y: pinch.y + (p.y - pinch.y) * k };
      } else {
        const X = f.x - f.x0, Y = f.y - f.y0, l = Math.hypot(X, Y); if (l < SLOP) return;
        dx = X * (1 - SLOP / l); dy = Y * (1 - SLOP / l);
      }
      live = true; clearTimeout(held); o.began?.(); 
    }
    if (free().length >= 2 && pinch) {
      const p = spread(), k = Math.log(p.d / pinch.d) / 0.00145; point(e.timeStamp, p.x, p.y);
      if (o.flies?.()) { const dt = Math.min(100, Math.max(4, e.timeStamp - before)); before = e.timeStamp; onward(e.timeStamp, Math.max(-1, Math.min(1, .6 * pushed + .4 * Math.log(p.d / pinch.d) / dt * 320))); pinch = p; return; }
      if (k) say({ at: e.timeStamp, kind: 'step', input: k > 0 ? 'touch:out' : 'touch:in', x: Math.abs(k) });
      if (p.x !== pinch.x || p.y !== pinch.y) say({ at: e.timeStamp, kind: 'drag', input: 'touch:drag2', x: p.x - pinch.x, y: p.y - pinch.y });
      pinch = p;
    } else if (dx || dy) say({ at: e.timeStamp, kind: 'drag', input: 'touch:drag', x: dx, y: dy });
  });
  const lift = (e: PointerEvent, cancel: boolean) => {
    if (e.pointerType !== 'touch') { buttons(e.timeStamp, cancel ? 0 : e.buttons & down); return; }
    const f = fingers.get(e.pointerId); if (!f) return;
    clearTimeout(held); fingers.delete(e.pointerId); if (free().length < 2) onward(e.timeStamp, 0); if (f.thumb) o.stick?.(null); if (f.thumb) say({ at: e.timeStamp, kind: 'stick', input: 'touch:thumb', x: 0, y: 0 });
    pinch = free().length >= 2 ? spread() : undefined; live = false; for (const g of free()) { g.x0 = g.x; g.y0 = g.y; }
    if (fingers.size || cancel || way > 10 * most || e.timeStamp - since > 350) return;
    point(e.timeStamp, f.x, f.y);
    if (most > 1) { say({ at: e.timeStamp, kind: 'tap', input: most === 2 ? 'touch:tap2' : 'touch:tap3' }); return; }
    const again = e.timeStamp - tapAt < doubleMs() && Math.hypot(f.x - tapX, f.y - tapY) < 40; tapAt = again ? -1e9 : e.timeStamp; tapX = f.x; tapY = f.y;
    say({ at: e.timeStamp, kind: 'tap', input: again ? 'touch:double' : 'touch:tap' });
  };
  on(window, 'pointerup', (e: PointerEvent) => lift(e, false)); on(window, 'pointercancel', (e: PointerEvent) => lift(e, true));
  // Some systems take a finger away without a word (a call, a swipe from the edge, a window that comes over this one). The count of touches tells.
  for (const k of ['touchstart', 'touchend', 'touchcancel'] as const) on(window, k, (e: TouchEvent) => { if (e.touches.length < fingers.size) queueMicrotask(() => { if (e.touches.length < fingers.size) forget(e.timeStamp); }); }, { passive: true });
  on(window, 'blur', () => forget(performance.now())); on(document, 'visibilitychange', () => { if (document.hidden) forget(performance.now()); });
  // Safari enlarges the whole page by its own gesture.
  on(document, 'gesturestart', (e: globalThis.Event) => e.preventDefault(), { passive: false });
  // A held pointer points at the middle of the picture.
  on(document, 'pointerlockchange', () => { if (!locked()) return; skip = 2; const r = el.getBoundingClientRect(); point(performance.now(), r.left + r.width / 2, r.top + r.height / 2); });
  on(el, 'wheel', (e: WheelEvent) => {
    e.preventDefault(); point(e.timeStamp, e.clientX, e.clientY);
    const unit = e.deltaMode === 2 ? el.clientHeight : e.deltaMode === 1 ? parseFloat(getComputedStyle(el).fontSize) || 16 : 1;
    // Shift turns a mouse wheel sideways on some systems: it is still the one wheel.
    const dy = (e.shiftKey && !e.deltaY ? e.deltaX : e.deltaY) * unit, dx = e.shiftKey ? 0 : e.deltaX * unit;
    // A pinch on a trackpad comes as a wheel with Ctrl, in much smaller steps.
    if (dy) say({ at: e.timeStamp, kind: 'step', input: `${e.ctrlKey ? 'pinch' : 'wheel'}:${dy < 0 ? e.ctrlKey ? 'out' : 'up' : e.ctrlKey ? 'in' : 'down'}`, x: Math.abs(dy) * (e.ctrlKey ? 7 : 1) });
    if (!e.ctrlKey && Math.abs(dx) > 2 * Math.abs(dy)) say({ at: e.timeStamp, kind: 'step', input: dx < 0 ? 'wheel:left' : 'wheel:right', x: Math.abs(dx) });
  }, { passive: false });
  const doubleMs = () => listenPointer.doubleMs;
  return () => { for (const f of off) f(); };
}
/** Longest time between two taps, set from the profile. */
listenPointer.doubleMs = 400;

export function listenKeys(o: Options): () => void {
  const { hands, layout } = o, held = new Set<string>();
  const down = (e: KeyboardEvent) => {
    layout.learn(e);
    const t = writes(e.target), input = keyInput(e.code);
    if (e.isComposing || !e.code) return;
    if (t === 'text' || (t === 'dial' && !(e.ctrlKey || e.metaKey || e.shiftKey))) return;
    // Space and Enter press the button that has the focus; only Tab gives it one.
    if (e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter')) return;
    if (hands.uses(input, o.context()) || hands.grab) e.preventDefault();
    if (e.repeat || held.has(e.code)) return;
    const first = ![...held].some(c => keyInput(c) === input); held.add(e.code);
    // A key that was down before the page had the focus, or whose letting go was never told.
    if (first) { for (const [m, on] of [['Shift', e.shiftKey], ['Alt', e.altKey], ['Mod', e.ctrlKey || e.metaKey]] as const) if (!on && input !== m && [...held].some(c => keyInput(c) === m)) { for (const c of [...held]) if (keyInput(c) === m) held.delete(c); hands.say({ at: e.timeStamp, kind: 'up', input: m }); } hands.say({ at: e.timeStamp, kind: 'down', input }); }
  };
  const up = (e: KeyboardEvent) => {
    if (!held.delete(e.code)) return; const input = keyInput(e.code);
    if (![...held].some(c => keyInput(c) === input)) hands.say({ at: e.timeStamp, kind: 'up', input });
    // While the command key is down, other keys never tell that they are let go.
    if (input === 'Mod') for (const c of [...held]) held.delete(c);
  };
  const gone = () => { held.clear(); hands.say({ at: performance.now(), kind: 'gone' }); }, hidden = () => { if (document.hidden) gone(); };
  addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('blur', gone); document.addEventListener('visibilitychange', hidden);
  const board = (navigator as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard;
  board?.getLayoutMap?.().then(m => { for (const [code, letter] of m) layout.tell(code, letter); }).catch(() => undefined);
  return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', gone); document.removeEventListener('visibilitychange', hidden); };
}
