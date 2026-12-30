import { each } from '../../../core/math/geometry/components';
import { add, dot, len, scale, sub, unit, type Vector3 } from '../../../core/math/vec';
import { gasScaleM } from '../../../core/physics/matter/gas-scale';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { RING_EDGE, RING_MOONS, RUNGS, LOW, ringAxes, rung, type RingSheet } from '../../../engine/render/picture/ring';
import type { BareRequest } from '../../../engine/render/frame/choice';
import type { FlatScene } from '../../../engine/render/debug-picture/scene';
import type { WorldHost } from '../../../engine/render/level/open-world';
import type { GroundBody, RingFamily } from '../../../engine/render/level/system';
import { powerW, type Channels } from '../../../engine/render/picture/bands';
import type { BodySpace, BodyLightCollector } from '../../../engine/render/volume/scene/bodies';
import { sumsOf, type Sums } from '../../../engine/simulate/light/visible-bands';
import { molar } from '../../../makers/land/planet-sites/living/record';
import type { LightOf } from '../../../makers/shared/light/gives';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import { pastIce } from './bands';
import { ringsLaid, type RingWork } from './jobs/work';
import { edgeTable, stoneScale } from './shade';
import { look } from './table';
import { rungsFor } from './view';

const ACROSS = [1024, 512] as const, HELD = 8;

interface Lit { sun?: Answer<LightOf>; work?: RingWork | 'making'; sums?: Sums; looks: Map<string, Float32Array<ArrayBuffer>>; used: boolean; askedSun?: bigint }

let edgeRows: Float32Array | undefined;
function edge(): Float32Array {
  if (edgeRows) return edgeRows;
  const table = edgeTable(), out = new Float32Array(4 * RING_EDGE);
  for (let i = 0; i < RING_EDGE; i++) out.set([table[i]!, table[Math.min(i + 1, RING_EDGE - 1)]!], 4 * i);
  return edgeRows = out;
}

/** The least and most that a ray from the eye leans on the ring's plane, over its whole breadth. */
export function leans(eye: Vector3, pole: Vector3, fromM: number, toM: number): [number, number] {
  const [x, y] = ringAxes(pole);
  let low = 1, high = 0;
  for (const radius of [fromM, (fromM + toM) / 2, toM]) for (let i = 0; i < 48; i++) {
    const a = i * Math.PI / 24, at = add(scale(x, radius * Math.cos(a)), scale(y, radius * Math.sin(a)));
    const mu = Math.abs(dot(unit(sub(at, eye)), pole));
    low = Math.min(low, mu); high = Math.max(high, mu);
  }
  return [Math.max(low * .97, LOW), Math.min(Math.max(high * 1.03, 2 * LOW), 1)];
}

/** The star that lights the ring most: the others are not drawn. */
function brightest(family: RingFamily, centre: Vector3) {
  let best: RingFamily['suns'][number] | undefined, most = 0;
  for (const sun of family.suns) {
    const d = len(sub(sun.position, centre)), share = sun.radiusM ** 2 * sun.temperatureK ** 4 / (d * d);
    if (share > most) { most = share; best = sun; }
  }
  return best;
}

export class RingLights {
  private readonly lit = new Map<string, Lit>();
  constructor(private readonly host: WorldHost) {}

  begin() {
    for (const [key, entry] of this.lit) {
      if (!entry.used) this.lit.delete(key);
      entry.used = false;
    }
  }

  private async read(address: string, moment: bigint): Promise<Answer<LightOf>> {
    const light = await this.host.take('light');
    return light.ok ? light.value.of({ address, moment }) : light;
  }

  private askSun(entry: Lit, address: string, moment: bigint) {
    if (entry.askedSun === moment) return;
    entry.askedSun = moment;
    heard(attemptAsync(() => this.read(address, moment), (why): AnswerFault => ({ kind: 'not-loaded', face: 'light', why: String(why) })).then(read => {
      entry.sun = read.ok ? read.value : read;
      this.host.wake();
    }), 'Light of the star on a ring from ' + address);
  }

