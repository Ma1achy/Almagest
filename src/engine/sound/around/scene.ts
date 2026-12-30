import { sayFault } from '../../../universe/address/faces';
import { positionAt, type Vec3 } from '../../../core/physics/frames/coordinates';
import { BoundedMap } from '../../../core/memory/cache';
import { scale, unit } from '../../../core/math/vec';
import { cellSeed } from '../room/cells';
import { cartesianCell } from '../../../core/math/geometry/voxel';
import { loudest, whereItSounded } from '../room/solve';
import { metresIn, traceStraightPaths } from '../room/paths/straight';
import { throughFoliage } from '../room/foliage';
import { traceBouncePaths } from '../room/paths/bounces';
import { traceTail } from '../mix/tail';
import { powerOf, spectrumKey } from '../emit';
import type { Ears, SoundScene, Source, Tail } from '../room/faces';
import { bandsOf, type Bands8 } from '../../../makers/shared/sound/wave/bands';
import type { Measure, Measured, Measurement } from '../mix/measure';
import type { SoundWorld } from '../world';
import { contactWorld } from './contact-world';
import { farM, levelAt, ROOM_CELL_M, type Around, type Layer, type Silent, type Sounding } from './here';
import { windLayer } from './sources/wind';
import { rainLayer } from './sources/rain';
import { waterLayer } from './sources/water';
import { animalLayer } from './sources/animals';
import { stepLayer } from './sources/steps';
import { townLayer, vehicleLayer } from './sources/people';

const VOICES = 24, PROBE_M = 30;
// source: PRIOR: what stands between is asked for within this; farther off a way is taken as open.
const OCCLUDE_M = 25;
// source: PRIOR: an adult head, ears 17.5 cm apart.
export const HEAD = { headRadiusM: 0.0875, earDistanceM: 0.175 };
// source: PRIOR: enough rays for a cave's ring and cheap enough to follow a walker.
const TAIL = { rays: 16, maxBounces: 8, horizonS: 1.2, stepS: 0.02, maxSegmentM: PROBE_M };

export const LAYERS = [['wind', windLayer], ['rain', rainLayer], ['water', waterLayer], ['animals', animalLayer], ['town', townLayer], ['vehicles', vehicleLayer], ['steps', stepLayer]] as const;

export function soundingAt(here: Around, ear = contactWorld(here).medium(here.walker.atM)): Layer {
  if (!ear) {
    const fault = !here.weather.ok ? here.weather.error : !here.waters.ok ? here.waters.error : undefined;
    const why = fault ? sayFault(fault) : 'no medium about the ears: a vacuum carries nothing';
    return { sounding: [], silent: [{ layer: 'medium', why }] };
  }
  if (here.coarse) {
    if (ear.kind === 'liquid') return waterLayer(here, true);
    const rain = rainLayer(here);
    if (rain.sounding.length) return rain;
    const wind = windLayer(here);
    return { sounding: wind.sounding, silent: [...rain.silent, ...wind.silent] };
  }
  if (ear.kind === 'liquid') return waterLayer(here, true);
  const webs = new Map<number, ReturnType<NonNullable<Around['coverWeb']>>>();
  const coverWeb = (cellM: number) => {
    const cached = webs.get(cellM);
    if (cached) return cached;
    if (!here.life.ok) return here.life;
    const direction = unit(here.walker.atM), ground = here.groundM(direction);
    const result = ground.ok ? here.life.value.web({ direction, heightM: ground.value, cellM }) : ground;
    webs.set(cellM, result);
    return result;
  };
  const footprint = { ...here, coverWeb };
  const layers = LAYERS.map(([, layer]) => layer(footprint));
  return { sounding: layers.flatMap(l => l.sounding), silent: layers.flatMap(l => l.silent) };
}

interface Room { readonly enclosed: boolean; readonly tail: Tail | null }
export interface Soundscape {
  readonly scene: SoundScene;
  readonly sounding: readonly Sounding[];
  readonly silent: readonly Silent[];
  readonly enclosed: boolean;
  readonly untold: readonly string[];
}

export class Listener {
  private readonly rooms = new BoundedMap<string, Room>(64);
  private readonly powers = new BoundedMap<string, Bands8>(512);

  constructor(private readonly occludeM = OCCLUDE_M) {}

