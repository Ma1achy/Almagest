import { grownGlobe, lavaPlace } from '../land-makers/planet-lava/globe';
import { basins, exposure, gather } from '../land-makers/planet-surfaces/craters';
import { waterColour } from '../land-makers/planet-surfaces/sea';
import { F, FIELDS, macro, prepare } from '../land-makers/planet-surfaces/worlds';
import { FLOWS, KINDS } from '../photometric/body/giants/kinds';
import { kindOf } from '../photometric/body/giants/look';
import { oldWorld, onOld } from '../photometric/body/land/made';
import { mix, sat, scale, unit, dot } from '../photometric/body/land/noise';
import { world, type Land } from '../photometric/body/land/relief';
import { groundSent, type Substance } from '../photometric/body/land/spectra';
import { reflectAt, tops } from '../photometric/body/living/giant';
import { readAt } from '../photometric/body/living/globe';
import { wet, type Planet } from '../photometric/body/living/record';
import { FREEZES } from '../photometric/body/maps/derived';
import { placeOf } from '../photometric/body/maps/flat';
import { FINE, groundOf } from '../photometric/body/maps/ground';
import { worldMaps } from '../photometric/body/maps/worlds';
import { radiance } from '../photometric/body/planck';
import { landOf, lives } from '../photometric/body/system';
import type { RGB } from '../photometric/observe/dark-matter-look';
import type { Body, StarSystem, V3 } from '../universe/systems/record';
import { portraitLight, spectrum } from './map-colours';

type Surface = (d: V3, x: number, y: number) => RGB | { ground: RGB; glow: RGB };
// source: Bayer, 1973, 4 by 4 ordered threshold matrix
const threshold = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const blend = (a: RGB, b: RGB, share: number) => a.map((x, k) => mix(x, b[k]!, sat(share))) as RGB;
const soil = (name: Substance, p?: Planet) => spectrum(um => groundSent(name, um, p?.ground, p?.leaf));

function climate(land: Land, p: Planet, radiusM: number): Surface {
  const record = groundOf(land, radiusM);
  const maps = worldMaps({ ...record, land, radiusM, planet: p });
  const height = maps.find(m => m.id === 'height')!, heat = maps.find(m => m.id === 'temperature')!;
  const clouds = maps.filter(m => m.id.endsWith('-cloud'));
  const soils = record.ground.soils!, colours = soils.names.map(n => soil(n as Substance, p));
  const snow = soil('snow'), sea = wet(p);
  return (d, x, y) => {
    const high = height.read(d);
    let ground: RGB = [0, 0, 0];
    if (sea && high < 0) {
      // source: maps/derived.ts sea freezing point, land/made.ts open water
      ground = heat.read(d) <= FREEZES ? snow : spectrum(um => waterColour(um, .05, -high, groundSent('sandstone', um)));
    } else {
      soils.shares.forEach((row, k) => {
        const share = readAt(row, FINE, d);
        for (let i = 0; i < 3; i++) ground[i]! += share * colours[k]![i]!;
      });
    }
    const clear = clouds.reduce((a, m) => a * (1 - m.read(d) / 100), 1);
    const step = (threshold[(x & 3) + 4 * (y & 3)]! + .5) / 16;
    return blend(snow, ground, Math.floor(clear * 3 + step) / 3);
  };
}

function bands(p: Planet): Surface {
  const name = kindOf(p), { bands } = KINDS[name], flow = FLOWS[name](undefined, p.seed), t = tops(p);
  const pale = spectrum(um => reflectAt(t.pale, um)), dark = spectrum(um => reflectAt(t.dark, um)), red = spectrum(um => reflectAt(t.red, um));
  return d => {
    const { lat, lon } = placeOf(d);
    const k = Math.max(1, bands.findIndex(b => b[0] >= lat)), a = bands[k - 1]!, b = bands[k]!;
    const dye = mix(a[2], b[2], (lat - a[0]) / (b[0] - a[0]));
    for (const [x, y, halfM, stretch, speed] of flow.vortices) {
      const east = ((lon - x + 540) % 360 - 180) * Math.cos(y * Math.PI / 180);
      if (Math.hypot(east / stretch, lat - y) * Math.PI / 180 * flow.R < halfM) return speed > 0 ? red : pale;
    }
    return blend(pale, dark, dye);
  };
}

function molten(ground: RGB, temperatureK: number, star: {T: number; radius: number}) {
  // source: Planck radiance relative to a Lambertian white surface, projected stellar disc pi sin²(radius)
  const glow = spectrum(um => radiance(temperatureK, um) / (radiance(star.T, um) * Math.sin(star.radius) ** 2));
  return { ground, glow };
}

export function surfaceOf(s: StarSystem, b: Body): Surface {
  const base = portraitLight(b);
  if (b.kind === 'star' || b.make === 'cloud') return () => base;
  const live = lives(s, b);
  return readSurface(base, b.radius, live?.land ?? landOf(s, b), live?.planet);
}

export function readSurface(base: RGB, radiusM: number, land?: Land, p?: Planet): Surface {
  if (p?.giant) return bands(p);
  if (!land) return () => base;
  if (p && land.planet) return climate(land, p, radiusM);
  const made = land.made;
  if (typeof made === 'object' && 'grown' in made && (made.grown === 'io' || made.grown === 'magma')) {
    const globe = grownGlobe(made.grown, land.seed, made.star, made.axis);
    return d => {
      const { r, g, b, T } = lavaPlace(globe, onOld(d), Math.PI / 64);
      return molten([r, g, b], T, made.star);
    };
  }
  const old = made && prepare({ ...oldWorld(made), seed: land.seed });
  const fields = new Float64Array(FIELDS);
  const craters = old?.craters ? basins(radiusM, exposure(old.age), old.craters, land.seed + 900) : [];
  if (old?.craters) gather([0, 0, 0], radiusM, radiusM, exposure(old.age), old.craters, land.seed + 901, radiusM / 16, craters);
  const bowls = (old ? craters : world(land, radiusM).basins).filter(k => k.R * 64 >= radiusM).map(k => ({ at: unit(k.c), width: k.R / radiusM, left: k.left }));
  const plain = soil('lunar plain'), stain = soil('ice stain'), lava = soil('lava rock');
  return d => {
    const at = old ? onOld(d) : d;
    let ground = base;
    if (old) {
      macro(old, at, fields);
      if (old.kind === 'lava') return molten(lava, fields[F.T]!, old.star);
      ground = blend(base, old.kind === 'moon' ? plain : stain, fields[F.flood]!);
    }
    for (const bowl of bowls) {
      const r = (2 - 2 * dot(at, bowl.at)) / bowl.width ** 2;
      if (r < 1.2) return r < .8 ? scale(ground, 1 - bowl.left * .65) : blend(ground, soil('fresh rock'), bowl.left);
    }
    return ground;
  };
}
