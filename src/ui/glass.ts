/**
 * The interface on the page: one small canvas enlarged by a whole number, and over it plain buttons and fields that cannot be seen, for
 * fingers, the Tab key and screen readers. It draws when something changed and does nothing otherwise.
 */
import { Fine } from './fine';
import { Dots, EDGE } from './screen';
import { fieldKey } from './field-keys';
import { modeAt, paint, type Laid, type Zone } from './paint';
import { formOf, grown, sheetTop, type Hold } from './form';
import type { SheetHand } from './sheet';
import { MODES, type Digicam, type Dir } from './digicam';
import type { ActionId } from './controls/actions';
import { pair, type Said } from './controls/hands';
import type { AutoSize } from './auto-size';
import { HOLD_MS, SLOP, listenKeys, listenPointer } from './controls/browser';
import type { Pads } from './controls/pads';
import type { Move, Pilot } from './controls/pilot';

/** Screen pixels a dot is wide: 2 points on a window of 1440 by 900, whole on every screen. */
export function dotSize(width: number, height: number, ratio: number, size = 0): number {
  const points = Math.min(4, Math.max(1.5, Math.min(width / 1440, height / 900) * 2)) * [1, 1.25, 1.5][size]!;
  return Math.max(1, Math.round(points * ratio));
}