  hear(here: Around, layer?: Layer): Soundscape {
    const work = this.build(here, layer);
    let next = work.next();
    while (!next.done) {
      const { make, medium, start } = next.value;
      next = work.next(powerOf(make, medium, start));
    }
    return next.value;
  }

  async prepare(here: Around, measure: Measure, current = () => true): Promise<Soundscape | undefined> {
    const work = this.build(here);
    let next = work.next();
    while (!next.done) {
      const measured = await measure(next.value);
      if (!current()) return undefined;
      next = work.next(measured);
    }
    return next.value;
  }

  private *build(here: Around, layer?: Layer): Generator<Measurement, Soundscape, Measured> {
    const world = contactWorld(here), ears = earsOf(here, world), ear = world.medium(here.walker.atM);
    const { sounding, silent } = layer ?? soundingAt(here, ear), unheard: Silent[] = [...silent];
    if (!ear) return { scene: { sources: [], ears, medium: null }, sounding, silent, enclosed: false, untold: [...world.untold] };
    const sources: Source[] = [];
    for (const wanted of sounding) {
      const start = wanted.make.events ? here.moment : 0n;
      const key = spectrumKey(wanted.make, ear) + '@' + start;
      let power = this.powers.get(key);
      if (!power) {
        const made = yield { make: wanted.make, medium: ear, start };
        if (!made.ok) { unheard.push({ layer: wanted.address, why: `its sound could not be made: ${JSON.stringify(made.error)}` }); continue; }
        this.powers.set(key, power = made.value);
      }
      let make = wanted.make;
      if (wanted.powerW !== undefined) {
        const totalW = power.reduce((sum, band) => sum + band, 0);
        if (!(totalW > 0)) {
          unheard.push({ layer: wanted.address, why: 'No audible energy in the supplied spectrum' });
          continue;
        }
        const ratio = wanted.powerW / totalW, original = power;
        power = bandsOf(b => original[b]! * ratio);
        make = { ...make, pressureScale: Math.sqrt(ratio) };
      }
      sources.push({ address: wanted.address, kind: wanted.kind, place: positionAt(world.frame, wanted.atM),
        velocity: wanted.velocityMps ?? [0, 0, 0], reach: wanted.reachM, power, make });
    }
    const room = here.coarse ? { enclosed: false, tail: null } : this.roomAt(here, world);
    const heard = loudest(world, sources, ears, VOICES), open: SoundWorld = { ...world, ray: () => null };
    const paths = heard.flatMap(current => {
      const source = whereItSounded(world, current, ears);
      const near = farM(here, metresIn(world, source.place)) <= this.occludeM;
      const foliageM = sounding.find(s => s.address === current.address)?.foliageM ?? 0;
      const straight = traceStraightPaths(near || room.enclosed ? world : open, source, ears).map(path => throughFoliage(path, foliageM));
      if (!room.enclosed || farM(here, metresIn(world, source.place)) > OCCLUDE_M) return straight;
      const { direct, bounced } = traceBouncePaths(world, source, ears, straight, { seed: here.seed, maxOrder: 1, probeRays: 12 });
      return [...direct, ...bounced];
    });
    return { scene: { sources: heard, paths, tail: room.tail, ears, medium: ear }, sounding, silent: unheard, enclosed: room.enclosed, untold: [...world.untold] };
  }

  private roomAt(here: Around, world: SoundWorld): Room {
    const at = here.walker.atM, cell = cartesianCell(at, ROOM_CELL_M), key = `${here.address}|${here.seed}|${cell.join()}`;
    const had = this.rooms.get(key);
    if (had) return had;
    const { east, north, up } = levelAt(at), sides = [east, north, scale(east, -1), scale(north, -1)];
    const shut = world.ray(at, up, PROBE_M) !== null && sides.filter(side => world.ray(at, side, PROBE_M) !== null).length >= 3;
    const tail = shut ? traceTail(world, at, cellSeed(here.seed, here.address, cell, ROOM_CELL_M), TAIL).tail : null;
    const room = { enclosed: shut, tail };
    this.rooms.set(key, room);
    return room;
  }
}

function earsOf(here: Around, world: SoundWorld): Ears {
  const { atM, forward, up } = here.walker;
  return { place: positionAt(world.frame, atM as Vec3), velocity: [0, 0, 0], facing: { forward: unit(forward), up: unit(up) }, body: HEAD };
}
