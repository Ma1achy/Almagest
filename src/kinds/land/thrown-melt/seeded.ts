import { inFrame, standing } from '../../../core/physics/frames/stand';
import { add, clamp, unit } from '../../../core/math/vec';
import { placedOver, plumbUp } from '../../../makers/land/planet-sites/land/ground/datum';
import type { Quat, Vector3 } from '../../../core/physics/matter/types';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Kelvin, Metres, MetresPerSecond2, Seconds, WattsPerM2 } from '../../../core/units';
import type { Cell, PlaceContext } from '../../../engine/run/things/kind';
import { worldFor } from '../../../engine/run/fields/near';
import { cellMiddle } from '../../../engine/run/things/place';
import { clots } from '../../../makers/land/terrain/lava-places/fountain';
import { kelvinOf, LAMP, lampOf } from '../../../makers/land/terrain/lava-places/heat';
import { bit, hash } from '../../../makers/land/terrain/patterns/lib.ts';
import { VENT_ROW, ventsNear, type Crust } from '../../../makers/land/planet-sites/living/crust';
import { cool, glowTable } from '../../../makers/land/terrain/planet-lava/thermal';

export interface SeededVentSpec {
  readonly seed: number;
  readonly address: string;
  readonly gravityMS2: MetresPerSecond2;
  readonly heatWm2: WattsPerM2;
  readonly jetHeightM: Metres;
  readonly clotCount: number;
  readonly timeS: Seconds;
  readonly shutterS: Seconds;
  readonly ventOriginM: Vector3;
  readonly upright: Vector3;
}

export interface SeededMelt {
  readonly kind: 'seeded';
  readonly site: string;
  readonly bolts: boolean;
  readonly count: number;
  readonly wide: number;
  readonly mid: Vector3;
  readonly half: Vector3;
  readonly kelvin: Kelvin;
  readonly share: number;
  readonly spec: SeededVentSpec;
}

export interface MeltClotPoint {
  readonly positionM: Vector3;
  readonly travelM: Vector3;
  readonly radiusM: Metres;
  readonly kelvin: Kelvin;
  readonly share: number;
}

export type MeltFault = { readonly kind: 'outside-law'; readonly law: string; readonly says: string };

const WIDE_M = 0.12;
let cachedCool: ReturnType<typeof cool> | null = null;
let cachedGlow: ReturnType<typeof glowTable> | null = null;

function thermalTables() {
  return {
    cooling: cachedCool ??= cool(),
    glow: cachedGlow ??= glowTable(),
  };
}

export function seededClotData(spec: SeededVentSpec): Float32Array {
  const { cooling, glow } = thermalTables();
  const tiltX = 0.12 * (bit(hash(spec.seed, 1, 7), 0) - 0.5);
  const tiltY = 0.12 * (bit(hash(spec.seed, 2, 7), 0) - 0.5);
  return clots(
    [{ x: 0, y: 0, z: 0, height: spec.jetHeightM, share: 1, tilt: [tiltX, tiltY] }],
    spec.clotCount,
    spec.timeS,
    cooling,
    glow,
    { g: spec.gravityMS2, seed: spec.seed, spread: clamp(0.6 + 0.08 * spec.jetHeightM, 0.6, 3.5) },
  );
}

export function seededMeltFromVent(spec: SeededVentSpec): Result<SeededMelt, MeltFault> {
  if (!Number.isFinite(spec.seed) || !Number.isFinite(spec.gravityMS2) || !(spec.gravityMS2 > 0) ||
      !Number.isFinite(spec.heatWm2) || !(spec.heatWm2 > 0) ||
      !Number.isFinite(spec.jetHeightM) || !(spec.jetHeightM > 0) ||
      !Number.isFinite(spec.clotCount) || !(spec.clotCount >= 1) ||
      !Number.isFinite(spec.shutterS) || !(spec.shutterS > 0)) {
    return failed({
      kind: 'outside-law',
      law: 'thrown-melt-vent',
      says: 'Supply finite positive gravity, crustal heat flux, jet height, clot count, and shutter duration.',
    });
  }

  const data = seededClotData(spec);
  const count = data.length / 10;
  if (count === 0) {
    return failed({
      kind: 'outside-law',
      law: 'thrown-melt-vent',
      says: 'No airborne lava clots survived ballistic integration at this moment.',
    });
  }

  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  let wide = 0;
  let warmSum = 0;
  let shareSum = 0;
  let areaSum = 0;

  for (let offset = 0; offset < data.length; offset += 10) {
    const radiusM = data[offset + 6]!;
    const lamp = lampOf(data.subarray(offset + 7, offset + 10), 1);
    const kelvin = kelvinOf(lamp.heat, 1);
    const share = Math.exp(LAMP[1].low + LAMP[1].span * lamp.much);
    const weight = radiusM * radiusM;
    if (radiusM > WIDE_M) wide++;
    areaSum += weight;
    warmSum += weight * kelvin;
    shareSum += weight * share;
    for (let axis = 0; axis < 3; axis++) {
      const start = data[offset + axis]!;
      const end = start + data[offset + 3 + axis]! * spec.shutterS;
      lo[axis] = Math.min(lo[axis]!, Math.min(start, end) - 2 * radiusM);
      hi[axis] = Math.max(hi[axis]!, Math.max(start, end) + 2 * radiusM);
    }
  }

  return succeeded({
    kind: 'seeded',
    site: spec.address,
    bolts: false,
    count,
    wide,
    mid: [(lo[0] + hi[0]) * 0.5, (lo[1] + hi[1]) * 0.5, (lo[2] + hi[2]) * 0.5],
    half: [(hi[0] - lo[0]) * 0.5, (hi[1] - lo[1]) * 0.5, (hi[2] - lo[2]) * 0.5],
    kelvin: warmSum / Math.max(areaSum, 1e-9),
    share: shareSum / Math.max(areaSum, 1e-9),
    spec,
  });
}

