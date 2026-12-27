/**
 * The interface on the page: one small canvas enlarged by a whole number, and over it plain buttons and fields that cannot be seen, for
 * fingers, the Tab key and screen readers. It draws when something changed and does nothing otherwise.
 */
import { logMessage } from '../../core/messages';
import { Fine } from './fine';
import { Dots, EDGE } from './screen';
import { fieldKey } from '../field/keys';
import { paint, type Laid, type Zone } from './paint';
import { formOf, grown, type Hold } from '../signs/form';
import { HOLD_MS, SLOP, listenKeys } from '../controls/browser';
import type { Pads } from '../controls/pads';
import type { Digicam } from '../camera/digicam';
import { heard } from '../../core/spawn';
/** Screen pixels a dot is wide: 2 points on a window of 1440 by 900, whole on every screen. */
export function dotSize(width: number, height: number, ratio: number, size = 0): number {
  const points = Math.min(4, Math.max(1.5, Math.min(width / 1440, height / 900) * 2)) * [1, 1.25, 1.5][size]!;
  return Math.max(1, Math.round(points * ratio));
}

export class Glass {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!; private readonly fine = new Fine(this.canvas);
  private layer = document.createElement('div');
  /** Under the buttons: keeps what begins between them from the scene. */ private ground = document.createElement('div');
  private voice = document.createElement('div');
  private dots = new Dots(1, 1);
  private laid: Laid = { zones: [], areas: [], list: null, said: '' };
  private made = new Map<string, HTMLElement>();
  private each = 1;
  private asked = 0;
  private timer = 0;
  private pads: Pads | null = null;
  private padsAsked = false;
  private edges = document.createElement('div');
  private readonly coarse = matchMedia('(pointer: coarse)');
  /** ms spent on the last drawing, for the tests. */
  spent = 0;
  count = 0;

