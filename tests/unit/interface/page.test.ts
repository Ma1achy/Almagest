/** The part that touches the page, on a page made of a few lines: what a browser would do with it, without one. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { rig } from './rig';
import { startInterface } from '../../../src/app/interface';

class El extends EventTarget {
      classList = { toggle() {} };
  style: Record<string, string> = {}; dataset: Record<string, string> = {}; children: El[] = []; parent?: El; id = ''; className = ''; textContent = ''; hidden = false; ariaLabel: string | null = null; ariaPressed: string | null = null; tabIndex = 0;
  width = 0; height = 0; value = ''; type = ''; [k: string]: unknown;
  setAttribute(k: string, v: string) { this[k] = v; }
  append(...l: El[]) { for (const e of l) this.insertBefore(e, null); }
  insertBefore(e: El, at: El | null) { e.remove(); const i = at ? this.children.indexOf(at) : this.children.length; this.children.splice(i, 0, e); e.parent = this; }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = undefined; }
  get firstElementChild(): El | null { return this.children[0] ?? null; }
  get nextElementSibling(): El | null { return this.parent?.children[this.parent.children.indexOf(this) + 1] ?? null; }
  get clientWidth() { return 1440; } get clientHeight() { return 900; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 1440, height: 900 }; }
  getContext() { return { putImageData: () => { painted++; }, drawImage() {} }; }
  focus() { doc.activeElement = this; } blur() { doc.activeElement = null; } select() {} click() { this.dispatchEvent(new Event('click')); } setPointerCapture() {}
  dispatchEvent(e: Event) { (this['on' + e.type] as ((e: Event) => void) | undefined)?.(e); return super.dispatchEvent(e); }
}
class Input extends El {} class Button extends El {}
let painted = 0, frames: ((t: number) => void)[] = [], now = 1000;
const ids: Record<string, El> = {}, doc = Object.assign(new El(), { hidden: false, activeElement: null as El | null, pointerLockElement: null, documentElement: new El(), body: new El(),
  createElement: (t: string) => t === 'input' ? new Input() : t === 'button' ? new Button() : new El(), getElementById: (id: string) => ids[id] ??= new El() });
/** The engine's own loop, once it runs. */
let engineAsks: ((t: number) => void) | null = null;
const frame = (ms = 16) => { now += ms; engineAsks?.(now); const f = frames; frames = []; for (const g of f) g(now); };
const ev = (type: string, more: object) => { const e = new Event(type, { cancelable: true, bubbles: true }); for (const [k, v] of Object.entries({ timeStamp: now, target: null, ...more })) if (v !== null) Object.defineProperty(e, k, { value: v }); return e; };
let win: EventTarget;
const key = (code: string, k = code) => { win.dispatchEvent(ev('keydown', { code, key: k })); frame(); frame(); win.dispatchEvent(ev('keyup', { code, key: k })); frame(); frame(); };

