import { positionAt, type Vec3 } from '../../../core/physics/frames/coordinates';
import { BoundedMap } from '../../../core/memory/cache';
import { scale, unit } from '../../../core/math/vec';
import { cellOf, cellSeed } from '../room/cells';
import { loudest } from '../room/solve';
import { metresIn, traceStraightPaths } from '../room/straight';
import { traceBouncePaths } from '../room/bounces';
import { traceTail } from '../mix/tail';
import { powerOf } from '../emit';
import type { Ears, SoundScene, Source, Tail } from '../room/faces';
import type { Bands8 } from '../../../makers/shared/sound/wave/bands';
import type { SoundWorld } from '../world';
import { contactWorld } from './contact-world';
import { farM, levelAt, saidOf, type Around, type Layer, type Silent, type Sounding } from './here';
import { windLayer } from './wind';
import { rainLayer } from './rain';
import { waterLayer } from './water';
import { animalLayer } from './animals';
import { stepLayer } from './steps';
import { townLayer, vehicleLayer } from './people';

const VOICES = 24, ROOM_CELL_M = 4, PROBE_M = 30;
// source: PRIOR: what stands between is asked for within this; farther off a way is taken as open.
const OCCLUDE_M = 25;
// source: PRIOR: an adult head, ears 17.5 cm apart.
const HEAD = { headRadiusM: 0.0875, earDistanceM: 0.175 };
// source: PRIOR: enough rays for a cave's ring and cheap enough to follow a walker.
const TAIL = { rays: 16, maxBounces: 8, horizonS: 1.2, stepS: 0.02, maxSegmentM: PROBE_M };

export const LAYERS = [['wind', windLayer], ['rain', rainLayer], ['water', waterLayer], ['animals', animalLayer], ['town', townLayer], ['vehicles', vehicleLayer], ['steps', stepLayer]] as const;

export function soundingAt(here: Around): Layer {
  const layers = LAYERS.map(([, layer]) => layer(here));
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

  hear(here: Around): Soundscape {
    const world = contactWorld(here), ears = earsOf(here, world), ear = world.medium(here.walker.atM);
    const { sounding, silent } = soundingAt(here), unheard: Silent[] = [...silent];
    if (!ear) {
      const fault = !here.weather.ok ? here.weather.error : !here.waters.ok ? here.waters.error : undefined;
      const why = fault ? `the air about the ears is unknown (${saidOf(fault)})` : 'no air about the ears: a vacuum carries nothing';
      return { scene: { sources: [], ears, medium: null }, sounding, silent: [...unheard, ...sounding.map(s => ({ layer: s.address, why }))], enclosed: false, untold: [...world.untold] };
    }
    const sources: Source[] = [];
    for (const wanted of sounding) {
      const key = JSON.stringify([wanted.make.law, wanted.make.numbers, wanted.make.count, wanted.make.stuffs, ear.densityKgM3, ear.soundMps], (_, v: unknown) => typeof v === 'bigint' ? v.toString() : v);
      let power = this.powers.get(key);
      if (!power) {
        const made = powerOf(wanted.make, ear, here.moment);
        if (!made.ok) { unheard.push({ layer: wanted.address, why: `its sound could not be made: ${JSON.stringify(made.error)}` }); continue; }
        this.powers.set(key, power = made.value);
      }
      sources.push({ address: wanted.address, kind: wanted.kind, place: positionAt(world.frame, wanted.atM), velocity: [0, 0, 0], reach: wanted.reachM, power, make: wanted.make });
    }
    const room = this.roomAt(here, world);
    const heard = loudest(world, sources, ears, VOICES), open: SoundWorld = { ...world, ray: () => null };
    const paths = heard.flatMap(source => {
      const near = farM(here, metresIn(world, source.place)) <= this.occludeM;
      const straight = traceStraightPaths(near || room.enclosed ? world : open, source, ears);
      if (!room.enclosed || !near) return straight;
      const { direct, bounced } = traceBouncePaths(world, source, ears, straight, { seed: here.seed, maxOrder: 1, probeRays: 12 });
      return [...direct, ...bounced];
    });
    return { scene: { sources: heard, paths, tail: room.tail, ears, medium: ear }, sounding, silent: unheard, enclosed: room.enclosed, untold: [...world.untold] };
  }

  private roomAt(here: Around, world: SoundWorld): Room {
    const at = here.walker.atM, cell = cellOf(at, ROOM_CELL_M), key = `${here.address}|${here.seed}|${cell.join()}`;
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