/** Radians the engine's own drag turns for a pixel. */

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
  private drawn = -1;
  private asked = 0;
  private timer = 0;
  private pads: Pads | null = null;
  private padsAsked = false;
  /** Measures the edges the system keeps. */ private edges = document.createElement('div');
  private dragger: SheetHand | null = null;
  /** The finger that drags a sheet comes with the engine. */
  private get sheet(): SheetHand | null { const e = this.m.engine; return this.dragger ??= e ? new e.lays.SheetHand(this.m, () => this.laid, () => this.each, () => this.ask()) : null; }
  private readonly coarse = matchMedia('(pointer: coarse)');
  /** ms spent on the last drawing, for the tests. */
  spent = 0;
  count = 0;

  constructor(readonly root: HTMLElement, readonly scene: HTMLCanvasElement, readonly m: Digicam) {
    this.canvas.id = 'interface'; this.canvas.setAttribute('aria-hidden', 'true');
    this.layer.id = 'hands'; this.ground.id = 'catch'; this.voice.className = 'voice'; this.voice.setAttribute('role', 'status'); this.voice.ariaLive = 'polite';
    this.edges.id = 'edges'; root.append(this.edges, this.canvas, this.ground, this.layer, this.voice);
    // A device without a mouse is held in the hand from the start.
    if (this.coarse.matches && !matchMedia('(any-pointer: fine)').matches) m.hands.device = 'touch';
    this.coarse.addEventListener?.('change', () => this.resize());
    m.out.buzz = ms => { try { navigator.vibrate?.(ms); } catch { /* not here */ } };
    m.out.shake = (strength, ms) => { this.pads?.shake(strength, ms); };
    m.out.learnPad = () => { m.heard(import('./controls/pads').then(({ Learn }) => { m.learn = new Learn(); m.touch(); }), 'The controller could not be set up'); };
    // The engine's loop sleeps when nothing moves; then whatever changes here asks for its own drawing.
    m.onTouch = () => { if (performance.now() - this.led > 100) this.ask(); };
    this.listen();
    this.resize();
  }
  /** Something changed: draw before the next picture. */
  ask() { if (!this.asked) this.asked = requestAnimationFrame(now => {
    this.asked = 0;
    // The engine asks for the hands with each of its pictures; without it they are read here.
    const alone = now - this.led > 100;
    if (alone) { this.pump(now); if (!this.m.hands.idle) this.m.engine?.session.onWake?.(); }
    this.draw();
    if (alone && !this.m.hands.idle) this.ask();
  }); }
  /** Called with every picture of the engine. `moved`: the eye did. */
  follow(moved: boolean) {
    const m = this.m, e = m.engine;
    if (m.rev !== this.drawn || moved && (m.awake || e?.moving || e?.mapped || m.measure || m.settings.marks && !m.hidden && m.mode === 'fly')) this.draw();
  }
  /** The engine's picture in dots of its own: the window's size by the resolution chosen. */
  pictureSize(): [number, number] { const { dots } = this.m.settings, k = dots < 0 ? this.auto?.now.picture ?? 1 : dots || devicePixelRatio || 1; return [Math.max(256, Math.round(innerWidth * k)), Math.max(256, Math.round(innerHeight * k))]; }
  private share(s: { renderer: { marchShare: number } }) { const dots = this.auto?.now; s.renderer.marchShare = dots && this.m.settings.dots < 0 ? dots.march / dots.picture : 1; }
  private fitPicture() {
    const s = this.m.engine?.session, at = this.m.measure?.at; if (!s) return;
    const c = s.camera, was = [c.width, c.height] as const; [c.width, c.height] = this.pictureSize(); this.share(s);
    if (at) this.m.measure!.at = [at[0] * c.width / was[0], at[1] * c.height / was[1]];
    (this.m.engine as { fitMap?: () => void } | null)?.fitMap?.();
    s.markDirty();
  }
  /** A phone or tablet ends a page that holds much: there one dot a point, until more has been tried on one. */
  auto: AutoSize | null = null;
  private standing: (() => void) | null = null;
  /** Once a frame, after the drawing: whether the picture gets another size (auto-size.ts). `free`: it may be exchanged now. */
  suit(now: number, pose: string, drew: boolean, whole: boolean, free: boolean) {
    const fixed = this.m.settings.dots >= 0, s = this.m.engine?.session;
    if (s) this.share(s);
    // The kept picture goes when the new one is whole, and at once when the eye moves on.
    if (this.standing && (whole || fixed || pose !== this.pose)) { if (!whole) this.m.out.drop?.(); this.standing(); this.standing = null; }
    if (fixed) return;
    const to = this.auto?.step(now, pose, drew, whole, free && !this.standing);
    if (!to) return;
    this.pose = pose;
    if (!to.stand || !this.m.out.hold) { this.fitPicture(); return; }
    this.m.out.hold(() => { this.fitPicture(); return new Promise<void>(done => { this.standing = done; }); });
  }
  private pose = '';
  /** What the hand needs, in dots: room for a finger, the edges of the system, the keyboard. */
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
    this.drawn = m.rev;
    // What opens needs the pointer; what shuts gives it back to the view, if it was the view's.
    const held = document.pointerLockElement === this.scene; if (held && m.pointed) { this.lent = true; m.out.holdPointer?.(false); } else if (this.lent && m.steers) { this.lent = false; if (!held) m.catchPointer(); }
    m.syncView();
    m.hold = this.holds(this.dots.w, this.dots.h);
    const mine = !this.back; this.askew(); this.dots.glow = m.settings.effect ? .6 : 0; this.laid = paint(this.dots, m); if (mine) this.straight();
    const [gx, gy] = this.goal(); if (gx !== this.lean.x || gy !== this.lean.y) m.engine?.session.onWake?.();
    this.root.classList.toggle('lowered', !!this.laid.sheet?.up && !!m.page?.step && !m.sliding);
    // Signs of the wide form stay as small as they are drawn; a finger hits round them.
    if (m.hold.finger && formOf(this.dots.w, this.dots.h, m.hold.finger) === 'wide') this.laid.zones = grown(this.laid.zones, m.hold.finger);
    // A gesture that is waited for may be made anywhere.
    if (m.listen?.device === 'touch') this.laid = { ...this.laid, zones: [], areas: [], bars: [], list: null };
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
  /** A finger on a page: true when it pushes something, and then it presses nothing. */
  private pushes(e: PointerEvent): boolean { if (e.pointerType !== 'touch' || e.pointerId !== this.pushing || !this.sheet?.move(e.clientX, e.clientY, e.timeStamp)) return false; this.pushed = true; this.m.stirred(); this.ask(); return true; }
  private takes(e: PointerEvent) { this.pushed = false; this.pushing = e.pointerType === 'touch' && this.sheet?.begin(e.clientX, e.clientY, e.timeStamp) ? e.pointerId : null; }
  private lets(e: PointerEvent, lost: boolean) { if (e.pointerId !== this.pushing) return; this.pushing = null; this.sheet?.end(e.timeStamp, lost); this.ask(); }
  private pushing: number | null = null; private pushed = false; private aimed = false;
  /** What is held down on the screen, and how it is let go. */ private readonly holding = new Map<string, () => void>();
  private catcher(): HTMLElement {
    const e = document.createElement('div');
    e.onpointermove = x => { this.pushes(x); }; e.onpointerup = x => this.lets(x, false); e.onpointercancel = x => this.lets(x, true);
    e.onmousedown = x => x.preventDefault();
    e.oncontextmenu = x => x.preventDefault();
    e.onpointerdown = x => { e.setPointerCapture(x.pointerId); this.m.hands.use(x.pointerType === 'touch' ? 'touch' : 'mouse'); this.takes(x); this.m.stirred(); this.ask(); };
    return e;
  }
  private zone(id: string) { return this.laid.zones.find(z => z.id === id); }
  private button(z: Zone): HTMLElement {
    const b = document.createElement('button'), id = z.id;
    b.type = 'button'; b.dataset.id = id;
    let last = 0, again = 0, rested = 0, from: DOMRect | null = null;
    /** Of a finger on a strip: where the strip is taken to be held, and where the finger was. `open`: it may still be meant for the list. */
    let hold: { u: number; v: number; x: number; y: number; open: boolean; x0: number; y0: number } | null = null, aims: { x: number; y: number } | null = null, letGo: Zone['hold'];
    const slide = (e: PointerEvent, more: boolean) => { const r = from!, z = this.zone(id), at = (v: number) => z?.loose ? v : Math.min(1, Math.max(0, v)); z?.slide?.(at(hold ? hold.u : (e.clientX - r.left) / r.width), at(hold ? hold.v : (e.clientY - r.top) / r.height), more); this.ask(); };
    /** The farther a finger goes from the strip, the finer it moves it. */
    const follow = (e: PointerEvent) => {
      const r = from!, h = hold!, loose = this.zone(id)?.loose, off = r.width > r.height ? Math.max(r.top - e.clientY, e.clientY - r.bottom) : Math.max(r.left - e.clientX, e.clientX - r.right), fine = loose ? 1 : 1 / (1 + Math.max(0, off - 24) / 24), end = (v: number) => loose ? v : Math.min(1, Math.max(0, v));
      h.u = end(h.u + (e.clientX - h.x) / r.width * fine); h.v = end(h.v + (e.clientY - h.y) / r.height * fine); h.x = e.clientX; h.y = e.clientY;
    };
    const free = (at = performance.now()) => { const f = letGo; letGo = undefined; if (!f) return; this.holding.delete(id); f(false, at); this.ask(); };
    const stop = (at?: number) => { clearTimeout(again); clearTimeout(rested); again = 0; if (from && !hold?.open) { this.m.sliding = null; this.zone(id)?.done?.(); this.ask(); } from = null; hold = null; free(at); };
    // Only the Tab key gives it the focus.
    b.onmousedown = e => e.preventDefault();
    b.onpointerdown = e => {
      if (e.button) return;
      this.m.hands.use(e.pointerType === 'touch' ? 'touch' : 'mouse'); this.m.stirred(); this.m.out.sound('down');
      const now = this.zone(id), finger = e.pointerType === 'touch'; this.takes(e);
      if (now?.hold) { b.setPointerCapture(e.pointerId); letGo = now.hold; this.holding.set(id, free); now.hold(true, e.timeStamp); this.ask(); return; }
      if (now?.slide) {
        from = b.getBoundingClientRect(); b.setPointerCapture(e.pointerId);
        if (finger) hold = { u: (e.clientX - from.left) / from.width, v: (e.clientY - from.top) / from.height, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, open: !!this.laid.sheet || !!now.now };
        if (!hold?.open) { this.m.sliding = id; slide(e, false); }
        return;
      }
      if (now?.again) { last = performance.now(); const more = () => { this.zone(id)?.act(); this.ask(); again = window.setTimeout(more, 70); }; now.act(); this.ask(); again = window.setTimeout(more, 380); }
      if (finger && now?.held) rested = window.setTimeout(() => { this.pushed = true; this.zone(id)?.held?.(); this.m.out.buzz?.(12); this.ask(); }, HOLD_MS);
      if (finger && id.startsWith('mode-') && this.laid.wheel) { aims = { x: e.clientX, y: e.clientY }; b.setPointerCapture(e.pointerId); }
      if (id.startsWith('pad-') && id !== 'pad-set') {
        const dir = id.slice(4) as Dir; last = performance.now();
        const more = () => { this.m.press(dir, true); this.ask(); again = window.setTimeout(more, 110); };
        this.zone(id)?.act(); this.ask(); again = window.setTimeout(more, 420);
      }
    };
    const share = (e: MouseEvent): [number, number] => { const r = b.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    b.onpointermove = e => {
      if (hold?.open) {
        const dx = e.clientX - hold.x0, dy = e.clientY - hold.y0; if (Math.hypot(dx, dy) < SLOP) return;
        // Along the strip it is the strip's; across it, the list's.
        if (this.laid.sheet && from!.width > from!.height && Math.abs(dy) > Math.abs(dx)) { if (this.pushes(e)) { from = null; hold = null; } return; }
        const n = this.zone(id)?.now; if (n) { hold.u = n[0] ?? hold.u; hold.v = n[1] ?? hold.v; } hold.x = e.clientX; hold.y = e.clientY; hold.open = false; this.pushing = null; this.m.sliding = id; slide(e, false); return;
      }
      if (from) { if (hold) follow(e); slide(e, true); return; }
      if (aims) {
        if (!this.aimed && Math.hypot(e.clientX - aims.x, e.clientY - aims.y) < 14) return;
        const w = this.laid.wheel; this.aimed = true; if (!w) return; const n = modeAt(this.m, e.clientX / this.each - w[0], e.clientY / this.each - w[1]);
        if (n !== this.m.aiming) { this.m.aiming = n; this.m.sound('move'); this.m.out.buzz?.(8); if (n !== null) this.m.tell(MODES[n]![1]); this.m.touch(); this.ask(); } return;
      }
      if (this.pushes(e)) { clearTimeout(again); clearTimeout(rested); again = 0; return; }
      if (e.pointerType !== 'touch') { const over = this.zone(id)?.over; if (over) { over(...share(e)); this.ask(); } }
    };
    const round = (choose: boolean) => { if (!aims) return; const n = this.m.aiming; aims = null; if (!this.aimed) return; this.pushed = true; this.aimed = false; this.m.aiming = null; if (choose && n !== null) this.m.turn(MODES[n]![0]); this.m.touch(); this.ask(); };
    b.onpointerup = e => { if (hold?.open) { hold.open = false; slide(e, false); } stop(e.timeStamp); round(true); this.lets(e, false); this.m.out.sound('up'); };
    b.addEventListener('pointercancel', e => { stop(e.timeStamp); round(false); this.lets(e, true); });
    b.onpointercancel = b.onlostpointercapture = b.onpointerleave = e => { if (!from) stop(e.timeStamp); const over = this.zone(id)?.over; if (over) { over(null); this.ask(); } };
    b.onclick = e => { if (this.zone(id)?.slide || e.detail && this.zone(id)?.hold) return; if (e.detail && this.pushed) { this.pushed = false; return; } const at = this.zone(id)?.at; if (at && e.detail) { at(...share(e), this.m.hands.device === 'touch'); this.ask(); return; } if (e.detail && performance.now() - last < 1e4 && last) { last = 0; return; } this.zone(id)?.act(); this.ask(); };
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

  // ---------------------------------------------------------------- hands

  private point(x: number, y: number): [number, number] { const r = this.scene.getBoundingClientRect(), c = this.m.engine?.session.camera; return [(x - r.left) / Math.max(1, r.width) * (c?.width ?? 1), (y - r.top) / Math.max(1, r.height) * (c?.height ?? 1)]; }
  private shift = false;
  private listen() {
    const m = this.m, scene = this.scene, h = m.hands, say: typeof h.say = e => { h.say(e); m.stirred(); this.ask(); };
    scene.tabIndex = -1;
    listenPointer(scene, say, { place: (x, y) => this.point(x, y), 
      // On the side away from the wheel a thumb moves one; a page or the map is no place to fly.
      thumb: (u, v) => m.engine?.mode === 'fly' && !m.engine.mapped && !m.measure && v > .15 && (m.settings.hand ? u > .5 : u < .5),
      stick: at => { const k = this.each; m.stick = at && { x0: at.x0 / k, y0: at.y0 / k, x: at.x / k, y: at.y / k, reach: at.reach / k }; m.touch(); this.ask(); },
      flies: () => m.engine?.mode === 'fly' && !m.engine.mapped,
      began: () => m.handled() });
    listenKeys({ hands: h, layout: m.layout, context: () => m.context() });
    addEventListener('keydown', e => {
      this.shift = e.shiftKey;
      if (e.key === 'Tab') m.wake();
      else if (e.target instanceof HTMLInputElement) this.inField(e);
      else if (/^(Digit|Numpad)\d$/.test(e.code) && !e.metaKey && !e.ctrlKey && !e.altKey && !h.grab && !(m.profile.set && h.uses(e.code, m.context()))) m.digit(e.code.slice(-1));
      else if (/^[-.,]$/.test(e.key) && m.page && !e.metaKey && !e.ctrlKey && !h.grab) m.digit(e.key);
      if (!e.repeat && !/^(Shift|Control|Alt|Meta)/.test(e.key)) m.out.sound('down');
      m.stirred(); this.ask();
    });
    addEventListener('keyup', () => this.ask());
    // Every size has planes of its own. While the window is being dragged the picture is stretched; the last size is drawn.
    let settling: ReturnType<typeof setTimeout> | undefined;
    addEventListener('resize', () => {
      this.resize(); clearTimeout(settling);
      settling = setTimeout(() => this.fitPicture(), 120);
    });
    m.out.resized = () => this.fitPicture();
    // The keyboard comes and goes: the page stands above it, and the window is not pushed away.
    visualViewport?.addEventListener('resize', () => { m.touch(); this.ask(); }); visualViewport?.addEventListener('scroll', () => { if (scrollX || scrollY) scrollTo(0, 0); });
    scene.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && !e.button) m.catchPointer(); if (document.activeElement instanceof HTMLElement && document.activeElement !== scene) document.activeElement.blur(); });
    scene.addEventListener('pointermove', e => { if (m.measure && !e.buttons) { m.measure.at = this.point(e.clientX, e.clientY); m.touch(); this.ask(); } });
    // Over a list the wheel walks it, over the gauge it moves the needle; anywhere else it is the scene's.
    let rolled = 0;
    this.root.addEventListener('wheel', e => {
      const l = this.laid.list, x = e.clientX / this.each, y = e.clientY / this.each, delta = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1), inside = (b: { x: number; y: number; w: number; h: number }) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h, bar = this.zone('gauge'), turned = this.laid.zones.find(z => z.turn && inside(z));
      m.stirred(); this.ask();
      const over = m.page && this.laid.bars?.find(inside);
      if (over) { rolled += delta; const n = Math.trunc(rolled / 40); rolled -= n * 40; if (n) over.walk(Math.sign(n)); }
      else if ((m.page || m.console.open) && l && inside(l)) {
        rolled += delta; const n = Math.trunc(rolled / 28); rolled -= n * 28;
        for (let i = 0; i < Math.min(12, Math.abs(n)); i++) if (this.laid.scroll) this.laid.scroll(Math.sign(n)); else m.scroll(Math.sign(n));
      } else if (turned) turned.turn!(delta);
      else if (bar && inside({ ...bar, x: bar.x - 60, w: bar.w + 60 })) m.engine?.sweep(-delta * .0008);
      else if (e.target === scene) return;
      e.preventDefault(); e.stopPropagation();
    }, { passive: false, capture: true });
    document.addEventListener('pointerlockchange', () => { m.caught(document.pointerLockElement === scene); this.ask(); });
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
    // Over the sheet of pictures nothing typed yet means that the arrows walk it, and Tab holds two of them against each other.
    const sheet = this.m.camera?.list.on, bare = sheet && !(e.target as HTMLInputElement).value ? ({ ArrowLeft: 'left', ArrowRight: 'right', Backspace: 'erase' } as const)[e.code as 'Backspace'] : undefined;
    if (bare || sheet && e.code === 'Tab') { e.preventDefault(); this.m.act(bare ?? 'before', e.repeat); return; }
    if (id) { e.preventDefault(); this.m.act(id === 'accept' && e.shiftKey && (sheet || this.m.page?.id === 'find') ? 'look' : id, e.repeat); }
  }
  private askPads() {
    if (this.padsAsked) return; this.padsAsked = true; const m = this.m;
    m.heard(import('./controls/pads').then(({ Pads, identify }) => {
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
    m.strange = pads.strange.length > 0;
    if (m.learn) {
      const p = pads.strange[0] ?? pads.latest, was = m.learn.n;
      if (p) m.learn.read(p, performance.now());
      if (m.learn.done && p) { m.profile.pads[p.id] = m.learn.map; m.learn = null; m.feel({}); m.tell('Controller set up', 'green'); }
      if (m.learn?.n !== was) { m.touch(); this.ask(); }
    }
    if (!m.hands.idle) { this.ask(); m.engine?.session.onWake?.(); }
    requestAnimationFrame(this.padTurn);
  };

  /** The pointer was caught when something opened. */ private lent = false;
  /** When the engine last asked. */ private led = -1e9;
  private aim: number | null = null; private asWas = false;
  private lastArrow = { id: '' as string, step: -99 };
  private pilot: Pilot | null = null;
  /** What the hands have asked for since the last picture, handed to the interface and to the eye. `drawn`: also the part of a step up to now. */
  pump(now: number, drawn = false) {
    const m = this.m, e = m.engine;
    if (!e || m.running || m.opening || m.outside) { m.hands.frame(now, s => this.said(s)); return; }
    const pilot = this.pilot ??= e.lays.makePilot({
      step: (v, dt, trial) => { const e = this.m.engine!; if (trial || e.again) e.step(v, dt, trial); else e.flown(v, dt); },
      own: () => this.m.engine!.beside(), fresh: () => this.m.engine!.session.markDirty(),
    }, () => this.m.engine!.session.camera);
    const a = e.again;
    // While a flight is flown again the hands only end it.
    if (a) { m.hands.frame(now, s => { this.said(s); if (e.lays.moves(this.move(s))) e.halt(); }); if (e.again === a) { pilot.frame(a, now, drawn); if (a.done) { e.halt(); m.touch(); } } return; }
    pilot.frame({ frame: (t, each) => { m.hands.frame(t, s => { this.said(s); if (!e.again && !m.opening) each(this.move(s)); }); }, ahead: () => { const { said, dt } = m.hands.ahead(); return { move: this.move(said), dt }; } }, now, drawn);
  }
  /** After the picture: the view is on its step again. */
  settle() { this.straight(); this.pilot?.settle(); }
  /** Over an open page of a phone the thing one looks at stands in the middle of what is left of the picture. Shares of the window, eased. */
  private lean = { x: 0, y: 0, at: 0 }; private back: (() => void) | null = null;
  private goal(): [number, number] {
    const s = this.laid.sheet, m = this.m, { w, h } = this.dots; if (!s || !m.page || m.engine?.mode !== 'orbit') return [0, 0]; const i = m.hold.inset;
    return s.up ? [0, Math.max(-.3, (i.t + sheetTop(h, i, 0)) / 2 / h - .5)] : [s.near ? s.box.x / 2 / w - .5 : (s.box.x + s.box.w + w) / 2 / w - .5, 0];
  }
  private leans(now: number) {
    const s = this.lean, [x, y] = this.goal(), dt = Math.min(50, now - s.at); s.at = now; if (s.x === x && s.y === y) return;
    const k = this.calm.matches ? 1 : 1 - Math.exp(-dt / 70); s.x += (x - s.x) * k; s.y += (y - s.y) * k; if (Math.hypot(s.x - x, s.y - y) < 5e-4) { s.x = x; s.y = y; }
    this.m.engine?.session.markDirty();
  }
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private askew() { const e = this.m.engine, c = e?.session.camera, s = this.lean; if (!this.back && c && (s.x || s.y)) this.back = e!.asideBy(s.x * c.width, s.y * c.height); }
  private straight() { const b = this.back; this.back = null; b?.(); }
  private move(s: Said): Move { return this.m.engine!.lays.moveOf(s, this.m.context() === 'orbit', this.m.cruise); }
  private said(s: Said) {
    if (this.m.opening) return;
    const m = this.m, e = m.engine, at = s.at ? [...s.at] as [number, number] : null, p = s.pairs;
    if (p.move) m.cruise = false;
    const before = s.held.includes('before'); if (before !== this.asWas) { this.asWas = before; m.before(before); }
    if (e && !m.running) { if (s.axes.wave) e.sweep(s.axes.wave); if (m.awake && (p.turn || p.pan || s.axes.nearer)) m.touch(); }
    if (s.toggleFly && e && !m.running && !m.page && !m.measure && !e.mapped) { if (e.toggleFly()) { m.sound('detent'); m.touch(); } }
    const [rx, ry] = pair(s, 'ring');
    if (Math.hypot(rx, ry) > .5) { const total = MODES.length, n = (Math.round(Math.atan2(rx, -ry) / (2 * Math.PI / total)) + MODES.findIndex(x => x[0] === m.mode) + total * 2) % total; if (n !== this.aim) { this.aim = n; m.wake(); m.tell(MODES[n]![1]); } }
    else if (this.aim !== null) { const to = MODES[this.aim]![0]; this.aim = null; m.turn(to); }
    for (const id of s.struck) this.struck(id, at);
  }
  private struck(id: ActionId, at: [number, number] | null) {
    const m = this.m, h = m.hands, e = m.engine;
    if (id === 'pick') { if (at) m.pick(at); }
    else if (id === 'centre') { if (at && e && !m.page && !m.measure && !e.mapped && !m.running) e.centre(...at); }
    else if (id === 'undo' && this.shift && h.isDown('Mod')) m.act('redo');
    else {
      // The same arrow, asked for by being held.
      const gap = h.step - this.lastArrow.step, again = this.lastArrow.id === id && (gap === 11 || gap === 48); this.lastArrow = { id, step: h.step };
      if (h.device === 'pad' && !again) m.out.sound('down');
      m.act(id, again);
    }
    this.ask();
  }
  /** Moves the eye for this picture. The engine asks once for each. */
  read(now: number): void { this.led = now; this.straight(); this.leans(now); this.pump(now, true); this.askew(); }
}