beforeEach(() => {
  win = Object.assign(new EventTarget(), { setTimeout: () => 0 }); painted = 0; frames = []; now = 1000; engineAsks = null; for (const k of Object.keys(ids)) delete ids[k];
  const g: Record<string, unknown> = { document: doc, window: win, innerWidth: 1440, innerHeight: 900, devicePixelRatio: 2, matchMedia: () => ({ matches: false, addEventListener() {} }), visualViewport: null, HTMLElement: El, HTMLInputElement: Input, HTMLButtonElement: Button, HTMLTextAreaElement: class {}, HTMLSelectElement: class {},
    ImageData: class { constructor(readonly data: unknown, readonly width: number, readonly height: number) {} }, requestAnimationFrame: (f: (t: number) => void) => frames.push(f), getComputedStyle: () => ({ fontSize: '16px' }),
    addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), dispatchEvent: win.dispatchEvent.bind(win), navigator: { platform: 'MacIntel', getGamepads: () => [] }, localStorage: { getItem: () => null, setItem() {} }, location: { href: 'http://localhost/', search: '', reload() {} } };
  for (const [k, v] of Object.entries(g)) vi.stubGlobal(k, v);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(async () => { await new Promise(r => setTimeout(r, 20)); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('is there before the engine, tells of faults, and takes keys, clicks and typing once it runs', () => {
  const { digicam: m, glass } = startInterface(), hands = () => (ids['viewport-root']!.children.find(c => c.id === 'hands')!).children;
  expect(painted).toBe(1); expect(m.state()[0]).toBe('Starting');
  let tried = 0;
  win.dispatchEvent(new CustomEvent('almagest:engine', { detail: { state: 'stopped', text: 'No graphics adapter available', act: () => { tried++; }, label: 'Try again' } })); frame();
  const again = hands().find(b => b.dataset.id === 'retry')!; again.click(); expect(tried).toBe(1); expect(m.fault!.text).toContain('WebGPU');
  win.dispatchEvent(new CustomEvent('almagest:engine', { detail: { state: 'running', text: '' } })); frame(); expect(m.fault?.text).toBe(undefined);
  // While the browser gives nothing: a line that counts, no button to press in vain, and the report.
  const waits = (seconds: number) => { win.dispatchEvent(new CustomEvent('almagest:engine', { detail: { state: 'recovering', text: 'The graphics card stopped twice in two minutes.', seconds } })); frame(); };
  waits(90); waits(89); expect(m.fault!.text).toBe('The graphics card stopped twice in two minutes. Next try in 89 s.'); expect(m.fault!.said).not.toContain('89'); expect(hands().map(b => b.dataset.id)).toContain('copy-report'); expect(hands().map(b => b.dataset.id)).not.toContain('retry');
  let copied = 0; m.out.report = async () => { copied++; return true; }; hands().find(b => b.dataset.id === 'copy-report')!.click(); expect(copied).toBe(1);
  win.dispatchEvent(new CustomEvent('almagest:engine', { detail: { state: 'running', text: '' } })); win.dispatchEvent(new CustomEvent('almagest:engine', { detail: { state: 'running', text: '', note: 'Film is left out.' } })); frame(); expect(m.fault).toBeNull(); expect(m.told?.text).toBe('Film is left out.'); m.told = null;

  const { engine, session } = rig(); m.attach(engine); glass.ask(); frame(200); frame();
  key('Enter'); expect(m.awake).toBe(true); expect(hands().map(b => b.dataset.id)).toEqual(expect.arrayContaining(['mode-fly', 'pad-set', 'tool-map'])); expect(hands().some(b => /^line-(find|places|keys|marks)$/.test(b.dataset.id!))).toBe(false);
  win.dispatchEvent(ev('keydown', { code: 'ShiftLeft', key: 'Shift', shiftKey: true })); frame(); win.dispatchEvent(ev('keydown', { code: 'KeyF', key: 'F', shiftKey: true })); frame(); frame(); win.dispatchEvent(ev('keyup', { code: 'KeyF', key: 'F', shiftKey: true })); win.dispatchEvent(ev('keyup', { code: 'ShiftLeft', key: 'Shift' })); frame(); expect(m.page?.id).toBe('find');
  const field = hands().find(b => b.dataset.id === 'find-field') as Input; expect(field instanceof Input).toBe(true);
  field.value = 'barred'; field.dispatchEvent(new Event('input')); frame(); expect(m.rows().find(r => !r.head)!.name).toMatch(/barred/i);
  // Letters belong to the field, Esc and Enter to the list.
  win.dispatchEvent(ev('keydown', { code: 'KeyM', key: 'm', target: field })); frame(); frame(); expect(engine.mapped).toBe(false); expect(m.page?.id).toBe('find');
  win.dispatchEvent(ev('keydown', { code: 'Enter', key: 'Enter', target: field })); frame(); expect(m.page?.id).toBe(undefined);
  // Find marks on the map; going is asked for after.
  expect(engine.mapped).toBe(true); expect(m.mapPick?.name).toMatch(/barred/i); expect(session.activeScenario.id).toBe('spiral');
  m.goPick(); m.journey!.atOnce(); frame(); expect(engine.mapped).toBe(false); expect(session.activeScenario.id).toBe('barred');

  engineAsks = t => { glass.read(t); glass.follow(false); };
  const scene = ids['galaxy-canvas']!, az = session.camera.azDeg, at = (x: number, y: number, more = {}) => ({ clientX: x, clientY: y, pointerType: 'mouse', pointerId: 1, target: scene, ...more });
  scene.dispatchEvent(ev('pointerdown', at(300, 400, { buttons: 1, button: 0 }))); win.dispatchEvent(ev('pointermove', at(380, 400, { buttons: 1 }))); win.dispatchEvent(ev('pointerup', at(380, 400, { buttons: 0 })));
  glass.read(now += 50); glass.read(now += 50); expect(session.camera.azDeg).not.toBe(az);
  const nearer: number[] = [], was = engine.approach.bind(engine); engine.approach = (by, at) => { nearer.push(by); was(by, at); }; ids['viewport-root']!.dispatchEvent(ev('wheel', { deltaY: -120, deltaX: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, clientX: 300, clientY: 400, target: scene })); scene.dispatchEvent(ev('wheel', { deltaY: -120, deltaX: 0, deltaMode: 0, ctrlKey: false, shiftKey: false, clientX: 300, clientY: 400 }));
  glass.read(now += 50); expect(nearer[0]).toBeGreaterThan(0);
  key('KeyY', 'y'); expect(engine.mode).toBe('fly'); win.dispatchEvent(ev('keydown', { code: 'KeyW', key: 'w' })); glass.read(now += 30); glass.read(now += 30); expect(Math.hypot(...session.camera.flyVel!)).toBeGreaterThan(0); win.dispatchEvent(ev('keyup', { code: 'KeyW', key: 'w' })); for (let i = 0; i < 90; i++) glass.read(now += 30); expect(Math.hypot(...session.camera.flyVel!)).toBeLessThan(1e-5);
  key('KeyL', 'l'); expect(hands().some(b => b.dataset.id === 'gauge')).toBe(true);

  // At rest nothing is drawn.
  m.rest(); for (let i = 0; i < 20; i++) { glass.ask(); frame(400); } const n = painted; for (let i = 0; i < 20; i++) { frame(16); glass.follow(false); } expect(painted).toBe(n);
});
