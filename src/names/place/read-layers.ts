import { bad, need, getBig, getText, getF32, getLawValue, getPositiveLawValue } from './fields';
import { getSystem } from './system';
import { finite3 } from '../../core/math/geometry/finite3';
import { WORLD } from './description/text';
import { USUAL_UNIVERSE, isUniverse } from '../../core/random/universe';
import { commonIn, cosmicKeyById, cosmicSystemKey, isLawInRange, lawKeyById, NONE, setCommon, type Settings } from '../../universe/common';
import { readBits, type Reading, BitReader } from '../picture/bits';
import type { Layers } from '../picture/words';
import { packGalaxy, unpackGalaxy } from '../saving/pack';
import { type Vector3 } from './where';
import { FORMAT, PLACE, NAMED, sceneKeys } from './description/format';
import type { PlaceCamera, PlaceRecord, ReadPlace, Missing } from './index';

function* getOffset(r: BitReader): Reading<Vector3> {
  const exponent = (yield* r.get(10)) - 512, offset: Vector3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) offset[i] = Number(BigInt.asIntN(PLACE, (yield* r.big(PLACE)))) * 2 ** exponent;
  return offset;
}
function* getTurn(r: BitReader): Reading<PlaceCamera['turn']> {
  const bits = (yield* r.get(5)) + 16, big = (yield* r.get(2)), top = 2 ** (bits - 1) - 1, q: PlaceCamera['turn'] = [0, 0, 0, 0]; let left = 1;
  yield* need(bits <= 45, 'Not a direction');
  for (let i = 0; i < 4; i++) if (i !== big) { const v = Number(BigInt.asIntN(bits, (yield* r.big(bits)))) / top / Math.SQRT2; q[i] = v; left -= v * v; }
  yield* need(left > .2, 'Not a direction'); q[big] = Math.sqrt(left); return q;
}
const root = (s: PlaceRecord['system']) => typeof s === 'string' ? s : `system-${s!.seed}`;
function* end(r: BitReader): Reading<void> {
  while (r.left) yield* need(!(yield* r.get(Math.min(32, r.left))), 'Something stands behind the end');
}
const USUAL = 40;
function* readFirst(b: Uint8Array): Reading<PlaceRecord> {
  const r = new BitReader(b);
  yield* need((yield* r.get(4)) === FORMAT, 'Another format');
  const world = yield* r.get(8), changed = yield* r.flag();
  let scene: PlaceRecord['scene'], system: PlaceRecord['system'];
  if (yield* r.flag()) {
    const n = yield* getBig(r, 8, 200);
    const galaxy = unpackGalaxy(n);
    if (!galaxy.ok || packGalaxy(galaxy.value) !== n) return yield* bad('Not a galaxy');
    scene = { galaxy: galaxy.value };
  } else {
    const id = sceneKeys().get(yield* r.get(32));
    if (!id) return yield* bad('A scene that is not known here');
    scene = { id, seed: Number(yield* getBig(r, 6, 53)) };
  }
  const kind = yield* r.get(2);
  if (kind === 3) {
    system = yield* getText(r);
    yield* need(NAMED.test(system), 'Not a system');
  } else if (kind) system = kind === 1 ? 'two-suns' : yield* getSystem(r);
  let frame: string | undefined;
  if (yield* r.flag()) {
    const body = yield* getText(r), ground = yield* r.flag();
    yield* need(!!system && !body.includes('/') && (!!body || !ground), 'Not a frame');
    frame = root(system) + (body ? `/${body}${ground ? '/ground' : ''}` : '');
  }
  const offset = yield* getOffset(r), turn = yield* getTurn(r);
  const orbit = yield* r.flag(), walking = yield* r.flag(), level = yield* r.flag(), mirror = yield* r.flag();
  const before = yield* r.flag(), s = yield* getBig(r, 6, 63);
  let universe: number | undefined;
  if (r.left && (yield* r.flag())) {
    universe = yield* r.get(31);
    yield* need(isUniverse(universe) && universe !== USUAL_UNIVERSE, 'Not a universe');
  }
  if (r.left && (yield* r.flag())) {
    if (!system || typeof system === 'string') return yield* bad('No star');
    const crowd = yield* r.get(5), gone = yield* r.flag();
    let dead: number | undefined;
    if (gone && (yield* r.flag())) {
      const mass = yield* getPositiveLawValue(r);
      yield* need(mass > 0, 'Not a remnant');
      dead = mass;
    }
    system = { ...system, crowd, ...dead ? { dead } : {} };
  }
  yield* end(r);
  return { world, ...universe !== undefined ? { universe } : {}, scene, ...system ? { system } : {}, ...changed ? { changed } : {}, moment: (before ? -(s || 1n << 63n) : s) << 32n, camera: { ...frame !== undefined ? { frame } : {}, offset, turn, fov: USUAL, mode: orbit ? 'orbit' : 'fly', ...walking ? { walking } : {}, ...level ? { level } : {}, ...mirror ? { mirror } : {} } };
}
function* readSecond(b: Uint8Array, into: PlaceRecord): Reading<boolean> {
  const r = new BitReader(b), fov = yield* getF32(r), part = yield* r.big(32);
  const pivot: Vector3 | undefined = (yield* r.flag()) ? [yield* getF32(r), yield* getF32(r), yield* getF32(r)] : undefined;
  const about = (yield* r.flag()) ? yield* getText(r) : undefined;
  const how = r.left >= 14 ? { imagined: (yield* r.get(7)) / 100, peoples: (yield* r.get(7)) / 100 } : NONE;
  const more = r.left > 0 && (yield* r.flag());
  yield* need(how.imagined <= 1 && how.peoples <= 1, 'Not a share');
  yield* need(fov > 0 && fov < 180 && (!pivot || finite3(pivot)), 'The lens is out of range'); yield* end(r);
  into.camera.fov = fov; into.moment += part; if (pivot) into.camera.pivot = pivot; if (about !== undefined) into.camera.about = about; setCommon(into, how); return more;
}
function* readThird(b: Uint8Array, into: PlaceRecord): Reading<void> {
  const r = new BitReader(b), how: Settings = { ...commonIn(into) };
  const systems: Record<string, number> = { ...how.systems };
  const count = yield* r.get(5);
  let prevId = 0;
  for (let i = 0; i < count; i++) {
    const id = yield* r.get(8);
    yield* need(id > prevId, 'Laws are out of order');
    prevId = id;
    const key = lawKeyById(id), cosmic = cosmicKeyById(id);
    yield* need(!!key || !!cosmic, 'Unknown law');
    const value = yield* getLawValue(r);
    if (key) {
      yield* need(isLawInRange(key, value), 'Out of its range');
      how[key] = value;
    } else {
      const systemKey = cosmicSystemKey(cosmic!);
      yield* need(isLawInRange(systemKey, value), 'Out of its range');
      systems[systemKey] = value;
    }
  }
  if (r.left && (yield* r.flag())) {
    const sys = into.system;
    if (!sys || typeof sys === 'string') {
      yield* need(false, 'No star');
      return;
    }
    const mass = yield* getPositiveLawValue(r);
    yield* need(mass > 0, 'Not a remnant');
    into.system = { ...sys, dead: mass };
  }
  if (r.left && (yield* r.flag())) {
    const extraCount = yield* r.get(4);
    yield* need(extraCount > 0, 'No system settings');
    for (let i = 0; i < extraCount; i++) {
      const key = yield* getText(r);
      yield* need(key.includes('.'), 'Not a system setting');
      const value = yield* getLawValue(r);
      yield* need(isLawInRange(key, value), 'Out of its range');
      systems[key] = value;
    }
  }
  if (r.left && (yield* r.flag())) {
    const instrument = yield* getText(r);
    yield* need(instrument.length > 0, 'Not an instrument');
    into.camera.instrument = instrument;
  }
  if (r.left && (yield* r.flag())) {
    const walkMs = yield* getPositiveLawValue(r);
    yield* need(walkMs > 0 && walkMs <= 1000, 'Walking pace out of range');
    into.camera.walkMs = walkMs;
  }
  yield* end(r);
  if (Object.keys(systems).length) how.systems = systems;
  setCommon(into, how);
}
export function fromLayers(l: Layers): ReadPlace | null {
  const core = readBits(readFirst(l.core));
  if (!core.ok) return null;
  const record = core.value, missing: Missing[] = [];
  const view = l.view && readBits(readSecond(l.view, record));
  if (!view?.ok) missing.push('lens', 'common', 'fraction');
  else if (view.value && (!l.edits || !readBits(readThird(l.edits, record)).ok)) missing.push('common');
  if (record.changed) missing.push('settings');
  if (record.world !== WORLD) missing.push('world');
  return { record, missing };
}

