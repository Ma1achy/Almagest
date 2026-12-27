import { SCREEN } from '../../engine/debug-picture/scene';
import { kinds, type Draw } from '../../engine/debug-picture/pass';
import code from '../../engine/debug-picture/pass.wgsl?raw';
import type { BareSession } from '../../session/index';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { decodeRows, layoutOf } from '../drawing/rows/decode.mjs';
import { lateness, settledOrFail, turnOf, type Waits } from './settled';
import { noteFault } from '../../core/spawn';
import { until } from '../flight/moves';
import { NEAR_M } from '../../engine/debug-picture/view';
import { base64Of, pngOf } from '../picture/png';
import { usage } from '../verbs.mjs';

export interface Pass { name: string; reads: string[]; writes: string[]; rows?: Record<string, [before: number, after: number]>; detail?: unknown; ms?: number; bytes?: number }
interface Held { isApart: boolean; passes: Pass[]; cursor: number; frame: number; words: Map<string, Uint32Array>; counts: Map<string, number>; before?: Held; draws: Draw[] }
const holds = new WeakMap<BareSession, Held>();
const GROUPS = kinds.map(k => k[0]);

const flatOf = (s: BareSession) => s.flat ?? usage('The graphics device is not open yet. Ask again');
const held = (s: BareSession) => s.held && holds.get(s) || usage('No frame is held. Run stop first');

function buffers(s: BareSession) {
  const flat = flatOf(s), declared = new WgslReflect(code).storage;
  return Array.from(flat.host.held(), ({ name, binding, bytes, rows }) => {
    const own = rows ?? flat.scene.groups[GROUPS.indexOf(name as typeof GROUPS[number])]!;
    const type = declared.find(v => v.binding === binding)!.type as unknown as { format: { name: string } };
    return { name, type: type.format.name, stride: own.stride, count: own.count, words: own.words, chipBytes: bytes, rowBytes: own.stride * 4 };
  });
}

function passesOf(s: BareSession, draws: Draw[]): Pass[] {
  const flat = flatOf(s), answer = flat.answer!, { reading } = answer, made = reading.made ?? [];
  const passes: Pass[] = [
    { name: 'ask', reads: ['world'], writes: ['candidates'], detail: { asked: reading.asked }, ms: reading.ms.ask },
    { name: 'choose', reads: ['candidates'], writes: ['chosen'], detail: { chosen: reading.chosen, over: reading.over }, ms: reading.ms.choose },
  ];
  let ends = GROUPS.map(() => 0);
  const rowsTo = (next: number[]) => {
    const rows = Object.fromEntries(GROUPS.flatMap((g, i) => next[i] !== ends[i] ? [[g, [ends[i]!, next[i]!] as [number, number]]] : []));
    ends = next;
    return rows;
  };
  for (let i = 0; i < made.length;) {
    const { level } = made[i]!;
    let j = i;
    while (made[j + 1]?.level === level) j++;
    const rows = rowsTo(made[j]!.ends);
    passes.push({ name: 'make ' + level, reads: ['chosen'], writes: Object.keys(rows), rows, detail: { items: made.slice(i, j + 1).map(m => m.address) } });
    i = j + 1;
  }
  const rows = rowsTo(flat.scene.groups.map(g => g.count));
  passes.push({ name: 'finish', reads: ['chosen'], writes: Object.keys(rows), rows, detail: { late: reading.late, faults: reading.faults } });
  passes.push({ name: 'view', reads: ['camera', 'spaces'], writes: ['Flat view'] });
  passes.push({ name: 'upload', reads: GROUPS.slice(), writes: GROUPS.slice(), bytes: flat.host.stats.written, detail: { allocatedRowBytes: reading.allocatedRowBytes } });
  for (const d of draws) passes.push({ name: 'draw ' + d.name, reads: ['Flat view', d.name.replace(/ \d+$/, '')], writes: ['colour', 'depth'], detail: { rows: d.rows } });
  return passes;
}

