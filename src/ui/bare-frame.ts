/** One frame of the bare engine held and taken apart: its passes, the buffers as they stand after each, and what changed. */
import { SCREEN } from '../engine/flat-scene';
import { kinds, type Draw } from '../engine/flat';
import code from '../engine/shaders/flat.wgsl?raw';
import type { BareSession } from '../session/bare/session';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { decodeRows, layoutOf } from './row-decode.mjs';
import { settled, type Waits } from './bare-agent';
import { base64Of, pngOf } from './png';
import { usage } from './verbs.mjs';

export interface Pass { name: string; reads: string[]; writes: string[]; rows?: Record<string, [before: number, after: number]>; detail?: unknown; ms?: number; bytes?: number }
interface Held { passes: Pass[]; cursor: number; frame: number; words: Map<string, Uint32Array>; counts: Map<string, number>; before?: Held; draws: Draw[] }
const holds = new WeakMap<BareSession, Held>();
const GROUPS = kinds.map(k => k[0]);

const flatOf = (s: BareSession) => s.flat ?? usage('The graphics device is not open yet. Ask again');
const held = (s: BareSession) => s.held && holds.get(s) || usage('No frame is held. Run stop first');

/** The buffers of the picture: their rows as the processor writes them, the chip writes none of them. */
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

/** Draws the frame once more into pictures of its own; on the twin the draws are only counted. */
function replayed(s: BareSession, upTo = Infinity) {
  const flat = flatOf(s), device = s.gpu.lease!.device, size: [number, number] = [s.camera.width, s.camera.height];
  const texture = (label: string, format: GPUTextureFormat) => device.createTexture({ label, size, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  const colour = texture('Look colour', navigator.gpu.getPreferredCanvasFormat()), depth = texture('Look depth', 'depth32float');
  const draws = flat.host.replay(flat.scene, colour.createView(), depth.createView(), upTo);
  return { draws, colour, depth, size, device, drop() { colour.destroy(); depth.destroy(); } };
}

/** Makes the frame of the present eye anew, so that the worker says how, and keeps what it wrote. */
async function capture(s: BareSession, waits: Waits) {
  const before = holds.get(s), flat = flatOf(s);
  s.held = false;
  flat.look = true;
  s.markDirty();
  await settled(s, waits);
  s.held = true;
  if (!flat.answer?.reading.made) usage('The worker has not answered yet. Run stop again');
  const look = replayed(s);
  look.drop();
  const now = buffers(s);
  holds.set(s, { passes: passesOf(s, look.draws), cursor: 0, frame: flat.host.stats.frame, draws: look.draws,
    words: new Map(now.map(b => [b.name, b.words.slice(0, b.count * b.stride)])), counts: new Map(now.map(b => [b.name, b.count])),
    before: before && { ...before, before: undefined } });
}

export async function stop(s: BareSession, waits: Waits) {
  await capture(s, waits);
  return passes(s);
}
export function resume(s: BareSession) {
  s.held = false;
  holds.delete(s);
  s.markDirty();
  return { held: false };
}
export async function step(s: BareSession, waits: Waits, unit = 'frame', name?: string) {
  const h = held(s);
  if (unit === 'frame') { await capture(s, waits); return passes(s); }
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

/** How far each kind was written when a pass had ended. */
function writtenAt(h: Held, passName: string | undefined) {
  if (passName === undefined) return null;
  const at = h.passes.findIndex(p => p.name === passName);
  if (at < 0) usage('Run passes for the names');
  const ends = new Map<string, number>(GROUPS.map(g => [g, 0]));
  for (const p of h.passes.slice(0, at + 1)) for (const [g, [, end]] of Object.entries(p.rows ?? {})) ends.set(g, end);
  return ends;
}

type Row = Record<string, unknown>;
/** What a value of this type of row may not be. */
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

/** Rows of a buffer by its declared type, each with what is wrong in it. */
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

export async function texture(s: BareSession, action: string, name: string | undefined, flags: Record<string, string>) {
  const size = { width: s.camera.width, height: s.camera.height };
  if (action === 'list') return [{ name: 'colour', ...size, format: navigator.gpu.getPreferredCanvasFormat() }, { name: 'depth', ...size, format: 'depth32float' }];
  if (name !== 'colour' && name !== 'depth') usage('Choose colour or depth');
  const h = held(s);
  const at = flags.after !== undefined ? h.passes.findIndex(p => p.name === flags.after) : h.cursor || h.passes.length - 1;
  if (at < 0) usage('Run passes for the names');
  const upTo = h.passes.slice(0, at + 1).filter(p => p.name.startsWith('draw ')).length;
  const look = replayed(s, upTo);
  try {
    const drawn = { name, after: h.passes[at]!.name, ...size, draws: look.draws };
    if (s.gpu.adapter?.info.vendor === 'twin') return { ...drawn, pixels: 'not in yet on the twin, which draws nothing. Open with on soft or chip' };
    const row = Math.ceil(size.width * 4 / 256) * 256;
    const stage = look.device.createBuffer({ size: row * size.height, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const encoder = look.device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: look[name], aspect: name === 'depth' ? 'depth-only' : 'all' }, { buffer: stage, bytesPerRow: row }, [size.width, size.height]);
    look.device.queue.submit([encoder.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    const raw = stage.getMappedRange().slice(0);
    stage.destroy();
    const rgba = new Uint8Array(size.width * size.height * 4), bytes = new Uint8Array(raw), values = new Float32Array(raw);
    const bgra = navigator.gpu.getPreferredCanvasFormat().startsWith('bgra');
    let nonFinite = 0;
    for (let y = 0; y < size.height; y++) for (let x = 0; x < size.width; x++) {
      const to = (y * size.width + x) * 4, from = y * row + x * 4;
      if (name === 'colour') for (let k = 0; k < 3; k++) rgba[to + k] = bytes[from + (bgra ? 2 - k : k)]!;
      else {
        const v = values[from / 4]!;
        if (!Number.isFinite(v)) nonFinite++;
        rgba.fill(Math.round(255 * Math.min(1, Math.max(0, v) ** 0.25)), to, to + 3);
      }
      rgba[to + 3] = 255;
    }
    return { ...drawn, nonFinite, ...name === 'depth' && { scale: 'grey is the fourth root of reversed depth' }, png: base64Of(pngOf(rgba, size.width, size.height)) };
  } finally { look.drop(); }
}

/** The processor's side of the frame. */
export function dump(s: BareSession, kind: string) {
  const flat = flatOf(s), answer = flat.answer;
  if (kind === 'chosen') return answer?.reading.made ? answer.reading.choices : usage('Choices are kept for a held frame. Run stop first');
  if (kind === 'queue') return answer?.queue ?? { note: 'no queue of jobs in this worker: nothing near enough to need one' };
  if (kind === 'spaces') return flat.scene.spaces.map((space, i) => ({ space: i, frame: space.frame.id, cell: space.cell }));
  if (kind === 'bodies') return s.travel?.targets.map(b => ({ ...b })) ?? usage('Visit a star first with go star');
  usage('Choose chosen, queue, spaces or bodies');
}
