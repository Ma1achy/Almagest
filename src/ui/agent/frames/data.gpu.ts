import { drawsNothing as nothingDrawn } from '../../../engine/render/gpu/processor';
import { kinds, type Draw } from '../../../engine/render/debug-picture/draws';
import { flat as code } from '../../../engine/render/debug-picture/code';
import type { BareSession } from '../../../session/index';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { lateness, turnOf, type Waits } from '../settled';
import { settledOrFail } from '../settled.dev';
import { noteFault } from '../../../core/workers/spawn';
import { until } from '../../flight/moves.dev';
import { colourOf, withPixels, replayFrame } from '../../picture/replay.gpu';
import { base64Of, pngOf } from '../../picture/png.dev';
import { usage } from '../../verbs.mjs';
import { readRows, depthGrey, rowBytesOf } from './values.dev';
import { poseOf } from '../../flight/moves.dev';
import { addressOfVisit } from '../../../session/inquiry/visit-address';
import { selectedView } from '../../../engine/render/views/view-choice.dev';
import { lateKinds } from '../../../session/inquiry/survey/kinds';
import { USUAL_UNIVERSE } from '../../../core/random/universe';
import type { HostReading } from '../../../engine/render/frame/hosts';

export interface Pass { name: string; reads: string[]; writes: string[]; rows?: Record<string, [before: number, after: number]>; detail?: unknown; ms?: number; bytes?: number }
interface Held { isApart: boolean; passes: Pass[]; hosts: readonly Pick<HostReading, 'name' | 'reads' | 'writes'>[]; cursor: number; frame: number; words: Map<string, Uint32Array>; counts: Map<string, number>; before?: Held; draws: Draw[] }
const holds = new WeakMap<BareSession, Held>();
const GROUPS = kinds.map(k => k[0]);

const flatOf = (s: BareSession) => s.flat ?? usage('The graphics device is not open yet. Ask again');
const held = (s: BareSession) => s.held && holds.get(s) || usage('No frame is held. Run stop first');

function formatNameOf(type: unknown): string {
  if (typeof type === 'object' && type !== null && 'format' in type) {
    const fmt = type.format;
    if (typeof fmt === 'object' && fmt !== null && 'name' in fmt && typeof fmt.name === 'string') return fmt.name;
  }
  return 'unknown';
}

