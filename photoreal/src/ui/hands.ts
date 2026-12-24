/**
 * The interface on the page: one small canvas enlarged by a whole number, and over it plain buttons and fields that cannot be seen, for
 * fingers, the Tab key and screen readers. It draws when something changed and does nothing otherwise.
 */
import { Dots } from './screen';
import { paint, type Laid, type Zone } from './paint';
import type { Digicam, Dir } from './digicam';
import type { ActionId } from './actions';
import type { FlyInputState } from '../rosse-core/camera';
import { Pads } from './pads';

/** Screen pixels a dot is wide: 2 points on a window of 1440 by 900, whole on every screen. */
export function dotSize(width: number, height: number, ratio: number, size = 0): number {
  const points = Math.min(4, Math.max(1.5, Math.min(width / 1440, height / 900) * 2)) * [1, 1.25, 1.5][size]!;
  return Math.max(1, Math.round(points * ratio));
}

export class Hands {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private layer = document.createElement('div');
  private voice = document.createElement('div');
  private dots = new Dots(1, 1);
  private laid: Laid = { zones: [], list: null, said: '' };
  private made = new Map<string, HTMLElement>();
  private each = 1;
  private drawn = -1;
  private asked = 0;
  private timer = 0;
  readonly held = new Set<ActionId>();
  private tabbing = false;
  private pads: Pads;
  /** ms spent on the last drawing, for the tests. */
  spent = 0;
  count = 0;

