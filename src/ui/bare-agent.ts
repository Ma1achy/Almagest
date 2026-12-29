/** The verbs on the bare engine. The bare page hands every request here: the twin, a browser and a joined visitor get the same answers. */
import { parse, usage, verbs, type Request } from './verbs.mjs';
import { selectedView, selectView } from '../engine/view-choice';
import { viewByName, views } from '../engine/debug-views';
import { moment, seconds, steps } from '../universe/clock';
import type { BareSession } from '../session/bare/session';

export interface Waits { /** Runs what is due until nothing more is on its way. Left out: the page's own frames are waited for. */ settle?(): Promise<void> }

const nextFrame = () => new Promise<void>(done => { requestAnimationFrame(() => done()); });
/** Until the frames that are due are drawn and the workers have answered. */
export async function settled(session: BareSession, waits: Waits, mostMs = 30_000) {
  if (waits.settle) return waits.settle();
  const until = performance.now() + mostMs;
  do await nextFrame(); while ((session.wantsFrame() && !session.uncapped || session.flat?.waiting) && performance.now() < until);
}

const source = () => typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : undefined;
export function placeOf(session: BareSession) {
  const made = source();
  const build = made?.mode === 'build' ? 'published ' + __ALMAGEST_VERSION__ + ' ' + (made.commit ?? 'unknown') : 'local ' + __ALMAGEST_VERSION__;
  return { address: session.flat?.answer?.reading.eye.address ?? null, frame: session.flat?.host.stats.frame ?? null,
    moment: String(session.clock.now), build,
    settings: { engine: 'bare', view: selectedView(session), widthPx: session.camera.width, heightPx: session.camera.height } };
}

const button = (label: string) => Array.from(document.querySelectorAll('button')).find(b => b.textContent === label && !b.hidden);
const picker = (name: string) => Array.from(document.querySelectorAll('select')).find(s => s.getAttribute('aria-label') === name);
function controls() {
  return Array.from(document.querySelectorAll('button,select,input')).map(node => {
    const c = node as HTMLSelectElement;
    return { name: c.getAttribute('aria-label') ?? c.textContent, kind: c.tagName.toLowerCase(), value: c.value || undefined,
      options: c.options ? Array.from(c.options, o => ({ value: o.value, label: o.textContent })) : undefined,
      disabled: c.disabled, hidden: c.hidden };
  });
}

function canvasEvent(type: string, fields: Record<string, number>) {
  const canvas = document.querySelector('canvas')!, box = canvas.getBoundingClientRect();
  const Kind = type === 'wheel' ? globalThis.WheelEvent : type.startsWith('pointer') ? globalThis.PointerEvent : globalThis.MouseEvent;
  const at = { ...fields, clientX: box.left + (fields.offsetX ?? 0), clientY: box.top + (fields.offsetY ?? 0) };
  const event = Kind ? new Kind(type, { ...at, bubbles: true, cancelable: true }) : { type, ...at, preventDefault() {} };
  canvas.dispatchEvent(event as Event);
}

/** Double-clicks outward from the middle of the picture until a star is under the pointer. */
async function visitAStar(session: BareSession, waits: Waits) {
  const canvas = document.querySelector('canvas')!, w = canvas.clientWidth, h = canvas.clientHeight, spots: [number, number, number][] = [];
  // source: OURS, a step of a sixtieth of the picture finds a star of the opening view within some hundred tries
  const step = Math.max(2, Math.round(Math.min(w, h) / 60));
  for (let y = step; y < h; y += step) for (let x = step; x < w; x += step) spots.push([Math.hypot(x - w / 2, y - h / 2), x, y]);
  spots.sort((a, b) => a[0] - b[0]);
  for (const [, offsetX, offsetY] of spots.slice(0, 600)) {
    canvasEvent('dblclick', { offsetX, offsetY });
    await settled(session, waits);
    if (session.travel?.targets.length) return { offsetX, offsetY };
  }
  usage('No star under the pointer. Turn the view with turn or lens, then go star again');
}

