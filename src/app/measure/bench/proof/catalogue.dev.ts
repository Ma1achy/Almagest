import { checked } from './checked.dev';
import * as assert from './bits.dev';
import { broken } from '../../../../core/result';
import { draw } from '../../../../core/random/chain';
import { PC_PER_KM, UNIVERSE_CELL_PC } from '../../../../core/physics/frames/coordinates';
import { stream } from '../../../../core/stream';
import { USUAL_UNIVERSE } from '../../../../core/random/universe';
import { BAND_NAMES } from '../../../../universe/census/starlight';
import { add, scale } from '../../../../makers/land/terrain/noise';
import { galaxyScene } from '../../../../session/galaxy/scene';
import { addressOf } from '../../../../session/galaxy/address';
import { HOME } from '../../../../universe/address/home';
import { drawnSeed } from '../../../../universe/address';
import { addressRow, keyOf, mpcOf, NOW, pickRows, placeOf, Sky } from '../../../../universe/catalogue';
import { YEAR_S } from '../../../../universe/time/clock';
import { lightSpeedKmS as C } from '../../../../core/physics/cosmology/numbers';
import { defaultCosmology } from '../../../../core/physics/cosmology';
import { ENTRY_BYTES, type Address, type Cone, type FarEntries, type Place, type Vec3 } from '../../../../universe/interface';
import { between, pickSpot, readEntries, skyTable, spots, type View } from '../../../../universe/sky';
import { isComposed } from '../../../../makers/cosmos/galaxy/scene/galaxy-spec';

const cosmos = defaultCosmology();

export const lightYears = (distanceMpc: number) => distanceMpc * UNIVERSE_CELL_PC / PC_PER_KM / (C * YEAR_S);
export const distanceMpc = (a: Place, b: Place) => Math.hypot(...between(a, b));
export const newSky = (reverse: boolean) => new Sky({ seed: USUAL_UNIVERSE, hostRoom: reverse ? 12e6 : 32e6, fieldRoom: 96e6 });
export const homeOf = (sky: Sky) => checked(sky.recordNow(HOME, cosmos.etaNowMpc)).place;

export interface Stop { id: string; center: Place; fixed?: Address }
export const stepsMpc = [8, 20, 50, 120, 300, 700, 1600, 3600, 8000, 18000];
const directions: Record<string, Vec3> = { A: [1, 0, 0], B: [-0.6, 0.8, 0], C: [1 / 3, -2 / 3, 2 / 3] };

export function randomStop(home: Place, distanceMpc: number, index: number): Stop {
  const seed = stream(USUAL_UNIVERSE, 'proof.far', index);
  const z = 2 * draw(seed, 'proof.z') - 1, angle = 2 * Math.PI * draw(seed, 'proof.phi');
  const radius = Math.sqrt(1 - z * z);
  const direction: Vec3 = [radius * Math.cos(angle), radius * Math.sin(angle), z];
  return { id: 'R' + (index + 1), center: placeOf(add(mpcOf(home), scale(direction, distanceMpc))) };
}

export function route(home: Place): Stop[] {
  const stops: Stop[] = [{ id: 'HOME', center: home, fixed: HOME }];
  for (const [label, direction] of Object.entries(directions)) {
    stepsMpc.forEach((d, i) => stops.push({ id: label + (i + 1), center: placeOf(add(mpcOf(home), scale(direction, d))) }));
  }
  return stops.concat([90000, 900000, 15000000, 120000000].map((d, i) => randomStop(home, d, i)));
}

export function inOrder<T, U>(items: T[], reverse: boolean, ask: (item: T) => U): U[] {
  return reverse ? [...items].reverse().map(ask).reverse() : items.map(ask);
}

function reopen(sky: Sky, rows: FarEntries, reverse: boolean) {
  assert.equal(rows.missing, 0);
  const view = new DataView(rows.gpu);
  const indices = Array.from({ length: rows.count }, (_, i) => i);
  return inOrder(indices, reverse, i => {
    const record = checked(sky.recordNow(addressRow(rows, i), rows.eta[i]!));
    const { galaxy, place, velocity } = record;
    assert.deepEqual([galaxy.name.hi, galaxy.name.lo], Array.from(rows.name.subarray(2 * i, 2 * i + 2)));
    assert.equal(record.eta, rows.eta[i]);
    assert.deepEqual(Float32Array.from(velocity), rows.velocity.subarray(3 * i, 3 * i + 3));
    const light = Float32Array.from(BAND_NAMES, b => galaxy.seen[b]);
    assert.deepEqual(light, rows.light.subarray(i * light.length, (i + 1) * light.length));
    for (let a = 0; a < 3; a++) {
      assert.equal(place.cell[a], view.getInt32(i * ENTRY_BYTES + 4 * a, true));
      assert.equal(place.offset[a], rows.offset[i * 3 + a]! * UNIVERSE_CELL_PC);
    }
    return record;
  });
}