function replayed(s: BareSession, upTo = Infinity) {
  const flat = flatOf(s), device = s.gpu.lease!.device, size: [number, number] = [s.camera.width, s.camera.height];
  const texture = (label: string, format: GPUTextureFormat) => device.createTexture({ label, size, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const colour = texture('Look colour', navigator.gpu.getPreferredCanvasFormat()), depth = texture('Look depth', 'depth32float');
  const draws = flat.host.replay(flat.scene, colour.createView(), depth.createView(), upTo);
  return { draws, colour, depth, size, device, drop() { colour.destroy(); depth.destroy(); } };
}

// source: OURS, a worker that has long work in hand is not waited for: the frame is held without its passes
const APART_MS = 20_000;

async function capture(s: BareSession, waits: Waits) {
  const before = holds.get(s), flat = flatOf(s);
  await until(s, waits, () => !flat.saturated, 30_000);
  const was = flat.answer;
  flat.look = true;
  s.held = false;
  s.markDirty();
  s.frame(s.camera.width, s.camera.height);
  s.held = true;
  const asked = performance.now();
  const isApart = () => flat.answer !== was && !!flat.answer?.reading.made && !flat.look;
  while (!isApart() && performance.now() - asked < APART_MS) await turnOf(waits);
  if (!flat.answer) { s.held = false; usage('There is no picture yet to hold. Ask again'); }
  flat.draw(flat.scene, s.camera, s.flightFrames(), true, performance.now())?.catch((error: unknown) => { noteFault('The held frame', String(error)); });
  const look = replayed(s);
  look.drop();
  const now = buffers(s);
  holds.set(s, { isApart: isApart(), passes: passesOf(s, look.draws), cursor: 0, frame: flat.host.stats.frame, draws: look.draws,
    words: new Map(now.map(b => [b.name, b.words.slice(0, b.count * b.stride)])), counts: new Map(now.map(b => [b.name, b.count])),
    before: before && { ...before, before: undefined } });
}

function lateOf(s: BareSession) {
  const { late } = lateness(s);
  return late.length ? { count: flatOf(s).numbers.late, what: late.slice(0, 16) } : null;
}

export async function stop(s: BareSession, waits: Waits, withinS = 0) {
  if (withinS > 0) await until(s, waits, () => !flatOf(s).waiting && !lateness(s).late.length, withinS * 1000);
  await capture(s, waits);
  const late = lateOf(s);
  return { held: true, late, ...!held(s).isApart && { notIn: 'The worker is busy and has not said how it made this frame: look gives its picture, the passes of making are missing' }, ...late && { next: 'Held as it stands. To wait for what is late: run, then stop --within 30' }, ...passes(s) };
}
export function resume(s: BareSession) {
  const changed = s.held;
  s.held = false;
  holds.delete(s);
  s.markDirty();
  return { held: false, changed };
}
export async function step(s: BareSession, waits: Waits, unit = 'frame', name?: string) {
  const h = held(s);
  if (unit === 'frame') {
    const before = h.frame;
    await capture(s, waits);
    return { drawn: flatOf(s).host.stats.frame !== before, late: lateOf(s), ...passes(s) };
  }
  if (unit !== 'pass') usage('Use step frame or step pass [NAME]');
  const at = name ? h.passes.findIndex(p => p.name === name) : h.cursor + 1;
  if (at < 0 || at >= h.passes.length) usage(name ? 'Run passes for the names' : 'That was the last pass. Use step pass NAME or step frame');
  h.cursor = at;
  return { cursor: at, pass: h.passes[at], of: h.passes.length };
}
export function passes(s: BareSession) {
  const h = held(s);
  return { frame: h.frame, cursor: h.cursor, at: h.passes[h.cursor]!.name, passes: h.passes };
}

function writtenAt(h: Held, passName: string | undefined) {
  if (passName === undefined) return null;
  const at = h.passes.findIndex(p => p.name === passName);
  if (at < 0) usage('Run passes for the names');
  const ends = new Map<string, number>(GROUPS.map(g => [g, 0]));
  for (const p of h.passes.slice(0, at + 1)) for (const [g, [, end]] of Object.entries(p.rows ?? {})) ends.set(g, end);
  return ends;
}

type Row = Record<string, unknown>;
const RANGES: Record<string, (row: Row, spaces: number) => (string | false)[]> = {
  Point: (r, spaces) => [r.frame !== SCREEN && (r.frame as number) >= spaces && 'frame past the spaces'],
  Mark: (r, spaces) => [...RANGES.Point!(r.point as Row, spaces), (r.shape as number) > 4 && 'shape out of range',
    ...['sizePx', 'leastPx', 'diameterM'].map(k => (r[k] as number) < 0 && k + ' below zero')],
  Letter: (r, spaces) => [...RANGES.Point!(r.point as Row, spaces), ((r.size as number) & 255) > 8 && 'glyph too wide', (r.size as number) >>> 8 > 16 && 'glyph too high'],
  View: r => [!((r.pixelX as number) > 0) && 'pixelX not above zero', !((r.metres as number) > 0) && 'metres not above zero'],
};
const notFinite = (v: unknown, path: string): string[] => typeof v === 'string' ? [path + ' is ' + v] :
  Array.isArray(v) ? v.flatMap((x, i) => notFinite(x, path + '[' + i + ']')) :
    typeof v === 'object' && v ? Object.entries(v).flatMap(([k, x]) => notFinite(x, path ? path + '.' + k : k)) : [];

export function readRows(words: Uint32Array, type: string, stride: number, first: number, end: number, count: number, spaces: number) {
  const layout = layoutOf(type, [code]);
  const bytes = words.slice(first * stride, end * stride).buffer;
  return (decodeRows(bytes, layout).rows as Row[]).map((value, i) => {
    const marks = [...notFinite(value, ''), ...RANGES[type]?.(value, spaces).filter(Boolean) as string[] ?? [], ...first + i >= count ? ['past the count'] : []];
    return { row: first + i, ...value, ...marks.length && { marks } };
  });
}

export function buffer(s: BareSession, action: string, name: string, flags: Record<string, string>) {
  const h = s.held ? holds.get(s) : undefined, all = buffers(s), spaces = flatOf(s).scene.spaces.length;
  const changed = (b: typeof all[number]) => {
    const was = h?.before?.words.get(b.name);
    if (!was) return undefined;
    const now = h!.words.get(b.name)!, rows: number[] = [];
    for (let r = 0; r < Math.max(was.length, now.length) / b.stride; r++)
      for (let k = r * b.stride; k < (r + 1) * b.stride; k++) if (was[k] !== now[k]) { rows.push(r); break; }
    return { rows: rows.length, first: rows.slice(0, 16) };
  };
  if (action === 'list') return all.map(b => {
    const faulty = readRows(b.words, b.type, b.stride, 0, b.count, b.count, spaces).filter(r => r.marks);
    return { name: b.name, type: b.type, rows: b.count, rowBytes: b.rowBytes, bytes: b.count * b.rowBytes, chipBytes: b.chipBytes,
      writers: h?.passes.filter(p => p.writes.includes(b.name)).map(p => p.name), readers: h?.passes.filter(p => p.reads.includes(b.name)).map(p => p.name),
      faults: faulty.length, firstFaults: faulty.slice(0, 4).map(r => ({ row: r.row, marks: r.marks })), changedSinceLastFrame: changed(b) };
  });
  const b = all.find(x => x.name.toLowerCase() === name.toLowerCase()) ?? usage('Choose ' + all.map(x => x.name).join(', '));
  const after = flags.after ?? (h && h.cursor ? h.passes[h.cursor]!.name : undefined);
  const written = after === undefined ? null : writtenAt(h ?? usage('Hold a frame with stop before --after'), after);
  const count = written?.get(b.name) ?? (written && b.name === 'Flat view' && h!.passes.findIndex(p => p.name === after) < h!.passes.findIndex(p => p.name === 'view') ? 0 : b.count);
  const [first, end] = flags.rows ? flags.rows.split(':').map(Number) as [number, number] : [0, Math.min(count, 64)];
  if (end * b.stride > b.words.length) usage('Choose --rows within 0:' + Math.floor(b.words.length / b.stride));
  return { name: b.name, type: b.type, after, count, first, omitted: Math.max(0, count - (end - first)),
    rows: readRows(b.words, b.type, b.stride, first, end, count, spaces) };
}

const TWIN = 'The twin draws nothing, so there is no picture. Open with on soft or chip';
const drawsNothing = (s: BareSession) => s.gpu.adapter?.info.vendor === 'twin';

async function pixelsOf(look: ReturnType<typeof replayed>, texture: GPUTexture, aspect: GPUTextureAspect) {
  const [width, height] = look.size, row = Math.ceil(width * 4 / 256) * 256;
  const stage = look.device.createBuffer({ size: row * height, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const encoder = look.device.createCommandEncoder();
  encoder.copyTextureToBuffer({ texture, aspect }, { buffer: stage, bytesPerRow: row }, look.size);
  look.device.queue.submit([encoder.finish()]);
  await stage.mapAsync(GPUMapMode.READ);
  const raw = stage.getMappedRange().slice(0);
  stage.destroy();
  return { raw, row };
}

async function colourPng(look: ReturnType<typeof replayed>) {
  const [width, height] = look.size, { raw, row } = await pixelsOf(look, look.colour, 'all'), bytes = new Uint8Array(raw), rgba = new Uint8Array(width * height * 4);
  const bgra = navigator.gpu.getPreferredCanvasFormat().startsWith('bgra');
  let lit = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const to = (y * width + x) * 4, from = y * row + x * 4;
    for (let k = 0; k < 3; k++) rgba[to + k] = bytes[from + (bgra ? 2 - k : k)]!;
    rgba[to + 3] = 255;
    if (rgba[to]! | rgba[to + 1]! | rgba[to + 2]!) lit++;
  }
  return { litPixels: lit, png: base64Of(await pngOf(rgba, width, height)) };
}

export function depthGrey(values: ArrayLike<number>) {
  let least = Infinity, most = 0, nonFinite = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v)) nonFinite++;
    else if (v > 0) { least = Math.min(least, v); most = Math.max(most, v); }
  }
  const span = Math.log(most / least) || 1;
  const grey = Uint8Array.from(values, v => v > 0 && Number.isFinite(v) ? Math.round(64 + 191 * Math.log(v / least) / span) : 0);
  // source: engine/debug-picture/view.ts, reversed infinite projection: depth is the near plane's distance over the distance
  const metres = (v: number) => NEAR_M / v;
  return { grey, nonFinite, drawn: most > 0, ...most > 0 && { nearestM: metres(most), farthestM: metres(least) } };
}