function buffers(s: BareSession) {
  const flat = flatOf(s), declared = new WgslReflect(code).storage;
  return Array.from(flat.host.held(), ({ name, binding, bytes, rows }) => {
    const own = rows ?? flat.scene.groups[GROUPS.indexOf(name as typeof GROUPS[number])]!;
    const formatName = formatNameOf(declared.find(v => v.binding === binding)?.type);
    return { name, type: formatName, stride: own.stride, count: own.count, words: own.words, chipBytes: bytes, rowBytes: own.stride * 4 };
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

export function replayed(s: BareSession, upTo = Infinity) {
  const opened = replayFrame(s, upTo);
  return opened.ok ? opened.value : usage(opened.error.message);
}

// source: OURS, a worker that has long work in hand is not waited for: the frame is held without its passes
const APART_MS = 20_000;

async function capture(s: BareSession, waits: Waits, atCapture?: () => void) {
  const flat = flatOf(s);
  await until(s, waits, () => !flat.saturated, 30_000);
  atCapture?.();
  const was = flat.answer;
  flat.look = true;
  s.held = false;
  s.markDirty();
  s.frame(s.camera.width, s.camera.height);
  const asked = performance.now();
  const isApart = () => flat.answer !== was && !!flat.answer?.reading.made && !flat.look;
  // source: the flights to the Earth and to Mars on the chip (2 January 2027, 1cbbf2d8a8), a page that was held at once drew no frame, so that rows of an answer too large for one frame never came in, and it stood for the whole of APART_MS
  while (!isApart() && performance.now() - asked < APART_MS) {
    await turnOf(waits);
    if (flat.answer !== was && !flat.look && !flat.answer?.reading.made) { flat.look = true; s.markDirty(); }
  }
  s.held = true;
  if (!flat.answer) { s.held = false; usage('There is no picture yet to hold. Ask again'); }
  flat.draw(flat.scene, s.camera, s.flightFrames(), true, performance.now())?.catch((error: unknown) => { noteFault('The held frame', String(error)); });
  rememberHold(s, isApart());
}

export function rememberHold(s: BareSession, isApart: boolean) {
  const before = holds.get(s), flat = flatOf(s);
  const look = replayed(s);
  look.drop();
  const now = buffers(s);
  const hosts = flat.host.picture.readings.map(({ name, reads, writes }) => ({ name, reads, writes }));
  holds.set(s, { isApart, passes: passesOf(s, look.draws), hosts, cursor: 0, frame: flat.host.stats.frame, draws: look.draws,
    words: new Map(now.map(b => [b.name, b.words.slice(0, b.count * b.stride)])), counts: new Map(now.map(b => [b.name, b.count])),
    before: before && { ...before, before: undefined } });
}

function lateOf(s: BareSession) {
  const { late } = lateness(s);
  return late.length ? { count: flatOf(s).numbers.late, kinds: lateKinds(late), what: late } : null;
}

export async function stop(s: BareSession, waits: Waits, withinS = 0, atCapture?: () => void) {
  if (withinS > 0) await until(s, waits, () => !flatOf(s).waiting && !lateness(s).late.length, withinS * 1000);
  await capture(s, waits, atCapture);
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
  return { frame: h.frame, cursor: h.cursor, at: h.passes[h.cursor]!.name, passes: h.passes, hosts: h.hosts };
}

function writtenAt(h: Held, passName: string | undefined) {
  if (passName === undefined) return null;
  const at = h.passes.findIndex(p => p.name === passName);
  if (at < 0) usage('Run passes for the names');
  const ends = new Map<string, number>(GROUPS.map(g => [g, 0]));
  for (const p of h.passes.slice(0, at + 1)) for (const [g, [, end]] of Object.entries(p.rows ?? {})) ends.set(g, end);
  return ends;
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
  const decodeType = flags.as || b.type;
  const rowBytes = flags.as ? rowBytesOf(flags.as) : b.rowBytes;
  const totalRows = flags.as ? Math.floor((count * b.rowBytes) / rowBytes) : count;
  const maxRows = Math.floor(b.words.byteLength / rowBytes);
  const [first, end] = flags.rows ? flags.rows.split(':').map(Number) as [number, number] : [0, Math.min(totalRows, 64)];
  if (end > maxRows) usage('Choose --rows within 0:' + maxRows);
  return { name: b.name, type: b.type, ...flags.as && { as: decodeType }, after, count: totalRows, first, omitted: Math.max(0, totalRows - (end - first)),
    rows: readRows(b.words, b.type, b.stride, first, end, count, spaces, flags.as) };
}

const TWIN = 'The twin draws nothing, so there is no picture. Open with on soft or chip';
const drawsNothing = (s: BareSession) => nothingDrawn(s.gpu.adapter?.info);

async function colourPng(look: ReturnType<typeof replayed>) {
  const read = await colourOf(look);
  if (!read.ok) usage(read.error.message);
  const { picture, litPixels } = read.value;
  return { litPixels, png: base64Of(await pngOf(picture.data, picture.width, picture.height)) };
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
    if (flags.format !== undefined && flags.format !== 'png' && flags.format !== 'f32') usage('Use --format png or f32');
    const rawFloat = flags.format === 'f32';
    const drawn = { name, after: h.passes[at]!.name, ...size, draws: look.draws };
    if (name === 'colour') {
      if (!rawFloat) return { ...drawn, ...await colourPng(look) };
      const read = await colourOf(look);
      if (!read.ok) usage(read.error.message);
      const { picture, litPixels } = read.value;
      const floats = new Float32Array(picture.data.length);
      for (let i = 0; i < picture.data.length; i++) floats[i] = picture.data[i]! / 255;
      return { ...drawn, litPixels, format: 'rgba32float', channels: 4, f32: base64Of(new Uint8Array(floats.buffer, floats.byteOffset, floats.byteLength)) };
    }
    const read = await withPixels(look, look.depth, 'depth-only', (mapped, row) => {
      const raw = mapped.getMappedRange(), values = new Float32Array(size.width * size.height);
      for (let y = 0; y < size.height; y++) values.set(new Float32Array(raw, y * row, size.width), y * size.width);
      return { values, ...depthGrey(values) };
    });
    if (!read.ok) usage(read.error.message);
    const { values, grey, ...numbers } = read.value;
    if (rawFloat) {
      return { ...drawn, ...numbers, format: 'r32float', channels: 1, f32: base64Of(new Uint8Array(values.buffer, values.byteOffset, values.byteLength)) };
    }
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
    const capture = !isHeld ? { seed: s.obs.universeSeed ?? USUAL_UNIVERSE, moment: String(s.clock.now), address: addressOfVisit(s),
      camera: poseOf(s), exposure: { displayGain: flatOf(s).host.light.gain }, view: s.debug.system || selectedView(s) } : undefined;
    return { width: taken.size[0], height: taken.size[1], held: isHeld, late, draws: taken.draws, ...await colourPng(taken),
      ...capture && { capture },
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