export const radiusMpc = 6, leastHaloMsun = 1e10;
const shiftsMpc: [Vec3, Vec3] = [[0.35, -0.25, 0.20], [-0.30, 0.40, -0.15]];

export function neighbourhood(sky: Sky, stop: Stop, reverse: boolean) {
  const eye = placeOf(add(mpcOf(stop.center), shiftsMpc[Number(reverse)]!));
  if (reverse && stop.fixed) checked(sky.recordNow(stop.fixed, cosmos.etaNowMpc));
  const nearby = sky.around(eye, radiusMpc + distanceMpc(eye, stop.center), NOW, leastHaloMsun);
  const inside = readEntries(nearby, stop.center, nearby.count).filter(s => Math.hypot(...s.at) <= radiusMpc);
  const rows = pickRows(nearby, inside.map(s => s.row));
  const galaxies = reopen(sky, rows, reverse);
  assert.requireValue(galaxies.length, 'Empty sphere at ' + stop.id);
  for (const record of galaxies) {
    if (stop.fixed && keyOf(record.address) !== keyOf(stop.fixed)) continue;
    const params = galaxyScene(record.galaxy, drawnSeed(USUAL_UNIVERSE, record.address));
    if (!isComposed(params)) return { rows, galaxies, record, params };
  }
  broken('No eligible galaxy in the listing at ' + stop.id);
}

export function sighting(sky: Sky, home: Place, reverse: boolean) {
  const cone: Cone = {
    origin: home, etaNow: cosmos.etaNowMpc, s: 1, apex: home, axis: [1, 0, 0],
    cosHalf: Math.cos(0.004), chi: [1035, 1060], cut: { magnitude: 21.5 },
  };
  const view: View = {
    width: 1024, height: 1024, focal: 512 / Math.tan(Math.acos(cone.cosHalf)), eye: [0, 0, 0],
    rotation: [0, 1, 0, 0, 0, -1, -1, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  };
  const shift: Vec3 = reverse ? [-0.12, 0.18, -0.08] : [0.15, -0.10, 0.05];
  const neighbour = { ...cone, apex: placeOf(add(mpcOf(home), shift)), cosHalf: Math.cos(0.005) };
  const [rows, nearby] = inOrder([cone, neighbour], reverse, c => sky.look(c));
  assert.requireValue(rows && nearby);
  const records = reopen(sky, rows, reverse);
  const list = readEntries(rows, home);
  const visible = spots(view, list);
  const target = visible.find(s => records[s.seen.row]!.address.path.length === 1);
  assert.requireValue(target && target.flux > 0 && target.seen.fade > 0);
  const picked = pickSpot(visible, target.x, target.y);
  assert.equal(picked, target);
  const { data, counts } = skyTable(view, list, [0.65, 0.55, 0.45], 0, new Set());
  assert.equal(counts.galaxies, visible.length);
  const address = addressOf(target.seen.key), seen = records[target.seen.row]!;
  assert.deepEqual(address, seen.address);
  const other = readEntries(nearby, home).find(s => s.key === target.seen.key);
  assert.requireValue(other);
  const fromHome = pickRows(rows, [target.seen.row]), fromNext = pickRows(nearby, [other.row]);
  assert.deepEqual(fromNext.gpu, fromHome.gpu);
  assert.deepEqual(reopen(sky, fromNext, reverse), [seen]);
  const today = checked(sky.recordNow(address, cosmos.etaNowMpc));
  assert.deepEqual(today.galaxy.name, seen.galaxy.name);
  assert.requireValue(seen.eta < today.eta && seen.galaxy.z > 0);
  const stop: Stop = { id: 'CONE', center: today.place, fixed: address };
  return { rows, records, data, counts, seen, today, stop, distanceMpc: target.distance };
}