export async function texture(s: BareSession, action: string, name: string | undefined, flags: Record<string, string>) {
  const size = { width: s.camera.width, height: s.camera.height };
  if (action === 'list') return [{ name: 'colour', ...size, format: navigator.gpu.getPreferredCanvasFormat() }, { name: 'depth', ...size, format: 'depth32float' }];
  if (name !== 'colour' && name !== 'depth') usage('Choose colour or depth');
  const h = held(s);
  const at = flags.after !== undefined ? h.passes.findIndex(p => p.name === flags.after) : h.cursor || h.passes.length - 1;
  if (at < 0) usage('Run passes for the names');
  if (drawsNothing(s)) usage(TWIN);
  const upTo = h.passes.slice(0, at + 1).filter(p => p.name.startsWith('draw ')).length;
  const look = replayed(s, upTo);
  try {
    const drawn = { name, after: h.passes[at]!.name, ...size, draws: look.draws };
    if (name === 'colour') return { ...drawn, ...await colourPng(look) };
    const { raw, row } = await pixelsOf(look, look.depth, 'depth-only');
    const values = new Float32Array(size.width * size.height);
    for (let y = 0; y < size.height; y++) values.set(new Float32Array(raw, y * row, size.width), y * size.width);
    const { grey, ...numbers } = depthGrey(values);
    const rgba = new Uint8Array(size.width * size.height * 4);
    grey.forEach((v, i) => { rgba.fill(v, i * 4, i * 4 + 3); rgba[i * 4 + 3] = 255; });
    return { ...drawn, ...numbers, scale: 'grey 255 nearest to 64 farthest by the logarithm of distance, black nothing', png: base64Of(await pngOf(rgba, size.width, size.height)) };
  } finally { look.drop(); }
}

