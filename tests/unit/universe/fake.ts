import type { CameraState } from '../../../src/engine/render/camera/flight/state';
import type { SurveyPresetId } from '../../../src/makers/cosmos/galaxy/types';
import type { ObsState } from '../../../src/makers/cosmos/galaxy/obs';
import { USUAL_UNIVERSE } from '../../../src/core/random/universe';
import { HOME } from '../../../src/session/universe';
import { readFileSync } from 'node:fs';
import { galaxy } from '../../../src/universe/census/galaxy';
import { pathOf } from '../../../src/universe/census/population';
import { BAND_NAMES } from '../../../src/universe/census/starlight';
import { defaultCosmology } from '../../../src/core/physics/cosmology';
import { ENTRY_BYTES, KNOTS, type Address, type FarEntries, type GalaxyRecord, type Vec3 } from '../../../src/universe/interface';
import { axisOf, beyond, packEntry, placeEntry, turnOf } from '../../../src/universe/time/light';
import type { Call, Post, Reply } from '../../../src/universe/web/pool';
import { keyOf } from '../../../src/universe/sky/index';
import { pickRows } from '../../../src/universe/catalogue/index';

const cosmos = defaultCosmology();

const eight = JSON.parse(readFileSync('tools/studies/objects/galaxy-census/eight.json', 'utf8')) as { what: string; hi: number; lo: number; halo: number; z: number; t: number; infall: number | null }[];
export interface Kept { at: Address; what: string; /** Mpc from home. */ place: Vec3 }
export const HOME_AT: Address = HOME;
export const KEPT: Kept[] = [
  { at: HOME_AT, what: 'spiral', place: [0, 0, 0] },
  { at: { level: 9, cell: [50, 160, 40], path: [1] }, what: 'edge', place: [0.2, 0.7, -0.3] },
  { at: { level: 9, cell: [50, 160, 41], path: [0, 16789504] }, what: 'elliptical', place: [3, 14, -4] },
  { at: { level: 11, cell: [214, 668, 154], path: [0] }, what: 'dwarf', place: [-0.3, 0.9, 0.1] },
];
const CELL: Vec3 = [40, 173, 50];
const made = KEPT.map(k => { const q = eight.find(e => e.what === k.what)!, name = { hi: q.hi, lo: q.lo }; return { ...k, g: galaxy({ name, path: pathOf(name, q.halo, q.z), t: q.t, infall: q.infall ?? undefined }) }; });
const placed = (p: Vec3) => { const cell = p.map((x, i) => CELL[i]! + Math.round(x)) as Vec3; return { cell, offset: p.map(x => (x - Math.round(x)) * 1e6) as Vec3 }; };
export function record(at: Address): GalaxyRecord {
  const m = made.find(q => keyOf(q.at) === keyOf(at));
  if (!m) throw new RangeError('No halo at that address');
  return { galaxy: m.g, address: at, place: placed(m.place), velocity: [0, 0, 0], axis: axisOf(m.g.name), turn: turnOf(m.g.name), eta: cosmos.etaNowMpc, ...beyond(m.g) };
}
export function entries(): FarEntries {
  const n = made.length, gpu = new ArrayBuffer(n * ENTRY_BYTES), v = new DataView(gpu), e = { count: n, missing: 0, gpu, name: new Uint32Array(2 * n), light: new Float32Array(8 * n), rank: new Float32Array(n).fill(10), eta: new Float64Array(n).fill(cosmos.etaNowMpc), address: new Int32Array(7 * n).fill(-1), offset: new Float64Array(3 * n), velocity: new Float32Array(3 * n) };
  made.forEach((m, i) => {
    const p = placed(m.place); packEntry(m.g, v, i * ENTRY_BYTES, false); placeEntry(v, i * ENTRY_BYTES, p.cell, p.offset.map(x => x / 1e6) as Vec3, 0, 1);
    e.offset.set(p.offset.map(x => x / 1e6), 3 * i); e.name.set([m.g.name.hi, m.g.name.lo], 2 * i); e.light.set(BAND_NAMES.map(b => m.g.seen[b]), 8 * i); e.address.set([m.at.level, ...m.at.cell, ...m.at.path], 7 * i);
  });
  return e;
}
export function fake(asked: Call[] = [], most: () => FarEntries = entries): Post {
  const p: Post = { postMessage(m) {
    const { id, method, args } = m as Call; asked.push(m as Call);
    if (method === 'open') return;
    queueMicrotask(() => {
      const reply = (r: Omit<Reply, 'id'>) => p.onmessage?.({ data: { id, ...r } });
      if (method === 'load') { reply({ value: { ok: true, value: undefined } }); return; }
      if (method === 'stream') { const e = most(), half = Math.ceil(e.count / 2), rows = Array.from({ length: e.count }, (_, i) => i); for (const some of [rows.slice(0, half), rows.slice(half)]) if (some.length) reply({ value: pickRows(e, some), more: true }); reply({}); return; }
      try { reply({ value: method === 'look' ? entries() : method === 'record' ? { ok: true, value: record(args[0] as Address) } : method === 'mean' ? new Float32Array(8 * KNOTS.length).fill(1e6) : null }); } catch (e) { reply({ error: (e as Error).message }); }
    });
  }, onmessage: null };
  return p;
}

export function openHome(
  s: {
    setInstrument: (instrument: { surveyPreset?: SurveyPresetId; obs?: Partial<ObsState> }) => void;
    setCamera: (patch: Partial<CameraState>) => void;
  },
  width: number,
  height: number,
) {
  s.setInstrument({ obs: { universeSeed: USUAL_UNIVERSE, universeAt: keyOf(HOME), redshiftZ: 0,
    enableDeepField: true, freezeDetectorNoise: true, presentMode: 1, shaderDebugMode: 0, cameraPreset: 'ideal_space' } });
  s.setCamera({ mode: 'fly', width, height, fovYDeg: 60, winding: 1, digitalZoom: 1, flyVel: [0, 0, 0], flyPos: [0, 0, 0] });
}