async function go(session: BareSession, waits: Waits, target: string) {
  const low = target.toLowerCase();
  if (low === 'star') {
    if (session.travel) usage('Already at a star. Use go galaxy to leave it, or near to list its bodies');
    await visitAStar(session, waits);
  } else if (low === 'galaxy') {
    if (!session.travel) usage('No star to leave. Use go star');
    button('Galaxy')!.click();
  } else if (low === 'land') {
    const land = button('Land');
    if (!land || land.disabled) usage('No ground to land on here. Choose a body with go BODY first');
    land.click();
  } else {
    const list = picker('Go to'), body = session.travel?.targets.find(b => b.id.toLowerCase() === low || b.name.toLowerCase() === low);
    if (!list || !body) usage(session.travel ? 'Unknown body. Run near for the names' : 'Visit a star first with go star');
    list.value = body.id;
    list.dispatchEvent(globalThis.Event ? new Event('change') : { type: 'change' } as Event);
  }
  session.markDirty();
  await settled(session, waits);
  return { at: session.travel?.target || (session.travel ? 'the star' : 'the galaxy'), bodies: session.travel?.targets.map(b => b.id) };
}

const eyeOf = ({ camera }: BareSession) => ({ azimuthDeg: camera.azDeg, inclinationDeg: camera.inclDeg, zoom: camera.zoom,
  orbitDistance: camera.orbitDistance, flyPos: camera.flyPos });

function state(session: BareSession) {
  const { camera, debug, travel } = session;
  return { view: selectedView(session), seconds: seconds(session.clock.now), uncapped: session.uncapped, debug,
    camera: { mode: camera.mode, widthPx: camera.width, heightPx: camera.height, ...eyeOf(session) },
    system: travel ? { body: travel.target || null, bodies: travel.targets.map(b => b.id) } : null };
}

export function frameCounts(session: BareSession) {
  const flat = session.flat;
  if (!flat) usage('The graphics device is not open yet. Ask again');
  return { numbers: { ...flat.numbers }, startup: { ...flat.startup }, host: { ...flat.host.stats }, bytes: flat.host.bytes,
    chosen: flat.answer?.reading.chosen ?? {}, errors: flat.numbers.error ? flat.numbers.error.split('\n') : [] };
}