export async function look(s: BareSession, waits: Waits, mostMs?: number) {
  if (drawsNothing(s)) usage(TWIN);
  const isHeld = s.held && holds.has(s);
  if (!isHeld) {
    s.markDirty();
    await settledOrFail(s, waits, mostMs);
  }
  const { late } = lateness(s), taken = replayed(s);
  try {
    return { width: taken.size[0], height: taken.size[1], held: isHeld, late, draws: taken.draws, ...await colourPng(taken),
      ...isHeld && { summary: { held: true, late: late.length ? late.join(', ') : 'nothing' },
        findings: late.length ? [{ severity: 'warning', text: 'The held frame as it stood. Late then: ' + late.join(', '), value: late.length, next: 'run' }] : [] } };
  } finally { taken.drop(); }
}

const bodyUnits = { mass: 'kg', radius: 'm', temperature: 'K', day: 's', tilt: 'rad', lean: 'rad', turn: 'rad', warmth: 'K', air: 'Pa' } as const;
function bodiesOf(s: BareSession, asked: string | undefined) {
  const bodies = s.travel?.targets;
  if (!bodies) return usage('Visit a star first with go star');
  const names = asked?.split(',');
  const wrong = names?.find(name => !bodies.some(b => name in b));
  if (wrong) usage(`A body has no ${wrong}. It has ${Object.keys(bodies[0]!).join(', ')}`);
  const rows = bodies.map(b => names ? Object.fromEntries(Object.entries(b).filter(([name]) => names.includes(name))) : { ...b });
  const units = Object.fromEntries(Object.entries(bodyUnits).filter(([name]) => !names || names.includes(name)));
  return { rows, units, summary: { count: rows.length } };
}
export function dump(s: BareSession, kind: string, fields?: string) {
  const flat = flatOf(s), answer = flat.answer;
  if (kind === 'chosen') return answer?.reading.made ? answer.reading.choices : usage('Choices are kept for a held frame. Run stop first');
  if (kind === 'queue') return answer?.queue ?? { note: 'no queue of jobs in this worker: nothing near enough to need one' };
  if (kind === 'spaces') return flat.scene.spaces.map((space, i) => ({ space: i, frame: space.frame.id, cell: space.cell }));
  if (kind === 'bodies') return bodiesOf(s, fields);
  if (kind === 'system') return s.travel?.stars.system ?? usage('Visit a star first with go star');
  usage('Choose chosen, queue, spaces, bodies or system');
}
