/**
 * The interface on the page: one small canvas enlarged by a whole number, and over it plain buttons and fields that cannot be seen, for
 * fingers, the Tab key and screen readers. It draws when something changed and does nothing otherwise.
 */
import { trackScene } from './map-pointer';
import { Dots, EDGE } from './screen';
import { paint, type Laid, type Zone } from './paint';
import { MODES, type Digicam, type Dir } from './digicam';
import type { ActionId } from './controls/actions';
import { pair, type Said } from './controls/hands';
import type { AutoSize } from './auto-size';
import { listenKeys, listenPointer } from './controls/browser';
import type { Pads } from './controls/pads';
import { moveOf, type Move, type Pilot } from './controls/pilot';

/** Screen pixels a dot is wide: 2 points on a window of 1440 by 900, whole on every screen. */
export function dotSize(width: number, height: number, ratio: number, size = 0): number {
  const points = Math.min(4, Math.max(1.5, Math.min(width / 1440, height / 900) * 2)) * [1, 1.25, 1.5][size]!;
  return Math.max(1, Math.round(points * ratio));
}

/** Radians the engine's own drag turns for a pixel. */

export class Glass {
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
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
  /** ms spent on the last drawing, for the tests. */
  spent = 0;
  count = 0;

  constructor(readonly root: HTMLElement, readonly scene: HTMLCanvasElement, readonly m: Digicam) {
    this.canvas.id = 'interface'; this.canvas.setAttribute('aria-hidden', 'true');
    this.layer.id = 'hands'; this.ground.id = 'catch'; this.voice.className = 'voice'; this.voice.setAttribute('role', 'status'); this.voice.ariaLive = 'polite';
    root.append(this.canvas, this.ground, this.layer, this.voice);
    m.out.shake = (strength, ms) => { this.pads?.shake(strength, ms); };
    m.out.learnPad = () => { m.heard(import('./controls/pads').then(({ Learn }) => { m.learn = new Learn(); m.touch(); }), 'The controller could not be set up'); };
    // The engine's loop sleeps when nothing moves; then whatever changes here asks for its own drawing.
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
    if (alone) { this.pump(now); if (!this.m.hands.idle) this.m.engine?.session.onWake?.(); }
    this.draw();
    if (alone && !this.m.hands.idle) this.ask();
  }); }
  /** Called with every picture of the engine. `moved`: the eye did. */
  follow(moved: boolean) {
    const m = this.m, e = m.engine, sky = !!(m.mapPick || m.aim || m.star || m.settings.marks && !m.settings.hiding[4]);
    if (m.rev !== this.drawn || moved && (m.awake || e?.moving || e?.mapped || m.measure || !m.hidden && sky)) this.draw();
  }
  /** The engine's picture in dots of its own: the window's size by the resolution chosen. */
  pictureSize(): [number, number] { const { dots } = this.m.settings, k = dots < 0 ? this.auto?.now.picture ?? 1 : dots || devicePixelRatio || 1; return [Math.max(256, Math.round(innerWidth * k)), Math.max(256, Math.round(innerHeight * k))]; }
  private share(s: { renderer: { marchShare: number } }) { const dots = this.auto?.now; s.renderer.marchShare = dots && this.m.settings.dots < 0 ? dots.march / dots.picture : 1; }
  private fitPicture() {
    const s = this.m.engine?.session, at = this.m.measure?.at; if (!s) return;
    const c = s.camera, was = [c.width, c.height] as const; [c.width, c.height] = this.pictureSize(); this.share(s);
    if (c.width * was[1] !== c.height * was[0]) this.m.engine!.fitMap();
    if (at) this.m.measure!.at = [at[0] * c.width / was[0], at[1] * c.height / was[1]];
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
    this.drawn = m.rev;
    // What opens needs the pointer; what shuts gives it back to the view, if it was the view's.
    const held = document.pointerLockElement === this.scene; if (held && m.pointed) { this.lent = true; m.out.holdPointer?.(false); } else if (this.lent && m.steers) { this.lent = false; if (!held) m.catchPointer(); }
    m.syncView();
    this.dots.glow = m.settings.effect ? .6 : 0; this.laid = paint(this.dots, m);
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
    for (const i of insets) { const s = i.image as HTMLCanvasElement, p = i.part ?? 1; if (p < 1) { const h = Math.round(i.h * p); if (h) this.ctx.drawImage(s, 0, 0, s.width, s.height * h / i.h, i.x, i.y, i.w, h); } else this.ctx.drawImage(s, i.x, i.y, i.w, i.h); }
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
    for (const [id, b] of this.made) if (!seen.has(id)) { b.remove(); this.made.delete(id); if (b instanceof HTMLInputElement) this.scene.focus({ preventScroll: true }); }
  }
  private catcher(): HTMLElement {
    const e = document.createElement('div');
    e.onmousedown = x => x.preventDefault();
    e.oncontextmenu = x => x.preventDefault();
    e.onpointerdown = x => { e.setPointerCapture(x.pointerId); this.m.hands.use(x.pointerType === 'touch' ? 'touch' : 'mouse'); this.m.stirred(); this.ask(); };
    return e;
  }
  private zone(id: string) { return this.laid.zones.find(z => z.id === id); }
  private button(z: Zone): HTMLElement {
    const b = document.createElement('button'), id = z.id;
    b.type = 'button'; b.dataset.id = id;
    let last = 0, again = 0, from: DOMRect | null = null, held = false;
    const slide = (e: PointerEvent, more: boolean) => { const r = from!, z = this.zone(id), at = (v: number) => z?.loose ? v : Math.min(1, Math.max(0, v)); z?.slide?.(at((e.clientX - r.left) / r.width), at((e.clientY - r.top) / r.height), more); this.ask(); };
    const stop = (at?: number) => { clearTimeout(again); again = 0; from = null; if (held) { held = false; this.zone(id)?.hold?.(false, at ?? performance.now()); this.ask(); } };
    // Only the Tab key gives it the focus.
    b.onmousedown = e => e.preventDefault();
    b.onpointerdown = e => {
      if (e.button) return;
      this.m.hands.use(e.pointerType === 'touch' ? 'touch' : 'mouse'); this.m.stirred(); this.m.out.sound('down');
      const now = this.zone(id);
      if (now?.slide) { from = b.getBoundingClientRect(); b.setPointerCapture(e.pointerId); slide(e, false); return; }
      if (now?.hold) { held = true; b.setPointerCapture(e.pointerId); now.hold(true, e.timeStamp); this.ask(); return; }
      if (now?.again) { last = performance.now(); const more = () => { this.zone(id)?.act(); this.ask(); again = window.setTimeout(more, 70); }; now.act(); this.ask(); again = window.setTimeout(more, 380); }
      if (id.startsWith('pad-') && id !== 'pad-set') {
        const dir = id.slice(4) as Dir; last = performance.now();
        const more = () => { this.m.press(dir, true); this.ask(); again = window.setTimeout(more, 110); };
        this.zone(id)?.act(); this.ask(); again = window.setTimeout(more, 420);
      }
    };
    const share = (e: MouseEvent): [number, number] => { const r = b.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    b.onpointermove = e => { if (from) slide(e, true); else if (e.pointerType !== 'touch') { const over = this.zone(id)?.over; if (over) { over(...share(e)); this.ask(); } } };
    b.onpointerup = e => { stop(e.timeStamp); this.m.out.sound('up'); };
    b.onpointercancel = b.onlostpointercapture = b.onpointerleave = e => { if (!from) stop(e.timeStamp); const over = this.zone(id)?.over; if (over) { over(null); this.ask(); } };
    b.onclick = e => { if (this.zone(id)?.slide) return; if (this.zone(id)?.hold && e.detail) return; const at = this.zone(id)?.at; if (at && e.detail) { at(...share(e), this.m.hands.device === 'touch'); this.ask(); return; } if (e.detail && performance.now() - last < 1e4 && last) { last = 0; return; } this.zone(id)?.act(); this.ask(); };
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

  private point(x: number, y: number): [number, number] { const r = this.scene.getBoundingClientRect(), c = this.m.engine?.drawnCamera(); return [(x - r.left) / Math.max(1, r.width) * (c?.width ?? 1), (y - r.top) / Math.max(1, r.height) * (c?.height ?? 1)]; }
  private shift = false;
  private listen() {
    const m = this.m, scene = this.scene, h = m.hands, say: typeof h.say = e => { h.say(e); m.stirred(); this.ask(); };
    scene.tabIndex = -1;
    listenPointer(scene, say, { place: (x, y) => this.point(x, y), thumb: () => m.engine?.mode === 'fly' });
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
    trackScene(scene, m, (x, y) => this.point(x, y), () => this.ask());
    // Over a list the wheel walks it, over the gauge it moves the needle; anywhere else it is the scene's.
    let rolled = 0;
    this.root.addEventListener('wheel', e => {
      const l = this.laid.list, x = e.clientX / this.each, y = e.clientY / this.each, delta = (e.deltaY || e.deltaX) * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1), inside = (b: { x: number; y: number; w: number; h: number }) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h, bar = this.zone('gauge');
      m.stirred(); this.ask();
      const over = m.page && this.laid.bars?.find(inside);
      if (over) { rolled += delta; const n = Math.trunc(rolled / 40); rolled -= n * 40; if (n) over.walk(Math.sign(n)); }
      else if ((m.page || m.console.open) && l && inside(l)) {
        rolled += delta; const n = Math.trunc(rolled / 28); rolled -= n * 28;
        for (let i = 0; i < Math.min(12, Math.abs(n)); i++) if (this.laid.scroll) this.laid.scroll(Math.sign(n)); else m.scroll(Math.sign(n));
      } else if (bar && inside({ ...bar, x: bar.x - 60, w: bar.w + 60 })) m.engine?.sweep(-delta * .0008);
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
    const id = ({ ArrowUp: 'up', ArrowDown: 'down', Enter: 'accept', NumpadEnter: 'accept', Escape: 'back' } as const)[e.code as 'Enter'];
    if (id) { e.preventDefault(); this.m.act(id, e.repeat); }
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
  settle() { this.pilot?.settle(); }
  private move(s: Said): Move { return moveOf(s, this.m.context() === 'orbit', this.m.cruise); }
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
    else if (id === 'centre' && at && e && !m.page && !m.measure && !m.running) {
      if (!e.mapped) e.centre(...at);
      else if (m.hand === 'touch') m.pick(at);
    }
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
  read(now: number): void { this.led = now; this.pump(now, true); }
}