type Verb = (session: BareSession, ask: Request, waits: Waits) => unknown;
const apart = () => import('./bare-frame');
const served: Record<string, Verb> = {
  stop: async (s, _, waits) => (await apart()).stop(s, waits),
  step: async (s, { args: [unit, ...name] }, waits) => (await apart()).step(s, waits, unit, name.join(' ') || undefined),
  run: async s => (await apart()).resume(s),
  passes: async s => (await apart()).passes(s),
  buffer: async (s, { args: [action = 'list', ...name], flags }) => (await apart()).buffer(s, action, name.join(' '), flags),
  texture: async (s, { args: [action = 'list', ...name], flags }) => (await apart()).texture(s, action, name.join(' ') || undefined, flags),
  dump: async (s, { args: [kind] }) => (await apart()).dump(s, kind!),
  async gen(s, { args, flags }) {
    const { making, visiting } = await import('./making');
    visiting(s.travel?.stars.system?.spec);
    return making(args, flags);
  },
  async physics(s, { args: [action, name], flags }) {
    if (action !== 'motion') usage('Only physics motion BODY is in on the bare engine yet');
    return (await import('./inspect-motion')).motionOf(name, flags.at ? moment(steps(+flags.at)) : s.clock.now);
  },
  state: state,
  stamp: s => {
    const stamp = window.screenStamp ?? usage('Open the page with ?stamp=1');
    return { build: placeOf(s).build, layout: stamp.layout, columns: ['tick', 'clock', 'picture'], rows: stamp.rows().map(r => [r.tick, Math.round(r.clock * 1000) / 1000, r.picture]) };
  },
  where: s => ({ address: placeOf(s).address, body: s.travel?.target || null, seconds: seconds(s.clock.now), ...eyeOf(s) }),
  frame: frameCounts,
  fps: s => ({ framesPerSecond: s.flat?.numbers.framesPerSecond || null, pageMs: s.flat?.numbers.pageMs ?? null }),
  lod: s => ({ levels: s.flat?.answer?.reading.chosen ?? {}, visitedCells: s.flat?.numbers.visited ?? 0, patches: s.flat?.numbers.patches ?? 0,
    things: s.flat?.numbers.things ?? 0, late: s.flat?.numbers.late ?? 0 }),
  near: s => s.travel?.targets.map(b => ({ id: b.id, name: b.name, kind: b.kind })) ?? usage('Visit a star first with go star'),
  views: () => views.filter(v => v.bare || v.channel).map(v => ({ id: v.id, label: v.label, sentence: v.sentence, scale: v.scale })),
  page: () => ({ status: document.querySelector('output')?.textContent ?? '', controls: controls() }),
  async view(s, { args }, waits) {
    if (!args.length) return { view: selectedView(s) };
    const view = viewByName(args.join(' '));
    if (!view || !(view.bare || view.channel)) usage('Run views for what the bare engine draws');
    selectView(s, view.id);
    s.markDirty();
    await settled(s, waits);
    return { view: view.id };
  },
  async time(s, { args: [action, value] }, waits) {
    if (action === 'set' || action === 'step') s.clock.now = moment((action === 'step' ? s.clock.now : 0n) + steps(+value!));
    else if (action !== undefined && Number.isFinite(+action)) s.clock.now = moment(steps(+action));
    else if (action !== undefined) usage('Use time, time set SECONDS or time step SECONDS');
    s.markDirty();
    if (action !== undefined) await settled(s, waits);
    return { seconds: seconds(s.clock.now) };
  },
  go: (s, { args }, waits) => go(s, waits, args.join(' ')),
  async turn(s, { args }, waits) {
    const [movementX, movementY = 0] = args.map(Number) as [number, number?];
    const canvas = document.querySelector('canvas')!;
    canvasEvent('pointerdown', { pointerId: 1 });
    // A made event has no movement of its own.
    const Kind = globalThis.PointerEvent;
    canvas.dispatchEvent(Kind ? new Kind('pointermove', { pointerId: 1, movementX, movementY, bubbles: true })
      : { type: 'pointermove', pointerId: 1, movementX, movementY } as unknown as Event);
    canvas.releasePointerCapture?.(1);
    await settled(s, waits);
    return state(s).camera;
  },
  async lens(s, { args }, waits) {
    const factor = Number(args[0]), canvas = document.querySelector('canvas')!;
    if (!(factor > 0)) usage('Give a positive ratio');
    canvasEvent('wheel', { deltaY: -Math.log(factor) * canvas.clientHeight, offsetX: canvas.clientWidth / 2, offsetY: canvas.clientHeight / 2 });
    await settled(s, waits);
    return state(s).camera;
  },
};

export async function askBare(session: BareSession, words: string[], waits: Waits = {}) {
  const ask = parse(words);
  const verb = served[ask.name];
  if (!verb) usage(`${ask.name} is not in yet on the bare engine. It takes ${verbs.filter(v => v.bare).map(v => v.name).join(', ')}`);
  const value = await verb(session, ask, waits);
  return JSON.parse(JSON.stringify({ at: placeOf(session), value: value ?? null }, (_, v) =>
    typeof v === 'bigint' || typeof v === 'number' && !Number.isFinite(v) ? String(v) :
      ArrayBuffer.isView(v) && !(v instanceof DataView) ? Array.from(v as unknown as ArrayLike<number>) : v));
}
export { served };
