import { eastNorth } from '../../../../core/physics/frames/stand';
import { solarLuminosityW, solarRadiusM } from '../../../../core/physics/constants';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import {
  auroralOvalOf,
  buildFieldModel,
  fieldOnGround,
  stellarWindAt,
  worldBubbleOf,
  type FieldModel,
} from '../../../../makers/cosmos/magnetism/face';
import { rotateZ } from '../../../../core/physics/dynamics/harmonics';
import { solveInside, type InsideBodyInput } from '../../../../makers/cosmos/interiors/face';
import { AU, EARTH_KG, SUN_KG } from '../../../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../../../core/physics/orbits/period';
import type { Known, Spot, WorldMap } from './record';

export function measuredMagneticMap(id: string, field: FieldModel): WorldMap | undefined {
  if (!(field.surfaceMaxT > 0)) return undefined;
  return { id, name: 'Magnetic field', group: 'Body', unit: 'T', fastest: field.surfaceMaxT,
    scale: { of: 'signed', most: field.surfaceMaxT },
    read(dir) { const value = fieldOnGround(field, dir); return value.ok ? value.value.radialT : NaN; },
    way(dir) { const value = fieldOnGround(field, dir); return value.ok ? eastNorthMagneticAt(value.value.vectorT, dir, 1) : [NaN, NaN]; },
  };
}

function eastNorthMagneticAt(vectorT: Vector3, dir: Vector3, scaleFactor: number): readonly [number, number] {
  const [east, north] = eastNorth(dir);
  return [
    (vectorT[0] * east[0] + vectorT[1] * east[1] + vectorT[2] * east[2]) * scaleFactor,
    (vectorT[0] * north[0] + vectorT[1] * north[1] + vectorT[2] * north[2]) * scaleFactor,
  ];
}

export function magneticWorldMaps(known: Known): WorldMap[] {
  const out: WorldMap[] = [];

  if (known.star) {
    const { look, kelvin, time } = known.star;
    const massKg = Math.max(0.08 * SUN_KG, (look.gravity * known.radiusM * known.radiusM) / G);
    const input: InsideBodyInput = {
      id: 'star',
      seed: look.seed,
      faceSeed: look.seed,
      massKg,
      radiusM: known.radiusM,
      ageGyr: 4.5,
      spinPeriodS: look.day || 25 * 86400,
      surfaceWarmthK: kelvin,
      surfacePressurePa: 1e4,
      insolationWm2: 0,
      ironShare: 0,
      waterShare: 0,
      gasShare: 1,
      elements: look.elements,
      isStar: true,
      starTemperatureK: kelvin,
    };
    const inside = solveInside(input);
    if (inside.ok) {
      const model = buildFieldModel(inside.value, time);
      if (model.regime !== 'none') {
        const mostGauss = Math.max(10, Math.ceil((model.surfaceMaxT * 1e4) / 10) * 10);
        out.push({
          id: 'star-magnetic',
          name: 'Magnetic field',
          group: 'Body',
          unit: 'G',
          scale: { of: 'signed', most: mostGauss },
          read: (d: Vector3) => {
            const s = fieldOnGround(model, d);
            return s.ok ? s.value.radialT * 1e4 : 0;
          },
          way: (d: Vector3) => {
            const s = fieldOnGround(model, d);
            return s.ok ? eastNorthMagneticAt(s.value.vectorT, d, 1e4) : [0, 0];
          },
        });
      }
    }
    return out;
  }

  const p = known.planet;
  if (!p) return out;

  const massKg = Math.max(1e18, (p.gravity * known.radiusM * known.radiusM) / G);
  const insolationWm2 = known.suns?.now.reduce((s, x) => s + x.flux, 0) ?? 1361;
  const input: InsideBodyInput = {
    id: 'world',
    seed: p.seed,
    massKg,
    radiusM: known.radiusM,
    ageGyr: p.age,
    spinPeriodS: p.day || 86400,
    surfaceWarmthK: p.warmth,
    surfacePressurePa: p.pressure,
    insolationWm2,
    ironShare: p.giant ? 0.25 : massKg < 0.08 * EARTH_KG && p.water > 0.3 ? 0.20 : 0.31,
    waterShare: p.giant ? 0.45 : p.water,
    gasShare: p.giant ? (massKg > 40 * EARTH_KG ? 0.85 : 0.13) : 0,
  };
  const inside = solveInside(input);
  if (!inside.ok) return out;

  const model = buildFieldModel(inside.value, 0n);
  if (model.regime === 'none') return out;

  const wind = stellarWindAt(
    {
      seed: p.seed,
      luminosityW: solarLuminosityW,
      ageGyr: p.age,
      rotationPeriodS: 25.4 * 86400,
      radiusM: solarRadiusM,
    },
    [AU * Math.sqrt(1361 / Math.max(1e-3, insolationWm2)), 0, 0],
    0n,
  );
  const bubble = worldBubbleOf(model, wind, p.pressure);
  const airSpecies = p.giant ? 'hydrogen' : p.water > 0.05 ? 'air' : 'carbon dioxide';
  const oval = auroralOvalOf(model, wind, bubble, airSpecies);
  const highMicroT = Math.max(1, Math.ceil(model.surfaceMaxT * 1e6));

  const auroraSpots: Spot[] = [];
  if (oval.present && oval.kind === 'global-oval') {
    const colatRad = (oval.centerColatitudeDeg * Math.PI) / 180;
    const axis = rotateZ(model.dipoleAxis, -model.rotationAngleRad);
    auroraSpots.push(
      { at: axis, wide: colatRad, kind: 0, says: 'Northern aurora ring' },
      {
        at: [-axis[0], -axis[1], -axis[2]],
        wide: colatRad,
        kind: 0,
        says: 'Southern aurora ring',
      },
    );
  } else if (oval.present && oval.kind === 'crustal-patches') {
    for (const patch of oval.crustalPatches) {
      auroraSpots.push({
        at: patch.centerDir,
        wide: patch.angularRadiusRad,
        kind: 0,
        says: 'Crustal aurora patch',
      });
    }
  }

  out.push({
    id: 'magnetic-field',
    name: 'Magnetic field and aurora ring',
    group: 'Body',
    unit: 'µT',
    scale: { of: 'amount', low: 0, high: highMicroT, ramp: 'violet' },
    read: (d: Vector3) => {
      const s = fieldOnGround(model, d);
      return s.ok ? s.value.magnitudeT * 1e6 : 0;
    },
    way: (d: Vector3) => {
      const s = fieldOnGround(model, d);
      return s.ok ? eastNorthMagneticAt(s.value.vectorT, d, 1e6) : [0, 0];
    },
    fastest: highMicroT,
    ...(auroraSpots.length > 0 ? { spots: { names: ['Aurora'], all: () => auroraSpots } } : {}),
  });

  return out;
}
