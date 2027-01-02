import { wasmCore, type Exports } from '../../../../core/loading/wasm';
import { broken } from '../../../../core/result';
import { madeRecord } from '../../../../core/loading/maker-request';
import type { Vector3 } from '../../../../core/math/vec';
import { magnitude } from '../../../../core/math/vec';
import type { Crater } from '../craters-law';
import { craterAxes } from '../craters-stamp';
import { gradientTable } from '../gradient';
import { craterFields, craterVectors, sampleFields, field } from './layout';

export type Waves = [waveM: number, amplitudeM: number, exponent: number, seed: number, leastM: number];

interface Core extends Exports {
  table(n: number): number;
  samples(n: number): number;
  fields(n: number): number;
  craters(n: number): number;
  indices(n: number): number;
  hills(texelM: number, shortestM: number, fine: boolean, ...waves: Waves): void;
  stamp(texelM: number, lastN1: number, airless: boolean, heightAlone: boolean, after: boolean): number;
  broad(seed: number, ageGyr: number, x: number, y: number, z: number, width: number): number;
}

const kernel = wasmCore<Core>('hills', () => new URL('./hills.wasm', import.meta.url), '0297aaf0ac3d');
const loaded = new WeakSet<Core>();
const packed = new WeakMap<Core, object>();
const width = sampleFields.length;
const stride = craterFields.length + craterVectors.length * 3;

function prepare(core: Core) {
  if (loaded.has(core)) return;
  const table = gradientTable(), start = core.table(table.length);
  new Float64Array(core.memory.buffer, start, table.length).set(table);
  loaded.add(core);
}

export function crustFields(directions: readonly Vector3[], world: { seed: number; age: number; axis: Vector3 }, fields: Float64Array[]) {
  kernel.ask(core => {
    prepare(core);
    const count = directions.length, size = fields[0]!.length;
    const start = core.samples(count), out = core.fields(count * size);
    const inputs = new Float64Array(core.memory.buffer, start, count * width);
    for (let i = 0; i < count; i++) inputs.set(directions[i]!, i * width + field.x);
    madeRecord(core.broad(world.seed, world.age, ...world.axis, size), 'crust fields');
    const data = new Float64Array(core.memory.buffer, out, count * size);
    for (let i = 0; i < count; i++) fields[i]!.set(data.subarray(i * size, (i + 1) * size));
  });
}

export class HillPage {
  private readonly positions = new Map<Crater, number>();
  private readonly data: Float64Array;
  private readonly token = {};

  constructor(craters: readonly Crater[]) {
    this.data = new Float64Array(craters.length * stride);
    let at = 0;
    for (const k of craters) {
      this.positions.set(k, at / stride);
      for (const key of craterFields) this.data[at++] = Number(k[key]);
      const axes = craterAxes(k, magnitude);
      for (const key of craterVectors) {
        this.data.set(key === 'c' ? k.c : axes[key], at);
        at += 3;
      }
    }
  }

  block(points: Float64Array, craters: readonly Crater[], texelM: number, shortestM: number, hills: Waves, fine: Waves,
    lastN1: number, heightAlone: boolean, flood: (samples: Float64Array) => boolean) {
    kernel.ask(core => {
      prepare(core);
      if (packed.get(core) !== this.token) {
        const start = core.craters(this.data.length / stride);
        new Float64Array(core.memory.buffer, start, this.data.length).set(this.data);
        packed.set(core, this.token);
      }
      const count = points.length / width, start = core.samples(count), indices = core.indices(craters.length);
      const ids = new Uint32Array(core.memory.buffer, indices, craters.length);
      for (let i = 0; i < craters.length; i++) ids[i] = this.positions.get(craters[i]!) ?? broken('Pack all impacts before focusing a block');
      const samples = () => new Float64Array(core.memory.buffer, start, points.length);
      samples().set(points);
      core.hills(texelM, shortestM, false, ...hills);
      core.hills(texelM, shortestM, true, ...fine);
      const stamp = (after: boolean) => madeRecord(core.stamp(texelM, lastN1, true, heightAlone, after), 'impact block');
      stamp(false);
      if (flood(samples())) stamp(true);
      points.set(samples());
    });
  }
}