  constructor(readonly root: HTMLElement, readonly scene: HTMLCanvasElement, readonly m: Digicam) {
    this.canvas.id = 'interface'; this.canvas.setAttribute('aria-hidden', 'true');
    this.layer.id = 'hands'; this.ground.id = 'catch'; this.voice.className = 'voice'; this.voice.setAttribute('role', 'status'); this.voice.ariaLive = 'polite';
    this.edges.id = 'edges'; root.append(this.edges, this.canvas, this.ground, this.layer, this.voice);
    if (this.coarse.matches && !matchMedia('(any-pointer: fine)').matches) m.hands.device = 'touch';
    this.coarse.addEventListener?.('change', () => this.resize());
    m.out.buzz = ms => { try { navigator.vibrate?.(ms); } catch (e) { logMessage('No vibration: ' + String(e), 'error'); } };
    m.out.shake = (strength, ms) => { this.pads?.shake(strength, ms); };
    m.onTouch = () => { if (performance.now() - this.led > 100) this.ask(); };
    this.listen();
    this.resize();
    Object.assign(globalThis, { almagestWords: () => this.words() });
  }
  /** What is written on the interface now, each with its middle on the screen: drawn once more with the writing kept. */
  words() {
    const written: NonNullable<Dots['written']> = [];
    this.dots.written = written; this.draw(); this.dots.written = undefined;
    return written.filter(w => w.text.trim()).map(w => ({ text: w.text, at: [Math.round(w.x * this.each), Math.round(w.y * this.each)] }));
  }
  /** Something changed: draw before the next picture. */
  ask() { if (!this.asked) this.asked = requestAnimationFrame(now => {
    this.asked = 0;
    // The engine asks for the hands with each of its pictures; without it they are read here.
    const alone = now - this.led > 100;
    if (alone) this.pump(now);
    this.draw();
    if (alone && !this.m.hands.idle) this.ask();
  }); }
  private holds(W: number, H: number): Hold {
    const c = getComputedStyle(this.edges), dots = (v: string) => Math.ceil((parseFloat(v) || 0) / this.each), room = Math.ceil(44 / this.each), finger = this.coarse.matches || this.m.hands.device === 'touch' ? room : 0, v = visualViewport;
    const up = v && v.scale < 1.01 && document.activeElement instanceof HTMLInputElement ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0, keys = up > 80;
    return { finger: finger || (formOf(W, H) === 'wide' ? 0 : room), inset: { l: dots(c.paddingLeft), t: dots(c.paddingTop), r: dots(c.paddingRight), b: keys ? Math.ceil(up / this.each) : dots(c.paddingBottom) }, side: this.m.settings.hand ? 'left' : 'right', keys };
  }
  resize() {
    const w = innerWidth, h = innerHeight, ratio = devicePixelRatio || 1, px = dotSize(w, h, ratio, this.m.settings.size);
    this.each = px / ratio;
    const W = Math.max(1, Math.ceil(w * ratio / px)), H = Math.max(1, Math.ceil(h * ratio / px));
    if (W !== this.dots.w || H !== this.dots.h) { this.dots = new Dots(W, H); this.canvas.width = W; this.canvas.height = H; this.before = null; }
    this.dots.spanW = w / this.each; this.dots.spanH = h / this.each;
    this.canvas.style.width = W * this.each + 'px'; this.canvas.style.height = H * this.each + 'px';
    this.sizeKey = this.m.settings.size;
    this.m.touch(); this.ask();
  }
  /** The window in dots, and points a dot is wide. */
  grid() { return { W: this.dots.w, H: this.dots.h, each: this.each }; }
  private sizeKey = 0;
  private before: [number, number] | null = null;
  draw() {
    const start = performance.now(), m = this.m, next = m.tick();
    clearTimeout(this.timer);
    if (next < Infinity) this.timer = window.setTimeout(() => this.ask(), Math.max(4, next));
    if (this.sizeKey !== m.settings.size) this.resize();
    m.hold = this.holds(this.dots.w, this.dots.h);
    this.dots.glow = m.settings.effect ? .6 : 0;
    this.laid = paint(this.dots, m);
    if (m.hold.finger && formOf(this.dots.w, this.dots.h, m.hold.finger) === 'wide') this.laid.zones = grown(this.laid.zones, m.hold.finger);
    this.show(this.dots.span());
    this.place();
    if (this.voice.textContent !== this.laid.said) this.voice.textContent = this.laid.said;
    this.spent = performance.now() - start; this.count++;
  }
  private show(span: [number, number] | null) {
    const { w, h, data, insets } = this.dots, was = this.before, a = Math.min(span?.[0] ?? h, was?.[0] ?? h), b = Math.max(span?.[1] ?? 0, was?.[1] ?? 0);
    if (b <= a) return;
    let bytes: Uint32Array<ArrayBuffer> = data;
    if (this.m.settings.effect) bytes = this.old(a, b);
    this.ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer), w, h), 0, 0, 0, a, w, b - a);
    this.ctx.imageSmoothingEnabled = true;
    this.fine.show(insets, this.each);
    for (const i of insets) { if (i.fine) continue; const s = i.image as HTMLCanvasElement, p = i.part ?? 1; if (p < 1) { const h = Math.round(i.h * p); if (h) this.ctx.drawImage(s, 0, 0, s.width, s.height * h / i.h, i.x, i.y, i.w, h); } else this.ctx.drawImage(s, i.x, i.y, i.w, i.h); }
    this.before = span;
  }
  private worn = new Uint32Array(0);
  /** The look of an old screen. Light: every other row a little darker. Strong: also the colours a dot apart. */
  private old(a: number, b: number): Uint32Array<ArrayBuffer> {
    const { w, data } = this.dots, strong = this.m.settings.effect === 2;
    if (this.worn.length !== data.length) this.worn = new Uint32Array(data.length);
    const out = this.worn as Uint32Array<ArrayBuffer>, dark = strong ? .74 : .92;
    for (let y = a; y < b; y++) for (let i = y * w, end = i + w; i < end; i++) {
      let c = data[i]!;
      if (strong && (c >>> 24 < 200 || c === EDGE)) { const l = data[i - 1]!, r = data[i + 1]!; if (l >>> 24 > 200 && (l & 255) > 90) c = (0xb0000000 | (l & 0xffff00)) >>> 0; else if (r >>> 24 > 200 && (r & 255) > 90) c = (0xb0000000 | (r & 0xff)) >>> 0; }
      if (y & 1 && c >>> 24 > 200 && c !== EDGE) c = ((c & 0xff000000) | (Math.round(((c >> 16) & 255) * dark) << 16) | (Math.round(((c >> 8) & 255) * dark) << 8) | Math.round((c & 255) * dark)) >>> 0;
      out[i] = c;
    }
    return out;
  }

  // ---------------------------------------------------------------- the buttons that cannot be seen

  private place() {
    const { areas } = this.laid, s = this.each;
    while (this.ground.children.length > areas.length) this.ground.children[areas.length]!.remove();
    areas.forEach((a, i) => {
      if (!this.ground.children[i]) this.ground.append(this.catcher());
      const e = this.ground.children[i] as HTMLElement, css = `left:${a.x * s}px;top:${a.y * s}px;width:${a.w * s}px;height:${a.h * s}px`;
      if (e.dataset.at !== css) { e.dataset.at = css; e.style.cssText = css; }
    });
    const seen = new Set<string>();
    let at: Element | null = this.layer.firstElementChild;
    for (const z of this.laid.zones) {
      if (seen.has(z.id)) continue;
      seen.add(z.id);
      let b = this.made.get(z.id);
      if (!b) { b = z.field ? this.field(z) : this.button(z); this.made.set(z.id, b); }
      if (b !== at) this.layer.insertBefore(b, at); else at = at.nextElementSibling;
      const s = this.each, css = `translate(${z.x * s}px,${z.y * s}px)`;
      if (b.style.transform !== css) b.style.transform = css;
      const w = z.w * s + 'px', h = z.h * s + 'px';
      if (b.style.width !== w) b.style.width = w; if (b.style.height !== h) b.style.height = h;
      if (b.ariaLabel !== z.label) b.ariaLabel = z.label;
      const on = z.on === undefined ? null : String(z.on); if (b.ariaPressed !== on && !z.field) b.ariaPressed = on;
      if (z.field) { const i = b as HTMLInputElement; if (i.value !== z.field.text) i.value = z.field.text; }
    }
    for (const [id, b] of this.made) if (!seen.has(id)) { this.holding.get(id)?.(); b.remove(); this.made.delete(id); if (b instanceof HTMLInputElement) this.scene.focus({ preventScroll: true }); }
  }
  private readonly holding = new Map<string, () => void>();
  private catcher(): HTMLElement {
    const e = document.createElement('div');
    e.onmousedown = x => x.preventDefault();
    e.oncontextmenu = x => x.preventDefault();
    e.onpointerdown = x => { e.setPointerCapture(x.pointerId); this.m.hands.use(x.pointerType === 'touch' ? 'touch' : 'mouse'); this.ask(); };
    return e;
  }
  private zone(id: string) { return this.laid.zones.find(z => z.id === id); }
  private button(z: Zone): HTMLElement {
    const b = document.createElement('button'), id = z.id;
    b.type = 'button'; b.dataset.id = id;
    let last = 0, again = 0, rested = 0, from: DOMRect | null = null;
    let hold: { u: number; v: number; x: number; y: number; open: boolean; x0: number; y0: number } | null = null, letGo: Zone['hold'];
    const slide = (e: PointerEvent, more: boolean) => { const r = from!, z = this.zone(id), at = (v: number) => z?.loose ? v : Math.min(1, Math.max(0, v)); z?.slide?.(at(hold ? hold.u : (e.clientX - r.left) / r.width), at(hold ? hold.v : (e.clientY - r.top) / r.height), more); this.ask(); };
    const follow = (e: PointerEvent) => {
      const r = from!, h = hold!, loose = this.zone(id)?.loose, off = r.width > r.height ? Math.max(r.top - e.clientY, e.clientY - r.bottom) : Math.max(r.left - e.clientX, e.clientX - r.right), fine = loose ? 1 : 1 / (1 + Math.max(0, off - 24) / 24), end = (v: number) => loose ? v : Math.min(1, Math.max(0, v));
      h.u = end(h.u + (e.clientX - h.x) / r.width * fine); h.v = end(h.v + (e.clientY - h.y) / r.height * fine); h.x = e.clientX; h.y = e.clientY;
    };
    const free = (at = performance.now()) => { const f = letGo; letGo = undefined; if (!f) return; this.holding.delete(id); f(false, at); this.ask(); };
    const stop = (at?: number) => { clearTimeout(again); clearTimeout(rested); again = 0; if (from && !hold?.open) { this.zone(id)?.done?.(); this.ask(); } from = null; hold = null; free(at); };
    // Only the Tab key gives it the focus.
    b.onmousedown = e => e.preventDefault();
    b.onpointerdown = e => {
      if (e.button) return;
      this.m.hands.use(e.pointerType === 'touch' ? 'touch' : 'mouse'); this.m.out.sound('down');
      const now = this.zone(id), finger = e.pointerType === 'touch'; this.pushed = false;
      if (now?.hold) { b.setPointerCapture(e.pointerId); letGo = now.hold; this.holding.set(id, free); now.hold(true, e.timeStamp); this.ask(); return; }
      if (now?.slide) {
        from = b.getBoundingClientRect(); b.setPointerCapture(e.pointerId);
        if (finger) hold = { u: (e.clientX - from.left) / from.width, v: (e.clientY - from.top) / from.height, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, open: !!now.now };
        if (!hold?.open) { slide(e, false); }
        return;
      }
      if (now?.again) { last = performance.now(); const more = () => { this.zone(id)?.act(); this.ask(); again = window.setTimeout(more, 70); }; now.act(); this.ask(); again = window.setTimeout(more, 380); }
      if (finger && now?.held) rested = window.setTimeout(() => { this.pushed = true; this.zone(id)?.held?.(); this.m.out.buzz?.(12); this.ask(); }, HOLD_MS);
    };
    const share = (e: MouseEvent): [number, number] => { const r = b.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    b.onpointermove = e => {
      if (hold?.open) {
        const dx = e.clientX - hold.x0, dy = e.clientY - hold.y0; if (Math.hypot(dx, dy) < SLOP) return;
        const n = this.zone(id)?.now; if (n) { hold.u = n[0] ?? hold.u; hold.v = n[1] ?? hold.v; } hold.x = e.clientX; hold.y = e.clientY; hold.open = false; slide(e, false); return;
      }
      if (from) { if (hold) follow(e); slide(e, true); return; }
      if (e.pointerType !== 'touch') { const over = this.zone(id)?.over; if (over) { over(...share(e)); this.ask(); } }
    };
    b.onpointerup = e => { if (hold?.open) { hold.open = false; slide(e, false); } stop(e.timeStamp); this.m.out.sound('up'); };
    b.addEventListener('pointercancel', e => { stop(e.timeStamp); });
    b.onpointercancel = b.onlostpointercapture = b.onpointerleave = e => { if (!from) stop(e.timeStamp); const over = this.zone(id)?.over; if (over) { over(null); this.ask(); } };
    b.onclick = e => { if (this.zone(id)?.slide || e.detail && this.zone(id)?.hold) return; if (e.detail && this.pushed) { this.pushed = false; return; } const at = this.zone(id)?.at; if (at && e.detail) { at(...share(e), this.m.hands.device === 'touch'); this.ask(); return; } if (e.detail && performance.now() - last < 1e4 && last) { last = 0; return; } this.zone(id)?.act(); this.ask(); };
    return b;
  }
  private field(z: Zone): HTMLElement {
    const i = document.createElement('input');
    i.type = 'text'; i.dataset.id = z.id; i.autocomplete = 'off'; i.spellcheck = false; i.enterKeyHint = 'go'; i.setAttribute('autocapitalize', 'off');
    if (z.id.startsWith('type-')) i.inputMode = 'decimal';
    i.value = z.field!.text;
    i.oninput = () => { this.m.typed(i.value); this.ask(); };
    queueMicrotask(() => { i.focus({ preventScroll: true }); if (z.id.startsWith('type-') && z.field!.text.length > 1) i.select(); });
    return i;
  }

  private listen() {
    const m = this.m, scene = this.scene, h = m.hands;
    scene.tabIndex = -1;
    listenKeys({ hands: h, layout: m.layout, context: () => m.context() });
    addEventListener('keydown', e => {
      if (e.target instanceof HTMLInputElement) this.inField(e);
      else if (/^(Digit|Numpad)\d$/.test(e.code) && !e.metaKey && !e.ctrlKey && !e.altKey && !h.grab && !(m.profile.set && h.uses(e.code, m.context()))) m.digit(e.code.slice(-1));
      else if (/^[-.,]$/.test(e.key) && m.page && !e.metaKey && !e.ctrlKey && !h.grab) m.digit(e.key);
      if (!e.repeat && !/^(Shift|Control|Alt|Meta)/.test(e.key)) m.out.sound('down');
      this.ask();
    });
    addEventListener('keyup', () => this.ask());
    addEventListener('resize', () => this.resize());
    visualViewport?.addEventListener('resize', () => { m.touch(); this.ask(); }); visualViewport?.addEventListener('scroll', () => { if (scrollX || scrollY) scrollTo(0, 0); });
    let rolled = 0;
    this.root.addEventListener('wheel', e => {
      const l = this.laid.list, x = e.clientX / this.each, y = e.clientY / this.each, delta = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1), inside = (b: { x: number; y: number; w: number; h: number }) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h, turned = this.laid.zones.find(z => z.turn && inside(z));
      this.ask();
      if ((m.page || m.console.open) && l && inside(l)) {
        rolled += delta; const n = Math.trunc(rolled / 28); rolled -= n * 28;
        for (let i = 0; i < Math.min(12, Math.abs(n)); i++) if (this.laid.scroll) this.laid.scroll(Math.sign(n)); else m.move(Math.sign(n));
      } else if (turned) turned.turn!(delta);
      else if (e.target === scene) return;
      e.preventDefault(); e.stopPropagation();
    }, { passive: false, capture: true });
    addEventListener('gamepadconnected', () => { if (!this.padding) this.padTurn(); });
  }
  /** A field keeps its letters; what walks the list or ends the typing goes on. */
  private inField(e: KeyboardEvent) {
    if (e.isComposing) return;
    if (this.m.console.open && (e.code === 'PageUp' || e.code === 'PageDown')) {
      e.preventDefault();
      this.m.console.scrollBy(e.code === 'PageUp' ? 8 : -8);
      return;
    }
    const id = fieldKey(e.code, !(e.target as HTMLInputElement | null)?.value);
    if (id) { e.preventDefault(); this.m.act(id, e.repeat); }
  }
  private askPads() {
    if (this.padsAsked) return; this.padsAsked = true; const m = this.m;
    heard(import('../controls/pads').then(({ Pads, identify }) => {
      const pads = this.pads = new Pads(e => m.hands.say(e), () => m.profile.pads);
      pads.onChange = (what, p) => {
        const last = pads.latest; m.family = last ? identify(last.id).family : 'plain';
        m.tell(what === 'came' ? p.name : 'Controller gone', what === 'came' ? 'white' : 'amber'); this.ask();
      };
      this.padTurn();
    }), 'The controller did not start');
  }
  private padding = false;
  /** Pads tell nothing by themselves: looked at with each picture, while there is one. */
  private padTurn = () => {
    const list = navigator.getGamepads?.() ?? [], m = this.m; this.padding = list.some(Boolean);
    if (!this.padding && !this.pads?.count) return;
    const pads = this.pads; if (!pads) { this.askPads(); return; }
    pads.read(list, performance.now());
    if (!m.hands.idle) this.ask();
    requestAnimationFrame(this.padTurn);
  };

  /** When the engine last asked. */ private led = -1e9;
  private lastArrow = { id: '' as string, step: -99 };
  private pushed = false;
  private pump(now: number) {
    const m = this.m, h = m.hands;
    h.frame(now, said => {
      if (!m.outside) {
        if (said.struck.includes('back')) m.act('back');
        return;
      }
      for (const id of said.struck) {
        const gap = h.step - this.lastArrow.step, again = this.lastArrow.id === id && (gap === 11 || gap === 48); this.lastArrow = { id, step: h.step };
        if (h.device === 'pad' && !again) m.out.sound('down');
        m.act(id, again);
      }
    });
  }

  read(now: number) {
    this.led = now;
    this.pump(now);
  }
}