export function seededMeltClotPoints(melt: SeededMelt): readonly MeltClotPoint[] {
  const data = seededClotData(melt.spec);
  const out: MeltClotPoint[] = [];
  const turn = standing(melt.spec.upright);
  for (let offset = 0; offset < data.length; offset += 10) {
    const lx = data[offset]!;
    const ly = data[offset + 1]!;
    const lz = data[offset + 2]!;
    const vx = data[offset + 3]! * melt.spec.shutterS;
    const vy = data[offset + 4]! * melt.spec.shutterS;
    const vz = data[offset + 5]! * melt.spec.shutterS;
    const radiusM = data[offset + 6]!;
    const lamp = lampOf(data.subarray(offset + 7, offset + 10), 1);
    const positionM = add(melt.spec.ventOriginM, inFrame(turn, [lx, ly, lz]));
    const travelM = inFrame(turn, [vx, vy, vz]);
    out.push({
      positionM,
      travelM,
      radiusM,
      kelvin: kelvinOf(lamp.heat, 1),
      share: Math.exp(LAMP[1].low + LAMP[1].span * lamp.much),
    });
  }
  return out;
}

// source: Clague and Dalrymple 1987, a shield of Hawaii pours for about a million years
const POURS_MYR = 1;
function erupts(crust: Crust | undefined, { dir, reachM }: ReturnType<typeof cellMiddle>, radiusM: Metres): boolean {
  return !!crust && ventsNear(crust, [[...dir]], 0).some(vent => {
    const at = vent * VENT_ROW, [x, y, z, ageMyr] = crust.vents.subarray(at, at + 4);
    return ageMyr! <= POURS_MYR && Math.hypot(x! - dir[0], y! - dir[1], z! - dir[2]) * radiusM <= reachM;
  });
}

export function* seededMeltsInCell(
  ctx: PlaceContext,
  cell: Cell,
): Iterable<{ n: number; place: { frame: string; offset: [number, number, number]; turn: Quat }; data: SeededMelt }> {
  const body = ctx.body;
  if (!body || !body.land || body.land.small || body.land.made) return;

  const ventHash = hash(ctx.seed, cell.at[1] * 17 + cell.at[2], cell.at[0] + 43);
  const activity = body.land.inside ?? (body.land.planet ? 0.55 : 0.25);
  const ventChance = clamp((activity - 0.35) * 0.22, 0, 0.18);
  if (bit(ventHash, 0) >= ventChance) return;

  const mid = cellMiddle(cell, body.radiusM);
  if (body.land.planet && !erupts(worldFor(body.land, body.radiusM).living?.globe.crust, mid, body.radiusM)) return;
  const heightM = ctx.fields.at('land.relief', { body: body.id, dir: mid.dir, radiusM: body.radiusM });
  if (body.land.planet && heightM < -2) return;

  const upright = plumbUp(body.land.datum, unit(mid.dir));
  const ventOriginM = placedOver(body, unit(mid.dir), heightM);
  const heatWm2 = 0.18 + 0.35 * activity + 0.12 * bit(ventHash, 10);
  const jetHeightM = clamp(4 + 18 * bit(ventHash, 20) * (0.6 + activity), 3, 28);
  const built = seededMeltFromVent({
    seed: ctx.seed ^ ventHash,
    address: `${body.id}>ground ${cell.at[0]}/${cell.level}/${cell.at[1]}/${cell.at[2]}`,
    gravityMS2: Math.max(0.2, body.gravity),
    heatWm2,
    jetHeightM,
    clotCount: 240,
    timeS: 2.0,
    shutterS: 1 / 30,
    ventOriginM,
    upright,
  });
  if (!built.ok) return;

  const turn = standing(upright);
  const offset = add(ventOriginM, inFrame(turn, built.value.mid));
  yield {
    n: 0,
    place: { frame: cell.frame, offset, turn },
    data: built.value,
  };
}