  collect(request: BareRequest, channels: Channels, tell: (fault: AnswerFault) => void): BodyLightCollector {
    return (body: GroundBody, out: FlatScene): readonly string[] | undefined => {
      const { sphere, family } = body, ring = sphere.ring;
      if (!ring || !family) return;
      const centre = sphere.position as Vector3, pole = unit(family.pole as Vector3), sun = brightest(family, centre);
      if (!sun) return;
      const away = unit(sub(sun.position as Vector3, centre)), eyeFrom = sub(family.eyeM as Vector3, centre);
      const height = dot(away, pole), mu0 = Math.max(Math.abs(height), 1e-4), face = height * dot(eyeFrom, pole) > 0 ? 0 : 1;
      const key = [body.address, mu0.toFixed(4), sun.temperatureK.toFixed(0), channels.bands.z, JSON.stringify(channels.bands.channels)].join('|');
      let entry = this.lit.get(key);
      if (!entry) this.lit.set(key, entry = { looks: new Map(), used: true });
      entry.used = true;
      this.askSun(entry, sun.key, request.time);
      if (!entry.work) {
        entry.work = 'making';
        entry.sums = sumsOf(channels.bands, sun.temperatureK, pastIce);
        const made = entry;
        heard(ringsLaid({ ring, radiusM: sphere.radiusM, sums: entry.sums, across: ACROSS, mu0s: [mu0], lit: 1 })
          .then(work => { made.work = work; this.host.wake(); }), 'Tables of the ring at ' + body.address);
      }
      const work = entry.work, sums = entry.sums!;
      if (work === 'making' || !entry.sun) return [body.address];
      const power = entry.sun.ok ? powerW(entry.sun.value, channels) : entry.sun;
      if (!power.ok) { tell(power.error); return; }
      const space: BodySpace = out.spaces[out.space(body.system)]!;
      const haze = sphere.planet ? gasScaleM({ temperatureK: Math.max(ring.kelvin, 20), molarKg: molar(sphere.planet.gases) }, sphere.planet.gravity) / sphere.radiusM : 1e-4;
      for (const [i, ready] of work.sheets.entries()) {
        const S = ready.sheet, to = S.r0 + S.dr * S.tau.length;
        const [low, high] = leans(eyeFrom, pole, S.r0 * sphere.radiusM, to * sphere.radiusM);
        const rungs = rungsFor(low, high, HELD), id = `${i} ${face} ${rungs.rung} ${rungs.each}`;
        let looks = entry.looks.get(id);
        if (!looks) {
          const size = 2 * ready.across * 8;
          looks = new Float32Array(HELD * size);
          for (let j = 0; j < HELD; j++) looks.set(look(ready, sums, work.slabs[0]!, mu0, rung(Math.min(rungs.rung + j * rungs.each, RUNGS - 1)), face), j * size);
          entry.looks.set(id, looks);
        }
        const dust = each(c => sums.channels[c]!.reduce((x, m, l) => x + m * S.wDust[l]!, 0));
        const moons = family.moons.slice(0, RING_MOONS).map(moon => ({
          centre: scale(sub(moon.position as Vector3, centre), 1 / sphere.radiusM) as Vec3, radius: moon.radiusM / sphere.radiusM }));
        const sheet: RingSheet = {
          r0: S.r0 - .5 * S.dr, wide: S.tau.length * S.dr, across: ready.across, radiusM: sphere.radiusM, tall: 1, haze,
          dust, stonesScale: stoneScale(work.rings.power), stonesLaw: { power: work.rings.power, surge: work.rings.surge },
          rungs: { first: rungs.rung, each: rungs.each, held: HELD }, looks, means: work.commons[i]!, edge: edge(), moons,
        };
        (space.rings ??= []).push({ address: `${body.address}/${i}`, globe: body.globe!, centreM: centre as Vec3, pole: pole as Vec3,
          sunM: sun.position as Vec3, sunRadiusM: sun.radiusM, sunW: power.value, sheet });
      }
    };
  }
}