  constructor(readonly root: HTMLElement, readonly scene: HTMLCanvasElement, readonly m: Digicam) {
    this.canvas.id = 'interface'; this.canvas.setAttribute('aria-hidden', 'true');
    this.layer.id = 'hands'; this.voice.className = 'voice'; this.voice.setAttribute('role', 'status'); this.voice.ariaLive = 'polite';
    root.append(this.canvas, this.layer, this.voice);
    this.pads = new Pads(m);
    this.listen();
    this.resize();
  }
  /** Something changed: draw before the next picture. */
  ask() { if (!this.asked) this.asked = requestAnimationFrame(() => { this.asked = 0; this.draw(); }); }
  /** Called with every picture of the engine. `moved`: the eye did. */
  follow(moved: boolean) {
    const m = this.m, e = m.engine;
    if (m.rev !== this.drawn || moved && (m.awake || e?.moving || e?.mapped || m.measure || m.settings.marks && !m.hidden && m.mode === 'fly')) this.draw();
  }
  resize() {
    const w = innerWidth, h = innerHeight, ratio = devicePixelRatio || 1, px = dotSize(w, h, ratio, this.m.settings.size);
    this.each = px / ratio;
    const W = Math.max(1, Math.ceil(w * ratio / px)), H = Math.max(1, Math.ceil(h * ratio / px));
    if (W !== this.dots.w || H !== this.dots.h) { this.dots = new Dots(W, H); this.canvas.width = W; this.canvas.height = H; this.before = null; }
    this.canvas.style.width = W * this.each + 'px'; this.canvas.style.height = H * this.each + 'px';
    this.sizeKey = this.m.settings.size;
    this.m.touch(); this.ask();
  }
  private sizeKey = 0;
  private before: [number, number] | null = null;
  draw() {
    const start = performance.now(), m = this.m, next = m.tick();
    clearTimeout(this.timer);
    if (next < Infinity) this.timer = window.setTimeout(() => this.ask(), Math.max(4, next));
    if (this.sizeKey !== m.settings.size) this.resize();
    this.drawn = m.rev;
    this.laid = paint(this.dots, m);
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
    for (const i of insets) this.ctx.drawImage(i.image, i.x, i.y, i.w, i.h);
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
      if (strong && c >>> 24 < 200) { const l = data[i - 1]!, r = data[i + 1]!; if (l >>> 24 > 200 && (l & 255) > 90) c = (0xb0000000 | (l & 0xffff00)) >>> 0; else if (r >>> 24 > 200 && (r & 255) > 90) c = (0xb0000000 | (r & 0xff)) >>> 0; }
      if (y & 1 && c >>> 24 > 200) c = ((c & 0xff000000) | (Math.round(((c >> 16) & 255) * dark) << 16) | (Math.round(((c >> 8) & 255) * dark) << 8) | Math.round((c & 255) * dark)) >>> 0;
      out[i] = c;
    }
    return out;
  }

  // ---------------------------------------------------------------- the buttons that cannot be seen

  private place() {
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
    for (const [id, b] of this.made) if (!seen.has(id)) { b.remove(); this.made.delete(id); if (b instanceof HTMLInputElement) this.scene.focus({ preventScroll: true }); }
  }
  private zone(id: string) { return this.laid.zones.find(z => z.id === id); }
  private button(z: Zone): HTMLElement {
    const b = document.createElement('button'), id = z.id;
    b.type = 'button'; b.dataset.id = id;
    let last = 0, again = 0, from: DOMRect | null = null;
    const slide = (e: PointerEvent, more: boolean) => { const r = from!; this.zone(id)?.slide?.(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), more); this.ask(); };
    const stop = () => { clearTimeout(again); again = 0; from = null; };
    b.onpointerdown = e => {
      if (e.button) return;
      this.device(e); this.tabbing = false; this.m.out.sound('down');
      const now = this.zone(id);
      if (now?.slide) { from = b.getBoundingClientRect(); b.setPointerCapture(e.pointerId); slide(e, false); return; }
      if (id.startsWith('pad-') && id !== 'pad-set') {
        const dir = id.slice(4) as Dir; last = performance.now();
        const more = () => { this.m.press(dir, true); this.ask(); again = window.setTimeout(more, 110); };
        this.zone(id)?.act(); this.ask(); again = window.setTimeout(more, 420);
      }
    };
    b.onpointermove = e => { if (from) slide(e, true); };
    b.onpointerup = () => { stop(); this.m.out.sound('up'); };
    b.onpointercancel = b.onlostpointercapture = b.onpointerleave = () => { if (!from) stop(); };
    b.onclick = e => { if (this.zone(id)?.slide) return; if (e.detail && performance.now() - last < 1e4 && last) { last = 0; return; } this.zone(id)?.act(); this.ask(); };
    return b;
  }
  private field(z: Zone): HTMLElement {
    const i = document.createElement('input');
    i.type = 'text'; i.dataset.id = z.id; i.autocomplete = 'off'; i.spellcheck = false; i.enterKeyHint = 'go'; i.setAttribute('autocapitalize', 'off');
    if (z.id.startsWith('type-')) i.inputMode = 'decimal';
    i.value = z.field!.text;
    i.oninput = () => { this.m.stirred(); this.m.typed(i.value); this.ask(); };
    queueMicrotask(() => { i.focus({ preventScroll: true }); if (z.id.startsWith('type-') && z.field!.text.length > 1) i.select(); });
    return i;
  }

  // ---------------------------------------------------------------- keys, pointers, fingers

  private device(e: PointerEvent) { this.m.hand = e.pointerType === 'touch' ? 'touch' : 'key'; this.m.stirred(); }
  private point(e: { clientX: number; clientY: number }): [number, number] { const r = this.scene.getBoundingClientRect(), c = this.m.engine?.session.camera; return [(e.clientX - r.left) / Math.max(1, r.width) * (c?.width ?? 1), (e.clientY - r.top) / Math.max(1, r.height) * (c?.height ?? 1)]; }
  private listen() {
    const m = this.m, scene = this.scene;
    scene.tabIndex = -1;
    addEventListener('keydown', e => {
      if (e.key === 'Tab') { this.tabbing = true; m.wake(); this.ask(); return; }
      const field = e.target instanceof HTMLInputElement;
      // Reached with Tab, a button works by itself.
      if (this.tabbing && e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return;
      if (e.code.startsWith('Arrow')) this.tabbing = false;
      const a = field || e.metaKey || e.altKey || m.listen ? undefined : m.bindings.find(e.code, 'key', !!m.page), ours = m.key(e.code, e.repeat, { shift: e.shiftKey, command: e.metaKey || e.ctrlKey && e.code !== 'ControlLeft' && !this.held.has('slow'), alt: e.altKey }, field);
      if (ours && !e.repeat) m.out.sound('down');
      if (ours) e.preventDefault();
      if (a?.held && ours) { this.held.add(a.id); m.cruise = false; }
      this.ask();
    });
    addEventListener('keyup', e => { const a = m.bindings.find(e.code); if (a?.held) this.held.delete(a.id); if (a) for (const h of [...this.held]) if (m.bindings.of(h) === e.code) this.held.delete(h); });
    const drop = () => { this.held.clear(); this.fingers.clear(); this.drag = null; };
    addEventListener('blur', drop);
    document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });
    addEventListener('resize', () => { this.resize(); const c = m.engine?.session.camera; if (c) { c.width = Math.max(256, innerWidth); c.height = Math.max(256, innerHeight); m.engine!.session.markDirty(); } });
    scene.addEventListener('contextmenu', e => e.preventDefault());
    scene.addEventListener('pointerdown', e => this.pointerDown(e));
    addEventListener('pointermove', e => this.pointerMove(e));
    addEventListener('pointerup', e => this.pointerUp(e));
    scene.addEventListener('pointercancel', () => { this.fingers.clear(); this.drag = null; });
    scene.addEventListener('dblclick', e => { if (m.page || m.measure || m.engine?.mapped || m.running) return; m.engine?.centre(...this.point(e)); this.ask(); });
    const wheel = (e: WheelEvent) => { e.preventDefault(); this.turned(e); };
    scene.addEventListener('wheel', wheel, { passive: false }); this.layer.addEventListener('wheel', wheel, { passive: false });
    document.addEventListener('pointerlockchange', () => { m.touch(); this.ask(); });
    addEventListener('gamepadconnected', () => { this.pads.on = true; m.tell('Controller'); this.padTurn(); });
    addEventListener('gamepaddisconnected', () => { this.pads.leave(); });
  }
  private padTurn = () => { if (!this.pads.on) return; if (this.pads.poll()) this.ask(); requestAnimationFrame(this.padTurn); };
  private drag: { x: number; y: number; far: number; button: number; shift: boolean } | null = null;
  private fingers = new Map<number, [number, number]>();
  private pinch: { apart: number; x: number; y: number } | null = null;
  private spread() { const [a, b] = [...this.fingers.values()] as [[number, number], [number, number]]; return { apart: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; }
  private pointerDown(e: PointerEvent) {
    this.device(e); this.tabbing = false;
    if (document.activeElement instanceof HTMLElement && document.activeElement !== this.scene) document.activeElement.blur();
    if (e.pointerType === 'touch') { this.fingers.set(e.pointerId, [e.clientX, e.clientY]); if (this.fingers.size === 2) this.pinch = this.spread(); }
    this.drag = { x: e.clientX, y: e.clientY, far: this.fingers.size > 1 ? 99 : 0, button: e.button, shift: e.shiftKey };
    this.ask();
  }
  private pointerMove(e: PointerEvent) {
    const m = this.m, eng = m.engine, s = m.settings;
    if (!eng || m.running) return;
    if (this.fingers.has(e.pointerId)) {
      this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.fingers.size >= 2 && this.pinch) {
        const n = this.spread(), by = Math.log(n.apart / this.pinch.apart);
        if (eng.mode === 'orbit') { eng.approach(by, this.point({ clientX: n.x, clientY: n.y })); if (!eng.system) eng.look(n.x - this.pinch.x, n.y - this.pinch.y, true); } else eng.zoom(by);
        this.pinch = n; m.touch(); this.ask(); return;
      }
    }
    if (m.measure && !this.drag) { m.measure.at = this.point(e); m.touch(); this.ask(); return; }
    const locked = document.pointerLockElement === this.scene;
    if (!locked && !this.drag) return;
    // A warped cursor sends one long step: never more than 140 points at once.
    const cut = (v: number) => Math.min(140, Math.max(-140, v)), dx = cut(locked ? e.movementX : e.clientX - this.drag!.x), dy = cut(locked ? e.movementY : e.clientY - this.drag!.y);
    if (this.drag) { this.drag.far += Math.abs(dx) + Math.abs(dy); this.drag.x = e.clientX; this.drag.y = e.clientY; }
    if (this.drag && this.drag.far < 4) return;
    const turn = eng.mode === 'orbit' ? 1 : s.turning;
    eng.look(dx * turn, dy * turn * (s.invert && eng.mode !== 'orbit' ? -1 : 1), !!this.drag && (this.drag.shift || this.drag.button > 0));
    m.stirred();
    if (m.awake) { m.touch(); this.ask(); }
  }
  private pointerUp(e: PointerEvent) {
    const touch = this.fingers.delete(e.pointerId), d = this.drag;
    this.pinch = this.fingers.size >= 2 ? this.spread() : null;
    const rest = [...this.fingers.values()][0];
    this.drag = rest ? { x: rest[0], y: rest[1], far: 99, button: 0, shift: false } : null;
    if (!d || rest || d.far >= (touch ? 10 : 4) || d.button || e.target !== this.scene || this.m.running) return;
    const m = this.m;
    if (m.measure || m.engine?.mapped) m.point(this.point(e));
    else if (!m.awake || m.hidden) m.wake();
    else if (m.page || m.looking) m.esc();
    this.ask();
  }
  private rolled = 0;
  private turned(e: WheelEvent) {
    const m = this.m, eng = m.engine;
    if (!eng || m.running) return;
    const delta = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1), l = this.laid.list, x = e.clientX / this.each, y = e.clientY / this.each;
    m.stirred();
    if (m.page && l && x >= l.x && x < l.x + l.w && y >= l.y && y < l.y + l.h) {
      this.rolled += delta;
      const n = Math.trunc(this.rolled / 28);
      if (n) { this.rolled -= n * 28; for (let i = 0; i < Math.min(12, Math.abs(n)); i++) m.scroll(Math.sign(n)); }
    } else if (e.altKey) eng.zoom(-delta * .00145);
    else if (e.ctrlKey && eng.mode !== 'orbit') eng.zoom(-delta * .01);
    else if (m.mode === 'light' && m.awake && !m.page && this.laid.zones.some(z => z.id === 'gauge' && x >= z.x - 60 && x < z.x + z.w && y >= z.y && y < z.y + z.h)) eng.sweep(-delta * .0008);
    else eng.approach(-delta * (e.ctrlKey ? .01 : .00145), this.point(e));
    if (m.awake) m.touch();
    this.ask();
  }
  /** What is held on the keys and the pad, for this picture. */
  read(): FlyInputState & { fast: boolean; slow: boolean } {
    const on = (a: ActionId) => this.held.has(a) || this.pads.held.has(a) ? 1 : 0, p = this.pads, k = this.m.cruise ? 1 : 0, cut = (v: number) => Math.min(1, Math.max(-1, v));
    if (p.look[0] || p.look[1]) { const e = this.m.engine!, s = this.m.settings, n = (e.mode === 'orbit' ? 6 : 14) * s.turning; e.look(p.look[0] * n, p.look[1] * n * (s.invert ? -1 : 1)); }
    return { forward: cut(on('forward') - on('back') - p.move[1] + k), right: cut(on('right') - on('left') + p.move[0]), up: on('rise') - on('sink'), roll: on('rollRight') - on('rollLeft'), yawDeltaRad: 0, pitchDeltaRad: 0, fast: !!on('fast'), slow: !!on('slow') };
  }
}
